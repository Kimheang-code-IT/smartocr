/* eslint-disable @typescript-eslint/no-explicit-any -- TanStack Table v8 column defs need `any` value variance when mixing accessor/display columns in one array */
"use client";

import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type FilterFn,
  type PaginationState,
  type Row,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Search01Icon,
  Cancel01Icon,
  ArrowUpDownIcon,
  ArrowUp01Icon,
  ArrowDown01Icon,
  RefreshIcon,
  EyeIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

/**
 * THE shared data table (spec §6): fixed toolbar (search + filters +
 * actions), independently scrollable body with sticky header, and a fixed
 * pagination footer. Supports client-side and server-side (manual) modes so
 * the mock API contract (page/pageSize/search/sort/filters → Paginated)
 * maps directly onto future FastAPI responses.
 *
 * Column meta extensions:
 * - `meta: { searchable: false }`    → excluded from global search
 * - `meta: { headerName }`           → label used in the visibility menu
 * - `meta: { cellClassName, headerClassName }` → per-column classes
 */

export type DataTableMeta = {
  searchable?: boolean;
  headerName?: string;
  cellClassName?: string;
  headerClassName?: string;
};

/** Column-def array type for DataTable consumers (see the `any` note above). */
export type DataTableColumns<TData> = ColumnDef<TData, any>[];

export type DataTableProps<TData> = {
  columns: ColumnDef<TData, any>[];
  data: TData[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;

  emptyTitle?: string;
  emptyDescription?: string;

  // Toolbar
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: React.ReactNode;
  activeFilterCount?: number;
  onFiltersReset?: () => void;
  toolbarActions?: React.ReactNode;
  /** Rendered between the toolbar and the table body (e.g. bulk actions). */
  banner?: React.ReactNode;
  onRefresh?: () => void;
  enableColumnVisibility?: boolean;

  // Presentation
  density?: "compact" | "default";
  onRowClick?: (row: TData) => void;

  // Row selection
  enableRowSelection?: boolean | ((row: Row<TData>) => boolean);
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: (state: RowSelectionState) => void;
  onSelectionChange?: (rows: TData[]) => void;

  // Sorting — client mode by default; pass manualSorting for server mode
  sorting?: SortingState;
  onSortingChange?: (state: SortingState) => void;
  manualSorting?: boolean;

  // Pagination — client mode by default; pass manualPagination for server mode
  pagination?: PaginationState;
  onPaginationChange?: (state: PaginationState) => void;
  manualPagination?: boolean;
  pageCount?: number;
  /** Server-mode total record count (client mode derives it from data). */
  total?: number;

  // Stable identity for selection/re-rendering (defaults to row index).
  rowId?: (row: TData) => string;
};

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export function DataTable<TData>({
  columns,
  data,
  loading,
  error,
  onRetry,
  emptyTitle = "No records",
  emptyDescription,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search…",
  filters,
  activeFilterCount = 0,
  onFiltersReset,
  toolbarActions,
  banner,
  onRefresh,
  enableColumnVisibility = true,
  density = "default",
  onRowClick,
  enableRowSelection,
  rowSelection,
  onRowSelectionChange,
  onSelectionChange,
  sorting,
  onSortingChange,
  manualSorting = false,
  pagination,
  onPaginationChange,
  manualPagination = false,
  pageCount,
  total,
  rowId,
}: DataTableProps<TData>) {
  const [internalSorting, setInternalSorting] = React.useState<SortingState>([]);
  const [internalPagination, setInternalPagination] = React.useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  });
  const [internalRowSelection, setInternalRowSelection] = React.useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({});

  const stateSorting = manualSorting ? (sorting ?? []) : (sorting ?? internalSorting);
  const statePagination = manualPagination
    ? (pagination ?? { pageIndex: 0, pageSize: 20 })
    : (pagination ?? internalPagination);
  const stateRowSelection = enableRowSelection
    ? (rowSelection ?? internalRowSelection)
    : {};

  // Global search: case-insensitive, trimmed; per-column meta can opt out.
  // Pages may control it via searchValue/onSearchChange; otherwise internal.
  const [internalSearch, setInternalSearch] = React.useState("");
  const controlledSearch = searchValue !== undefined;
  const rawSearch = controlledSearch ? searchValue : internalSearch;
  const debouncedSearch = useDebouncedValue(rawSearch, 200);
  const handleSearchChange = (value: string) => {
    if (controlledSearch) onSearchChange?.(value);
    else setInternalSearch(value);
  };

  const globalFilterFn = React.useMemo<FilterFn<TData>>(() => {
    return (row: Row<TData>, _columnId: string, filterValue: string): boolean => {
      const needle = String(filterValue ?? "").trim().toLowerCase();
      if (!needle) return true;
      return row.getAllCells().some((cell) => {
        const meta = cell.column.columnDef.meta as DataTableMeta | undefined;
        if (meta?.searchable === false) return false;
        const value = cell.getValue();
        if (value === null || value === undefined) return false;
        return String(value).toLowerCase().includes(needle);
      });
    };
  }, []);

  const selectionColumn: ColumnDef<TData, any> = React.useMemo(
    () => ({
      id: "__select",
      meta: { searchable: false, headerName: "Selected" } satisfies DataTableMeta,
      enableSorting: false,
      enableHiding: false,
      size: 44,
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          indeterminate={table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(value === true)}
          aria-label="Select all rows on this page"
          className="align-middle"
        />
      ),
      cell: ({ row }) =>
        row.getCanSelect() ? (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(value === true)}
            aria-label="Select row"
            className="align-middle"
          />
        ) : (
          <span className="sr-only">Not selectable</span>
        ),
    }),
    [],
  );

  const allColumns = React.useMemo(
    () => (enableRowSelection ? [selectionColumn, ...columns] : columns),
    [enableRowSelection, selectionColumn, columns],
  );

  const table = useReactTable({
    data,
    columns: allColumns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: manualPagination ? undefined : getPaginationRowModel(),
    manualPagination,
    manualSorting,
    pageCount: manualPagination ? pageCount : undefined,
    globalFilterFn,
    state: {
      sorting: stateSorting,
      pagination: statePagination,
      rowSelection: stateRowSelection,
      columnVisibility,
      globalFilter: debouncedSearch,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(stateSorting) : updater;
      if (onSortingChange) onSortingChange(next as SortingState);
      else setInternalSorting(next as SortingState);
    },
    onPaginationChange: (updater) => {
      const next = typeof updater === "function"
        ? updater(statePagination)
        : updater;
      if (onPaginationChange) onPaginationChange(next as PaginationState);
      else setInternalPagination(next as PaginationState);
    },
    onRowSelectionChange: (updater) => {
      const next = typeof updater === "function" ? updater(stateRowSelection) : updater;
      if (onRowSelectionChange) onRowSelectionChange(next as RowSelectionState);
      else setInternalRowSelection(next as RowSelectionState);
    },
    onColumnVisibilityChange: setColumnVisibility,
    getRowId: rowId ?? ((_row, index) => String(index)),
    enableRowSelection,
    autoResetPageIndex: false,
  });

  // Report selected rows upward in both modes.
  const selectedSignature = table.getSelectedRowModel().rows.map((r) => r.id).join(",");
  const [lastSelectionSignature, setLastSelectionSignature] = React.useState(selectedSignature);
  if (lastSelectionSignature !== selectedSignature) {
    setLastSelectionSignature(selectedSignature);
    onSelectionChange?.(table.getSelectedRowModel().rows.map((r) => r.original));
  }

  // Reset to the first page when the search query changes (spec §7).
  const [lastSearchKey, setLastSearchKey] = React.useState(debouncedSearch);
  if (lastSearchKey !== debouncedSearch) {
    setLastSearchKey(debouncedSearch);
    table.setPageIndex(0);
  }

  const currentPage = statePagination.pageIndex;
  const pageSize = statePagination.pageSize;
  const filteredCount = manualPagination ? (total ?? 0) : table.getFilteredRowModel().rows.length;
  const totalPages = manualPagination
    ? Math.max(1, pageCount ?? Math.ceil((total ?? 1) / pageSize))
    : Math.max(1, Math.ceil(filteredCount / pageSize));
  // Clamp the page when filtering shrinks the result set (spec §9).
  if (currentPage >= totalPages) {
    table.setPageIndex(totalPages - 1);
  }

  const visibleColumns = table.getAllLeafColumns().filter((c) => c.id !== "__select");
  const densityRowClass =
    density === "compact" ? "[&_td]:py-1.5 [&_th]:py-2" : "[&_td]:py-2.5 [&_th]:py-2.5";
  const columnCount = table.getAllLeafColumns().length;

  // Toolbar sort toggle: cycles asc → desc → cleared, mirroring the header
  // sorting (works in both client and server/manual modes).
  const toggleSortDirection = () => {
    const current = table.getState().sorting[0];
    const sortable = table.getAllLeafColumns().filter((c) => c.getCanSort());
    if (!current) {
      const first = sortable[0];
      if (first) table.setSorting([{ id: first.id, desc: false }]);
      return;
    }
    if (!current.desc) table.setSorting([{ id: current.id, desc: true }]);
    else table.setSorting([]);
  };

  // Numbered page buttons like typical admin tables (max 5 shown).
  const pageButtons = React.useMemo(() => {
    const total = totalPages;
    const current0 = currentPage;
    const start = Math.max(0, Math.min(current0 - 2, total - 5));
    const end = Math.min(total, start + 5);
    const list: number[] = [];
    for (let p = start; p < end; p++) list.push(p);
    return list;
  }, [totalPages, currentPage]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Section A — fixed toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 pb-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <HugeiconsIcon
            icon={Search01Icon}
            strokeWidth={2}
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={rawSearch}
            onChange={(e) => handleSearchChange(e.currentTarget.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 pr-8 pl-8"
          />
          {rawSearch ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              className="absolute top-1/2 right-1 -translate-y-1/2"
              onClick={() => handleSearchChange("")}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
            </Button>
          ) : null}
        </div>

        {filters}

        {activeFilterCount > 0 && onFiltersReset ? (
          <Button variant="ghost" size="sm" onClick={onFiltersReset}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-4" />
            Reset filters ({activeFilterCount})
          </Button>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          {onRefresh ? (
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="outline" size="icon" aria-label="Refresh" onClick={onRefresh} />}
              >
                <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-4" />
              </TooltipTrigger>
              <TooltipContent>Refresh</TooltipContent>
            </Tooltip>
          ) : null}

          {/* Sort direction toggle (mirrors header sorting) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="outline" size="icon" aria-label="Toggle sort direction" onClick={toggleSortDirection} />
              }
            >
              <HugeiconsIcon icon={ArrowUpDownIcon} strokeWidth={2} className="size-4" />
            </TooltipTrigger>
            <TooltipContent>Toggle sort direction</TooltipContent>
          </Tooltip>

          {enableColumnVisibility ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon" aria-label="Toggle columns" />}
              >
                <HugeiconsIcon icon={EyeIcon} strokeWidth={2} className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                  {visibleColumns.map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(value) => column.toggleVisibility(value === true)}
                    >
                      {typeof column.columnDef.header === "string"
                        ? column.columnDef.header
                        : ((column.columnDef.meta as DataTableMeta | undefined)?.headerName ?? column.id)}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {toolbarActions}
        </div>
      </div>

      {/* Optional banner between toolbar and body (bulk selection actions) */}
      {banner}

      {/* Section B — scrollable body with sticky header */}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto rounded-xl border" data-slot="data-table-scroll">
        <Table className="min-w-[640px]">
          <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as DataTableMeta | undefined;
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableHead
                      key={header.id}
                      className={cn("whitespace-nowrap", densityRowClass, meta?.headerClassName)}
                      aria-sort={
                        sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined
                      }
                    >
                      {canSort ? (
                        <button
                          type="button"
                          className="flex items-center gap-1 rounded-md text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} className="size-3.5" />
                          ) : sorted === "desc" ? (
                            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-3.5" />
                          ) : null}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {error ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="p-0">
                  <div className="p-6">
                    <ErrorState
                      message={error}
                      action={
                        onRetry ? (
                          <Button size="sm" variant="outline" onClick={onRetry}>
                            Try again
                          </Button>
                        ) : null
                      }
                    />
                  </div>
                </TableCell>
              </TableRow>
            ) : loading ? (
              Array.from({ length: 6 }).map((_, index) => (
                <TableRow key={`loading-${index}`}>
                  {table.getAllLeafColumns().map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn(densityRowClass, (column.columnDef.meta as DataTableMeta | undefined)?.cellClassName)}
                    >
                      <Skeleton className="h-4 w-full max-w-32" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="p-0">
                  <div className="p-6">
                    <EmptyState title={emptyTitle} description={emptyDescription} />
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                  className={cn(
                    densityRowClass,
                    row.getIsSelected() && "bg-primary/5",
                    onRowClick && "cursor-pointer",
                  )}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as DataTableMeta | undefined;
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn("align-middle", meta?.cellClassName)}
                        onClick={onRowClick ? (e) => e.stopPropagation() : undefined}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
          {/* In-table sticky records footer (spec: always-visible totals) */}
          <TableFooter className="sticky bottom-0 z-10 bg-muted/70 shadow-[0_-1px_0_0_var(--border)]">
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columnCount} className="py-2 text-sm font-medium">
                {filteredCount} record{filteredCount === 1 ? "" : "s"}
                {enableRowSelection && table.getSelectedRowModel().rows.length > 0
                  ? ` · ${table.getSelectedRowModel().rows.length} selected`
                  : ""}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      {/* Section C — fixed pagination footer */}
      <div className="flex flex-wrap items-center gap-3 pt-2 text-sm text-muted-foreground">
        <label className="flex items-center gap-2 text-xs">
          <span>Rows per page</span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value ?? 20))}
          >
            <SelectTrigger size="sm" className="w-16" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="First page"
            disabled={currentPage <= 0}
            onClick={() => table.setPageIndex(0)}
          >
            <span className="text-xs">«</span>
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={currentPage <= 0}
            onClick={() => table.previousPage()}
          >
            <span className="text-xs">‹</span>
          </Button>
          {pageButtons.map((pageIndex) => (
            <Button
              key={pageIndex}
              variant={pageIndex === currentPage ? "default" : "outline"}
              size="icon-sm"
              aria-label={`Page ${pageIndex + 1}`}
              aria-current={pageIndex === currentPage ? "page" : undefined}
              onClick={() => table.setPageIndex(pageIndex)}
              className="tabular-nums"
            >
              {pageIndex + 1}
            </Button>
          ))}
          {totalPages > 5 && currentPage < totalPages - 3 ? (
            <span className="px-1 text-xs">…</span>
          ) : null}
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={currentPage >= totalPages - 1}
            onClick={() => table.nextPage()}
          >
            <span className="text-xs">›</span>
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Last page"
            disabled={currentPage >= totalPages - 1}
            onClick={() => table.setPageIndex(totalPages - 1)}
          >
            <span className="text-xs">»</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
