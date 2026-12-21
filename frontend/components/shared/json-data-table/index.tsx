"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
} from "@tanstack/react-table";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { zTableConfig, type TableConfig, formatConfigIssues } from "@/lib/data-table/schema";
import {
  ConfigError,
  getCellRenderer,
  validateRegistryUsage,
} from "@/lib/data-table/registries";
import { hasPermission } from "@/lib/data-table/permissions";
import { useTableController } from "@/lib/data-table/use-table-controller";
import { TablePageHeader } from "@/components/shared/json-data-table/table-page-header";
import { TableToolbar } from "@/components/shared/json-data-table/table-toolbar";
import { TableFooter, PaginationBar } from "@/components/shared/json-data-table/table-footer";
import { RowActionsMenu, BulkActionsBar, useTablePermissionGate } from "@/components/shared/json-data-table/row-actions";
import {
  ConfigErrorState,
  PermissionDeniedState,
  RefreshingIndicator,
  TableEmptyState,
  TableErrorState,
  TableSkeleton,
} from "@/components/shared/json-data-table/states";

/**
 * Universal JSON-driven DataTable.
 *
 * A page supplies ONLY a validated JSON configuration; every behavior —
 * header actions, search, filters, columns, row actions, summary and
 * pagination — resolves through the shared registries. No module-specific
 * logic lives here.
 */

type Row = Record<string, unknown>;

const SELECT_COLUMN_ID = "__select__";
const ACTIONS_COLUMN_ID = "__actions__";

type ResolvedConfig =
  | { ok: true; config: TableConfig }
  | { ok: false; error: string };

export function resolveTableConfig(rawConfig: unknown): ResolvedConfig {
  try {
    const parsed = zTableConfig.parse(rawConfig);
    validateRegistryUsage(parsed);
    return { ok: true, config: parsed };
  } catch (error) {
    if (error instanceof ConfigError) return { ok: false, error: error.message };
    const message =
      error && typeof error === "object" && "issues" in error
        ? formatConfigIssues(error as never)
        : error instanceof Error
          ? error.message
          : "Unknown configuration error.";
    return { ok: false, error: message };
  }
}

export type DataTableProps = {
  config: unknown; // JSON import (validated before use)
  className?: string;
};

export function DataTable({ config: rawConfig, className }: DataTableProps) {
  const resolved = React.useMemo(() => resolveTableConfig(rawConfig), [rawConfig]);
  if (!resolved.ok) {
    return <ConfigErrorState message={resolved.error} />;
  }
  return <ConfiguredDataTable config={resolved.config} className={className} />;
}

function ConfiguredDataTable({ config, className }: { config: TableConfig; className?: string }) {
  const router = useRouter();
  const controller = useTableController(config);

  const gate = useTablePermissionGate(config);

  const result = controller.result;
  const data = React.useMemo(() => result?.data ?? [], [result]);

  // ── Column sizing (config widths + persisted prefs + resize) ─────────────
  const [columnSizing, setColumnSizing] = React.useState<ColumnSizingState>(
    () => ({ ...controller.columnWidths }),
  );
  React.useEffect(() => {
    setColumnSizing((prev) => ({ ...prev, ...controller.columnWidths }));
    // Only re-apply persisted widths when they change identity.
  }, [controller.columnWidths]);

  const sizeOf = (column: TableConfig["columns"][number]) => {
    const overridden = columnSizing[column.key] ?? controller.columnWidths[column.key];
    return {
      size: overridden ?? column.width ?? 160,
      minSize: column.minWidth ?? (column.width ? Math.min(60, column.width) : 80),
      maxSize: column.maxWidth ?? 800,
    };
  };

  // ── Column definitions (stable; typed permissive like the legacy table) ──
  const columns = React.useMemo<ColumnDef<Row, unknown>[]>(() => {
    const defs: ColumnDef<Row, unknown>[] = [];

    if (config.features.rowSelection) {
      defs.push({
        id: SELECT_COLUMN_ID,
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
            aria-label="Select all rows on this page"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={`Select row ${String(row.original[config.dataSource.rowId] ?? "")}`}
          />
        ),
        size: 44,
        minSize: 44,
        maxSize: 44,
        enableSorting: false,
        meta: { noResize: true },
      } as ColumnDef<Row, unknown>);
    }

    for (const column of config.columns) {
      const renderer = getCellRenderer(column.type, column.renderer);
      defs.push({
        id: column.key,
        accessorKey: column.key,
        header: column.label,
        enableSorting: column.sortable,
        enableHiding: config.features.columnVisibility,
        ...sizeOf(column),
        meta: { configColumn: column, renderer, pinned: column.pinned },
      } as ColumnDef<Row, unknown>);
    }

    defs.push({
      id: ACTIONS_COLUMN_ID,
      header: "Actions",
      enableSorting: false,
      enableHiding: false,
      size: 72,
      minSize: 72,
      maxSize: 72,
      meta: { noResize: true, actionsColumn: true },
    } as ColumnDef<Row, unknown>);

    return defs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, columnSizing]);

  const table = useReactTable<Row>({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true, // Both modes paginate through the data layer.
    manualFiltering: true,
    manualSorting: true,
    pageCount: result?.pagination.totalPages ?? 0,
    rowCount: result?.pagination.totalRecords ?? 0,
    state: {
      sorting: controller.sorting,
      pagination: controller.pagination,
      rowSelection: controller.rowSelection,
      columnVisibility: controller.columnVisibility,
      columnPinning: controller.columnPinning,
      columnOrder: controller.columnOrder,
      columnSizing,
    },
    onSortingChange: controller.onSortingChange,
    onPaginationChange: controller.onPaginationChange,
    onRowSelectionChange: controller.onRowSelectionChange,
    onColumnVisibilityChange: controller.onColumnVisibilityChange,
    onColumnOrderChange: controller.onColumnOrderChange,
    onColumnSizingChange: setColumnSizing,
    // "onEnd" keeps the resize feature types enabled while behaving like the
    // disabled default; resize handles themselves render only when the config
    // feature flag is on.
    columnResizeMode: config.features.columnResizing ? "onChange" : "onEnd",
    getRowId: (row) => String(row[config.dataSource.rowId] ?? ""),
  });

  // Whole-table permission gate (rendered AFTER all hooks to keep order stable).
  if (!gate) {
    return (
      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>
        <TablePageHeader config={config} onAction={controller.runAction} />
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <PermissionDeniedState permission={config.permissions.require.join(", ")} />
        </div>
      </div>
    );
  }

  const visibleLeafColumns = table.getVisibleLeafColumns();
  const totalWidth = visibleLeafColumns.reduce((sum, col) => sum + col.getSize(), 0);

  // ── Interactions ──────────────────────────────────────────────────────────
  const onRowClick = (row: Row, event: React.MouseEvent<HTMLTableRowElement>) => {
    if (!config.features.rowHref) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, label, [role=menuitem], [data-no-row-click]")) return;
    const href = config.features.rowHref.replaceAll("{id}", String(row[config.dataSource.rowId] ?? ""));
    if (href.startsWith("/")) router.push(href);
  };

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const isLoading = controller.status === "loading";
  const isError = controller.status === "error";
  const isRefreshing = controller.status === "refreshing";
  const hasActiveQuery = controller.searchInput !== "" || controller.activeFilterCount > 0;
  const density = config.layout.density;

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>
      <TablePageHeader config={config} onAction={controller.runAction} />

      <section
        className={cn(
          "mx-3 my-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-xs md:mx-4",
        )}
        aria-label={config.header.title}
      >
        <TableToolbar
          config={config}
          searchInput={controller.searchInput}
          onSearchInput={controller.onSearchInput}
          filters={controller.filters}
          onFilterChange={controller.onFilterChange}
          onFiltersReset={controller.onFiltersReset}
          activeFilterCount={controller.activeFilterCount}
          columnVisibility={controller.columnVisibility}
          onColumnVisibilityChange={(updater) =>
            controller.onColumnVisibilityChange((prev) => updater(prev))
          }
        />

        {config.features.rowSelection && selectedRows.length > 0 ? (
          <BulkActionsBar
            config={config}
            selectedRows={selectedRows}
            onAction={controller.runAction}
            onClearSelection={() => controller.onRowSelectionChange({})}
          />
        ) : null}

        <div
          className="relative min-h-0 flex-1 overflow-auto"
          style={config.layout.maxHeight > 0 ? { maxHeight: config.layout.maxHeight } : undefined}
        >
          <RefreshingIndicator show={isRefreshing} />

          {isLoading ? (
            <TableSkeleton
              columns={Math.min(6, config.columns.length + 1)}
              rows={Math.min(10, controller.pagination.pageSize)}
            />
          ) : isError ? (
            <TableErrorState message={controller.error ?? "Unknown error."} onRetry={controller.refresh} />
          ) : data.length === 0 ? (
            <TableEmptyState
              title={hasActiveQuery ? config.emptyState.noResultsTitle : config.emptyState.title}
              description={
                hasActiveQuery ? config.emptyState.noResultsDescription : config.emptyState.description
              }
            />
          ) : (
            <table
              className="w-full caption-bottom text-sm"
              style={{ width: Math.max(totalWidth, 0) || undefined, minWidth: "100%" }}
            >
              {/* colgroup keeps header/body/footer cells aligned */}
              <colgroup>
                {visibleLeafColumns.map((col) => (
                  <col key={col.id} style={{ width: col.getSize() }} />
                ))}
              </colgroup>

              <TableHeader
                className={cn(config.features.stickyHeader && "sticky top-0 z-20 bg-background")}
              >
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id} className="hover:bg-transparent">
                    {headerGroup.headers.map((header) => {
                      const meta = header.column.columnDef.meta as
                        | { noResize?: boolean; actionsColumn?: boolean; configColumn?: TableConfig["columns"][number]; pinned?: "left" | "right" }
                        | undefined;
                      const pinned = config.features.columnPinning
                        ? (header.column.getIsPinned() as "left" | "right" | false)
                        : false;
                      const sorted = header.column.getIsSorted();
                      const canSort = header.column.getCanSort();
                      const resizeHandler = header.getResizeHandler();
                      return (
                        <TableHead
                          key={header.id}
                          style={{ width: header.getSize() }}
                          aria-sort={
                            sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : canSort ? "none" : undefined
                          }
                          className={cn(
                            "relative h-10 px-3 text-xs font-semibold text-foreground",
                            meta?.configColumn?.align === "right" && "text-right",
                            meta?.configColumn?.align === "center" && "text-center",
                            meta?.actionsColumn && "text-right",
                            pinned === "left" && "sticky left-0 z-30 bg-background",
                            pinned === "right" && "sticky right-0 z-30 bg-background",
                          )}
                        >
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              className={cn(
                                "flex h-full w-full items-center gap-1 text-xs font-semibold",
                                meta?.configColumn?.align === "right" && "justify-end",
                                meta?.configColumn?.align === "center" && "justify-center",
                              )}
                              onClick={header.column.getToggleSortingHandler()}
                              aria-label={`Sort by ${String(header.column.columnDef.header)}`}
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <SortIcon direction={sorted} />
                            </button>
                          ) : (
                            <span className="block truncate">
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </span>
                          )}

                          {config.features.columnResizing && !meta?.noResize ? (
                            <span
                              data-no-resize
                              role="separator"
                              aria-orientation="vertical"
                              aria-label={`Resize ${String(header.column.columnDef.header)} column`}
                              onMouseDown={resizeHandler}
                              onTouchStart={resizeHandler}
                              className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none touch-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border hover:after:bg-primary/60"
                            />
                          ) : null}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>

              <TableBody>
                {table.getRowModel().rows.map((row) => {
                  const pinnedKeys = config.features.columnPinning
                    ? [...(controller.columnPinning.left ?? []), ...(controller.columnPinning.right ?? [])]
                    : [];
                  return (
                    <TableRow
                      key={row.id}
                      data-state={row.getIsSelected() ? "selected" : undefined}
                      className={cn(
                        density === "compact" ? "h-9" : "h-11",
                        config.layout.striped && "odd:bg-muted/30",
                        config.features.rowHref && "cursor-pointer",
                      )}
                      onClick={(event) => onRowClick(row.original, event)}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const meta = cell.column.columnDef.meta as
                          | { noResize?: boolean; actionsColumn?: boolean; configColumn?: TableConfig["columns"][number]; renderer?: (ctx: never) => React.ReactNode; pinned?: "left" | "right" }
                          | undefined;
                        const pinned = config.features.columnPinning
                          ? (cell.column.getIsPinned() as "left" | "right" | false)
                          : false;
                        return (
                          <TableCell
                            key={cell.id}
                            style={{ width: cell.column.getSize() }}
                            className={cn(
                              "px-3 text-sm",
                              meta?.configColumn?.align === "right" && "text-right",
                              meta?.configColumn?.align === "center" && "text-center",
                              meta?.actionsColumn && "text-right",
                              pinned === "left" && "sticky left-0 z-10 bg-background group-hover/row:bg-muted/50",
                              pinned === "right" && "sticky right-0 z-10 bg-background group-hover/row:bg-muted/50",
                              pinnedKeys.includes(cell.column.id) && row.getIsSelected() && "bg-muted",
                            )}
                          >
                            {meta?.actionsColumn ? (
                              <RowActionsMenu
                                config={config}
                                row={row.original}
                                disabled={isRefreshing}
                                onAction={controller.runAction}
                              />
                            ) : meta?.renderer ? (
                              <CellContent
                                renderer={meta.renderer as never}
                                column={meta.configColumn!}
                                row={row.original}
                              />
                            ) : (
                              flexRender(cell.column.columnDef.cell, cell.getContext())
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>

              <TableFooter
                config={config}
                pagination={result?.pagination ?? {
                  page: controller.pagination.pageIndex + 1,
                  pageSize: controller.pagination.pageSize,
                  totalRecords: result?.pagination.totalRecords ?? 0,
                  totalPages: result?.pagination.totalPages ?? 0,
                }}
                summary={result?.summary ?? {}}
                selectedCount={selectedRows.length}
                loading={isLoading || isRefreshing}
              />
            </table>
          )}
        </div>

        <PaginationBar
          config={config}
          pagination={
            result?.pagination ?? {
              page: controller.pagination.pageIndex + 1,
              pageSize: controller.pagination.pageSize,
              totalRecords: 0,
              totalPages: 0,
            }
          }
          pageSize={controller.pagination.pageSize}
          onPageChange={(page) => controller.onPaginationChange((prev) => ({ ...prev, pageIndex: page - 1 }))}
          onPageSizeChange={(size) => controller.onPageSizeChange(size)}
          disabled={isLoading}
        />
      </section>
    </div>
  );
}

function CellContent({
  renderer,
  column,
  row,
}: {
  renderer: (ctx: {
    value: unknown;
    row: Row;
    column: TableConfig["columns"][number];
    truncate: (node: React.ReactNode) => React.ReactNode;
  }) => React.ReactNode;
  column: TableConfig["columns"][number];
  row: Row;
}) {
  return (
    <>
      {renderer({
        value: row[column.key],
        row,
        column,
        truncate: (node) =>
          node == null || node === "" ? (
            <span>—</span>
          ) : (
            <span className="block max-w-full truncate" title={typeof node === "string" ? node : undefined}>
              {node}
            </span>
          ),
      })}
    </>
  );
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") return <ArrowUp className="size-3" aria-hidden="true" />;
  if (direction === "desc") return <ArrowDown className="size-3" aria-hidden="true" />;
  return <ArrowUpDown className="size-3 text-muted-foreground/60" aria-hidden="true" />;
}
