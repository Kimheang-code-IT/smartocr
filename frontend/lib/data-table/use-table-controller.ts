"use client";

import * as React from "react";
import type {
  PaginationState,
  RowSelectionState,
  SortingState,
  VisibilityState,
  ColumnPinningState,
  ColumnOrderState,
} from "@tanstack/react-table";
import { toast } from "sonner";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { TableConfig } from "@/lib/data-table/schema";
import { normalizeQuery, type FilterValue, type TableQueryResult } from "@/lib/data-table/query-engine";
import { getActionHandler, getDataAdapter, type ActionPayload } from "@/lib/data-table/registries";
import { useTablePreferences, type DataTablePreferences } from "@/lib/data-table/use-table-preferences";
import { useUrlSync, useUrlTableQuery } from "@/lib/data-table/use-url-state";

/**
 * Central controller for a configured table: state, URL sync, data fetching
 * (debounce, abort, dedupe, keep-previous-data), selection and the action
 * dispatch surface. Contains no module-specific logic.
 */

type Row = Record<string, unknown>;

export type TableStatus = "loading" | "ready" | "refreshing" | "error";

export type UseTableControllerResult = {
  status: TableStatus;
  error: string | undefined;
  result: TableQueryResult<Row> | undefined;
  refresh: () => void;
  // search
  searchInput: string;
  onSearchInput: (value: string) => void;
  // filters
  filters: Record<string, FilterValue>;
  onFilterChange: (id: string, value: FilterValue) => void;
  onFiltersReset: () => void;
  activeFilterCount: number;
  // sorting/pagination (TanStack state)
  sorting: SortingState;
  onSortingChange: React.Dispatch<React.SetStateAction<SortingState>>;
  pagination: PaginationState;
  onPaginationChange: React.Dispatch<React.SetStateAction<PaginationState>>;
  onPageSizeChange: (size: number) => void;
  // selection
  rowSelection: RowSelectionState;
  onRowSelectionChange: React.Dispatch<React.SetStateAction<RowSelectionState>>;
  // preferences-backed table state
  columnVisibility: VisibilityState;
  onColumnVisibilityChange: React.Dispatch<React.SetStateAction<VisibilityState>>;
  columnOrder: ColumnOrderState;
  onColumnOrderChange: React.Dispatch<React.SetStateAction<ColumnOrderState>>;
  columnPinning: ColumnPinningState;
  columnWidths: Record<string, number>;
  onColumnResize: (columnId: string, width: number) => void;
  prefs: DataTablePreferences;
  // actions
  runAction: (handlerId: string, payload: Partial<Pick<ActionPayload, "row" | "rows" | "href">>) => void;
};

export function useTableController(config: TableConfig): UseTableControllerResult {
  const initialQuery = useUrlTableQuery(config);

  // ── State (seeded from URL when enabled) ──────────────────────────────────
  const [searchInput, setSearchInput] = React.useState(initialQuery.search ?? "");
  const [filters, setFilters] = React.useState<Record<string, FilterValue>>(initialQuery.filters ?? {});
  const [sorting, setSorting] = React.useState<SortingState>(() => {
    const raw = initialQuery.sortField;
    if (raw) {
      return [{ id: raw, desc: initialQuery.sortDirection === "desc" }];
    }
    return config.sorting.default.map((s) => ({ id: s.field, desc: s.direction === "desc" }));
  });
  const [pagination, setPagination] = React.useState<PaginationState>(() => ({
    pageIndex: Math.max(0, (initialQuery.page ?? 1) - 1),
    pageSize: initialQuery.pageSize ?? config.pagination.defaultPageSize,
  }));
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [nonce, setNonce] = React.useState(0);

  const prefsApi = useTablePreferences(config, pagination.pageSize);
  const pageSize = prefsApi.prefs.pageSize ?? pagination.pageSize;

  const debouncedSearch = useDebouncedValue(searchInput, config.search.debounceMs);

  // ── Reset pagination when search/sorting/filters change ──────────────────
  // Adjusted-state-during-render pattern (react.dev/learn/you-might-not-need-an-effect):
  // the trigger identity is compared against the last rendered trigger.
  const resetTrigger = JSON.stringify([debouncedSearch, sorting, filters]);
  const [prevResetTrigger, setPrevResetTrigger] = React.useState(resetTrigger);
  if (resetTrigger !== prevResetTrigger) {
    setPrevResetTrigger(resetTrigger);
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }

  // ── Fetch pipeline ────────────────────────────────────────────────────────
  const [result, setResult] = React.useState<TableQueryResult<Row>>();
  const [status, setStatus] = React.useState<TableStatus>("loading");
  const [error, setError] = React.useState<string | undefined>();

  const currentSort = sorting[0];
  const request = React.useMemo(
    () =>
      normalizeQuery(
        {
          page: pagination.pageIndex + 1,
          pageSize,
          search: debouncedSearch,
          sortField: currentSort?.id ?? "",
          sortDirection: currentSort ? (currentSort.desc ? "desc" : "asc") : "asc",
          filters,
        },
        config,
      ),
    [config, pagination.pageIndex, pageSize, debouncedSearch, currentSort, filters],
  );
  const requestKey = JSON.stringify([config.dataSource, request, nonce]);
  const [prevRequestKey, setPrevRequestKey] = React.useState(requestKey);
  if (requestKey !== prevRequestKey) {
    // New request (query change or manual refresh): transition status before
    // the fetch effect runs, keeping the effect body free of synchronous
    // setState (react-hooks/set-state-in-effect).
    setPrevRequestKey(requestKey);
    setStatus((prev) => (prev === "ready" ? "refreshing" : "loading"));
    setError(undefined);
  }

  React.useEffect(() => {
    const controller = new AbortController();
    const adapter = getDataAdapter(config.dataSource.adapter);

    let cancelled = false;

    adapter(config, { ...request, signal: controller.signal })
      .then((next) => {
        if (cancelled) return; // Ignore outdated responses.
        setResult(next);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        setError(err instanceof Error ? err.message : "Failed to load table data.");
        setStatus("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [config, request, nonce]);

  // ── URL sync ──────────────────────────────────────────────────────────────
  useUrlSync(
    config,
    normalizeQuery(
      {
        page: pagination.pageIndex + 1,
        pageSize,
        search: debouncedSearch,
        sortField: sorting[0]?.id ?? "",
        sortDirection: sorting[0] ? (sorting[0].desc ? "desc" : "asc") : "asc",
        filters,
      },
      config,
    ),
  );

  // ── Derived ───────────────────────────────────────────────────────────────
  const activeFilterCount = React.useMemo(
    () =>
      Object.values(filters).filter((value) => {
        if (value == null || value === "") return false;
        if (Array.isArray(value)) return value.length > 0;
        if (typeof value === "object") {
          // FilterValue date/number ranges share one union; read fields structurally.
          const range = value as { from?: unknown; to?: unknown; min?: unknown; max?: unknown };
          return "from" in range ? !!(range.from || range.to) : !!(range.min != null || range.max != null);
        }
        return true;
      }).length,
    [filters],
  );

  const onFilterChange = React.useCallback((id: string, value: FilterValue) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) {
        delete next[id];
      } else {
        next[id] = value;
      }
      return next;
    });
  }, []);

  const onFiltersReset = React.useCallback(() => setFilters({}), []);

  /** Page size persists per user+table via preferences when enabled. */
  const onPageSizeChange = React.useCallback(
    (size: number) => {
      setPagination((prev) => ({ ...prev, pageIndex: 0, pageSize: size }));
      prefsApi.setPageSize(size);
    },
    [prefsApi],
  );

  // Column visibility merges config defaults ("hidden" columns) with prefs.
  const columnVisibility = React.useMemo(() => {
    const defaults: VisibilityState = {};
    for (const column of config.columns) defaults[column.key] = !column.hidden;
    return { ...defaults, ...prefsApi.prefs.columnVisibility };
  }, [config.columns, prefsApi.prefs.columnVisibility]);

  const columnPinning = React.useMemo<ColumnPinningState>(() => {
    if (!config.features.columnPinning) return { left: [], right: [] };
    const left = config.columns.filter((c) => c.pinned === "left").map((c) => c.key);
    const right = config.columns.filter((c) => c.pinned === "right").map((c) => c.key);
    return { left, right };
  }, [config.columns, config.features.columnPinning]);

  const onColumnResize = React.useCallback(
    (columnId: string, width: number) => {
      prefsApi.setWidths((prev) => ({ ...prev, [columnId]: width }));
    },
    [prefsApi],
  );

  const refresh = React.useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  // ── Action dispatch ──────────────────────────────────────────────────────
  const runAction = React.useCallback(
    (handlerId: string, payload: Partial<Pick<ActionPayload, "row" | "rows" | "href">>) => {
      const handler = getActionHandler(handlerId);
      void Promise.resolve(
        handler({
          row: payload.row,
          rows: payload.rows,
          href: payload.href,
          refresh,
          toast: {
            success: (message, description) => toast.success(message, { description }),
            error: (message, description) => toast.error(message, { description }),
            info: (message, description) => toast.info(message, { description }),
          },
        }),
      ).catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : "Action failed.");
      });
    },
    [refresh],
  );

  return {
    status,
    error,
    result,
    refresh,
    searchInput,
    onSearchInput: setSearchInput,
    filters,
    onFilterChange,
    onFiltersReset,
    activeFilterCount,
    sorting,
    onSortingChange: setSorting,
    pagination: { ...pagination, pageSize },
    onPaginationChange: setPagination,
    onPageSizeChange,
    rowSelection,
    onRowSelectionChange: setRowSelection,
    columnVisibility,
    onColumnVisibilityChange: prefsApi.setVisibility,
    columnOrder: prefsApi.prefs.columnOrder,
    onColumnOrderChange: prefsApi.setOrder,
    columnPinning,
    columnWidths: prefsApi.prefs.columnWidths,
    onColumnResize,
    prefs: prefsApi.prefs,
    runAction,
  };
}
