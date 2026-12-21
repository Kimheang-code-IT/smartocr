"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { TableConfig } from "@/lib/data-table/schema";
import type { TablePagination, TableSummary } from "@/lib/data-table/query-engine";
import { getFormatter, formatCurrency, formatNumber } from "@/lib/data-table/registries";
import { getFormatSettings } from "@/lib/data-table/format";

/**
 * Sticky summary footer (record count + per-column aggregates) and the
 * pagination bar (first/prev/page numbers/next/last + rows-per-page).
 */

export type TableFooterProps = {
  config: TableConfig;
  pagination: TablePagination;
  summary: TableSummary;
  selectedCount: number;
  loading: boolean;
};

export function TableFooter({ config, pagination, summary, selectedCount, loading }: TableFooterProps) {
  if (!config.summary.enabled) return null;
  const settings = getFormatSettings();

  const renderAggregate = (columnKey: string): React.ReactNode => {
    const aggregate = config.summary.aggregates.find((a) => a.column === columnKey);
    if (!aggregate) return null;
    const key = `${columnKey}.${aggregate.operation}`;
    const value = summary[key];
    if (value == null) return null;

    const formatValue = (v: number): string => {
      if (aggregate.format) return getFormatter(aggregate.format)(v, {});
      const column = config.columns.find((c) => c.key === aggregate.column);
      if (column?.type === "currency") return formatCurrency(v, settings.currency);
      return formatNumber(v);
    };

    return (
      <span className="tabular-nums font-medium">
        {typeof value === "number"
          ? formatValue(value)
          : // Grouped per currency: "$12.00 · KHR 49,000"
            Object.entries(value)
              .map(([currency, amount]) => formatCurrency(amount, currency))
              .join(" · ")}
      </span>
    );
  };

  return (
    <tfoot
      className={cn(
        "sticky bottom-0 z-10 border-t bg-muted/70 backdrop-blur-sm",
        config.features.stickyFooter ? "sticky" : "",
      )}
    >
      <tr className="h-9 hover:bg-transparent">
        <TableCellOrSpacer colSpan={config.features.rowSelection ? 2 : 1}>
          {config.summary.showRecordCount ? (
            <span className="whitespace-nowrap text-xs font-medium">
              {loading ? "…" : `${formatCount(pagination.totalRecords)} records`}
              {selectedCount > 0 ? (
                <span className="ml-2 text-muted-foreground">· {selectedCount} selected</span>
              ) : null}
            </span>
          ) : null}
        </TableCellOrSpacer>
        {config.columns.map((column) => (
            <td
              key={column.key}
              className={cn(
                "px-3 text-xs",
                column.align === "right" && "text-right",
                column.align === "center" && "text-center",
              )}
            >
              {renderAggregate(column.key)}
            </td>
          ))}
        <td className="w-14 px-3" />
      </tr>
    </tfoot>
  );
}

function TableCellOrSpacer({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <td colSpan={colSpan} className="px-3 text-left">
      {children}
    </td>
  );
}

// Small helper so tfoot keeps using semantic td cells.
function formatCount(value: number): string {
  return new Intl.NumberFormat(getFormatSettings().locale, {
    maximumFractionDigits: 0,
  }).format(value);
}

// ── Pagination bar ─────────────────────────────────────────────────────────

export type PaginationBarProps = {
  config: TableConfig;
  pagination: TablePagination;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  disabled?: boolean;
};

const NEIGHBOR_PAGES = 2;

export function PaginationBar({
  config,
  pagination,
  pageSize,
  onPageChange,
  onPageSizeChange,
  disabled,
}: PaginationBarProps) {
  const { page, totalPages } = pagination;

  const pages = React.useMemo(() => {
    const list: number[] = [];
    const start = Math.max(1, page - NEIGHBOR_PAGES);
    const end = Math.min(totalPages, page + NEIGHBOR_PAGES);
    for (let p = start; p <= end; p++) list.push(p);
    return list;
  }, [page, totalPages]);

  if (!config.pagination.enabled) return null;

  const pageSizeOptions = config.pagination.pageSizeOptions;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 md:px-4">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Rows per page</span>
        <Select
          value={String(pageSize)}
          onValueChange={(v) => onPageSizeChange(Number(v))}
          disabled={disabled}
        >
          <SelectTrigger className="h-8 w-[4.5rem]" aria-label="Rows per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizeOptions.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <nav aria-label="Table pagination" className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="First page"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous page"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        {pages.map((p) => (
          <Button
            key={p}
            variant={p === page ? "default" : "ghost"}
            size="icon-sm"
            aria-label={`Page ${p}`}
            aria-current={p === page ? "page" : undefined}
            disabled={disabled}
            onClick={() => onPageChange(p)}
          >
            {p}
          </Button>
        ))}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next page"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Last page"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          <ChevronsRight className="size-4" aria-hidden="true" />
        </Button>
      </nav>
    </div>
  );
}
