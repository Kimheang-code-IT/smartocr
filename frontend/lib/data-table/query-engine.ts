import type { TableConfig } from "@/lib/data-table/schema";

/**
 * Shared query engine over plain row arrays.
 *
 * One implementation serves both transports:
 * - client mode: runs in the browser over a registered dataset,
 * - server mode: runs inside `app/api/tables/[table]/route.ts`.
 *
 * Pure and side-effect free so it is directly unit-testable.
 */

export type FilterValue =
  | string
  | number
  | boolean
  | null
  | string[] // multi-select
  | { from?: string; to?: string } // date-range
  | { min?: number; max?: number }; // number-range

export type TableQuery = {
  page: number; // 1-based
  pageSize: number;
  search: string;
  sortField: string;
  sortDirection: "asc" | "desc";
  filters: Record<string, FilterValue>;
};

export type TablePagination = {
  page: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
};

export type TableSummary = Record<string, number | Record<string, number>>;

export type TableQueryResult<T> = {
  data: T[];
  pagination: TablePagination;
  summary: TableSummary;
};

export const DEFAULT_PAGE_SIZE = 20;

/** Sanitize raw query input into a safe TableQuery. */
export function normalizeQuery(
  partial: Partial<TableQuery> | undefined,
  config: TableConfig,
): TableQuery {
  const pageSizeOptions = config.pagination.pageSizeOptions;
  const rawPageSize = partial?.pageSize ?? config.pagination.defaultPageSize;
  const pageSize = pageSizeOptions.includes(rawPageSize)
    ? rawPageSize
    : config.pagination.defaultPageSize;
  const defaultSort = config.sorting.default[0];
  return {
    page: Math.max(1, Math.floor(partial?.page ?? 1)),
    pageSize,
    search: typeof partial?.search === "string" ? partial.search.slice(0, 200) : "",
    sortField:
      partial?.sortField || (config.sorting.default.length ? defaultSort!.field : ""),
    sortDirection: partial?.sortDirection ?? defaultSort?.direction ?? "asc",
    filters: partial?.filters ?? {},
  };
}

function cellText(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function matchesSearch(
  row: Record<string, unknown>,
  needle: string,
  fields: string[],
): boolean {
  const keys = fields.length
    ? fields.filter((f) => f in row)
    : Object.keys(row);
  return keys.some((key) => cellText(row, key).toLowerCase().includes(needle));
}

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && String(a).trim() !== "" && String(b).trim() !== "") {
    return na - nb;
  }
  return String(a).localeCompare(String(b));
}

function filterMatches(
  value: FilterValue,
  row: Record<string, unknown>,
  filterId: string,
  validateRange: boolean,
): boolean {
  const rowValue = row[filterId];

  if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) {
    return true; // Empty filter values never restrict results.
  }

  // Date-range / number-range objects.
  if (typeof value === "object" && !Array.isArray(value)) {
    if ("from" in value || "to" in value) {
      const range = value as { from?: string; to?: string };
      if (validateRange && range.from && range.to && range.from > range.to) return false;
      const rowIso = rowValue == null ? "" : new Date(String(rowValue)).toISOString();
      if (!rowIso) return false;
      if (range.from && rowIso < new Date(range.from).toISOString()) return false;
      if (range.to && rowIso > `${range.to}T23:59:59.999Z`) return false;
      return true;
    }
    if ("min" in value || "max" in value) {
      const range = value as { min?: number; max?: number };
      const num = Number(rowValue);
      if (Number.isNaN(num)) return false;
      if (range.min != null && num < range.min) return false;
      if (range.max != null && num > range.max) return false;
      return true;
    }
    return true;
  }

  // Multi-select: row value must be one of the selected options.
  if (Array.isArray(value)) {
    return value.some((option) => String(rowValue) === String(option));
  }

  if (typeof value === "boolean") {
    return rowValue === value || String(rowValue) === String(value);
  }

  return String(rowValue) === String(value);
}

/** Aggregates are always computed over the FULL filtered set, never the page. */
export function computeSummary(
  filtered: Record<string, unknown>[],
  config: TableConfig,
): TableSummary {
  if (!config.summary.enabled) return {};
  const summary: TableSummary = {};
  for (const aggregate of config.summary.aggregates) {
    const values = filtered
      .map((row) => {
        const raw = row[aggregate.column];
        const num = typeof raw === "number" ? raw : Number(raw);
        return Number.isFinite(num) ? num : null;
      })
      .filter((n): n is number => n != null);
    let total: number | Record<string, number>;
    switch (aggregate.operation) {
      case "count":
        total = filtered.length;
        break;
      case "sum":
        total = values.reduce((a, b) => a + b, 0);
        break;
      case "avg":
        total = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
        break;
      case "min":
        total = values.length ? Math.min(...values) : 0;
        break;
      case "max":
        total = values.length ? Math.max(...values) : 0;
        break;
    }
    // Multi-currency rows: group totals per currency field value.
    if (aggregate.currencyField) {
      const byCurrency: Record<string, number> = {};
      for (const row of filtered) {
        const raw = row[aggregate.column];
        const num = typeof raw === "number" ? raw : Number(raw);
        if (!Number.isFinite(num)) continue;
        const currency = String(row[aggregate.currencyField] ?? "UNKNOWN");
        byCurrency[currency] = (byCurrency[currency] ?? 0) + num;
      }
      total = byCurrency;
    }
    summary[`${aggregate.column}.${aggregate.operation}`] = total;
  }
  return summary;
}

/**
 * Run the full pipeline: search → filters → sort → paginate → summary.
 * Summary covers the entire filtered dataset; pagination slices afterwards.
 */
export function applyTableQuery<T extends Record<string, unknown>>(
  rows: T[],
  rawQuery: Partial<TableQuery> | undefined,
  config: TableConfig,
): TableQueryResult<T> {
  const query = normalizeQuery(rawQuery, config);
  const needle = query.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (needle && !matchesSearch(row, needle, config.search.fields)) return false;
    for (const filter of config.filters) {
      const value = query.filters[filter.id];
      if (value === undefined) continue;
      if (!filterMatches(value, row, filter.id, filter.validateRange)) return false;
    }
    return true;
  });

  if (query.sortField) {
    const direction = query.sortDirection === "desc" ? -1 : 1;
    filtered.sort((a, b) => compareValues(a[query.sortField], b[query.sortField]) * direction);
  }

  const totalRecords = filtered.length;
  const totalPages = config.pagination.enabled
    ? Math.max(1, Math.ceil(totalRecords / query.pageSize))
    : 1;
  const page = Math.min(Math.max(1, query.page), totalPages);
  const start = config.pagination.enabled ? (page - 1) * query.pageSize : 0;
  const data = config.pagination.enabled
    ? filtered.slice(start, start + query.pageSize)
    : filtered;

  return {
    data,
    pagination: { page, pageSize: query.pageSize, totalRecords, totalPages },
    summary: computeSummary(filtered, config),
  };
}
