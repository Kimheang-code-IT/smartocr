import type { TableConfig } from "@/lib/data-table/schema";
import {
  applyTableQuery,
  type FilterValue,
  type TableQuery,
  type TableQueryResult,
} from "@/lib/data-table/query-engine";
import { getDataset } from "@/lib/data-table/datasets";
import { registerDataAdapter, ConfigError } from "@/lib/data-table/registries";

/**
 * Data adapters + shared query builder.
 *
 * The `rest` adapter calls a real endpoint with the normalized query params;
 * the `mock-client` adapter runs the shared query engine over an in-memory
 * demo dataset. Both return the same normalized response shape:
 * { data, pagination, summary } — swap adapters without touching UI.
 */

type Row = Record<string, unknown>;

const FILTER_VALUE_KEY = "filters";

// ── Query builder (URL ⇄ TableQuery) ───────────────────────────────────────

export function buildQueryParams(
  query: TableQuery,
  config: TableConfig,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("page", String(query.page));
  params.set("pageSize", String(query.pageSize));
  if (query.search) params.set("search", query.search);
  if (query.sortField) {
    params.set("sort", `${query.sortField}:${query.sortDirection}`);
  }
  for (const [id, value] of Object.entries(query.filters)) {
    if (value == null) continue;
    if (typeof value === "object" && !Array.isArray(value)) {
      if ("from" in value && value.from) params.set(`${FILTER_VALUE_KEY}.${id}.from`, value.from);
      if ("to" in value && value.to) params.set(`${FILTER_VALUE_KEY}.${id}.to`, value.to);
      if ("min" in value && value.min != null) params.set(`${FILTER_VALUE_KEY}.${id}.min`, String(value.min));
      if ("max" in value && value.max != null) params.set(`${FILTER_VALUE_KEY}.${id}.max`, String(value.max));
    } else {
      params.set(`${FILTER_VALUE_KEY}.${id}`, Array.isArray(value) ? value.join(",") : String(value));
    }
  }
  void config;
  return params;
}

/** Parse a TableQuery from URLSearchParams (server route + URL sync). */
export function parseTableQuery(
  params: URLSearchParams,
  config: TableConfig,
): TableQuery {
  const filters: Record<string, FilterValue> = {};
  const prefix = `${FILTER_VALUE_KEY}.`;
  for (const [key, raw] of params.entries()) {
    if (!key.startsWith(prefix) || raw === "") continue;
    const rest = key.slice(prefix.length);
    if (rest.endsWith(".from") || rest.endsWith(".to") || rest.endsWith(".min") || rest.endsWith(".max")) {
      const id = rest.slice(0, rest.lastIndexOf("."));
      const field = rest.slice(rest.lastIndexOf(".") + 1);
      const current = (filters[id] as Record<string, unknown> | undefined) ?? {};
      const numeric = field === "min" || field === "max";
      const value = numeric ? Number(raw) : raw;
      if (!numeric || Number.isFinite(value as number)) {
        filters[id] = { ...current, [field]: value } as FilterValue;
      }
    } else {
      const filter = config.filters.find((f) => f.id === rest);
      if (filter?.type === "multi-select") {
        filters[rest] = raw.split(",").filter(Boolean);
      } else if (filter?.type === "boolean") {
        filters[rest] = raw === "true";
      } else if (filter?.type === "number-range") {
        const num = Number(raw);
        if (Number.isFinite(num)) filters[rest] = num;
      } else {
        filters[rest] = raw;
      }
    }
  }

  const sortRaw = params.get("sort") ?? "";
  const [sortField, sortDirection] = sortRaw.split(":");
  const pageSize = Number(params.get("pageSize") ?? config.pagination.defaultPageSize);
  return {
    page: Number(params.get("page") ?? 1),
    pageSize: Number.isFinite(pageSize) ? pageSize : config.pagination.defaultPageSize,
    search: params.get("search") ?? "",
    sortField: sortField || "",
    sortDirection: sortDirection === "desc" ? "desc" : "asc",
    filters,
  };
}

// ── Minimal response validation ────────────────────────────────────────────

export function isTableQueryResult(value: unknown): value is TableQueryResult<Row> {
  if (typeof value !== "object" || value == null) return false;
  const result = value as TableQueryResult<Row>;
  return (
    Array.isArray(result.data) &&
    typeof result.pagination === "object" &&
    result.pagination != null &&
    typeof (result.summary ?? {}) === "object"
  );
}

// ── REST adapter (server mode) ─────────────────────────────────────────────

async function restAdapter(
  config: TableConfig,
  params: { signal: AbortSignal } & TableQuery,
): Promise<TableQueryResult<Row>> {
  if (!config.dataSource.endpoint) {
    throw new ConfigError(`dataSource.endpoint is required for adapter "rest" (table "${config.id}").`);
  }
  const url = `${config.dataSource.endpoint}?${buildQueryParams(params, config).toString()}`;
  let response: Response;
  try {
    response = await fetch(url, { signal: params.signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    // Network failure — rethrow with a clear message for the error state.
    throw new Error("Network request failed. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}). The table data could not be loaded.`);
  }
  const payload: unknown = await response.json();
  if (!isTableQueryResult(payload)) {
    throw new Error("The server response did not match the expected table format.");
  }
  return payload;
}

// ── Mock client adapter (client mode, isolated demo data) ──────────────────

async function mockClientAdapter(
  config: TableConfig,
  params: { signal: AbortSignal } & TableQuery,
): Promise<TableQueryResult<Row>> {
  if (!config.dataSource.dataset) {
    throw new ConfigError(`dataSource.dataset is required for adapter "mock-client" (table "${config.id}").`);
  }
  const rows = getDataset(config.dataSource.dataset);
  // Small fixed latency keeps loading states visible (never random).
  await new Promise((resolve) => setTimeout(resolve, 200));
  if (params.signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  return applyTableQuery(rows, params, config);
}

// ── Registration ───────────────────────────────────────────────────────────

let registered = false;

export function ensureDataAdaptersRegistered(): void {
  if (registered) return;
  registered = true;
  registerDataAdapter("rest", restAdapter);
  registerDataAdapter("mock-client", mockClientAdapter);
}

ensureDataAdaptersRegistered();
