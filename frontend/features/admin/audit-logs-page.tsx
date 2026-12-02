"use client";

import * as React from "react";
import { createColumnHelper } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { formatDateTime } from "@/lib/formatters";
import type { AuditLogEntry, AuditSeverity } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Audit Logs (Administration module, ERPNext Audit Trail style):
 * chronological record of who did what — seeded trail + every admin
 * mutation performed in the demo is appended by the mock service.
 */

const SEVERITY_LABEL: Record<AuditSeverity, string> = {
  info: "Info",
  warning: "Warning",
  critical: "Critical",
};

const SEVERITY_BADGE: Record<AuditSeverity, string> = {
  info: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  critical: "bg-red-500/15 text-red-700 dark:text-red-300",
};

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "U";
}

const columnHelper = createColumnHelper<AuditLogEntry>();

export function AuditLogsPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const auditQuery = useMockQuery(() => getApi().admin.listAuditLogs(), [version, refreshKey]);

  const [severityFilter, setSeverityFilter] = React.useState("all");
  const [doctypeFilter, setDoctypeFilter] = React.useState("all");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");

  const doctypes = React.useMemo(
    () =>
      [...new Set((auditQuery.data ?? []).map((entry) => entry.doctype))].sort(),
    [auditQuery.data],
  );

  const rows = React.useMemo(() => {
    let list = [...(auditQuery.data ?? [])];
    if (severityFilter !== "all") list = list.filter((e) => e.severity === severityFilter);
    if (doctypeFilter !== "all") list = list.filter((e) => e.doctype === doctypeFilter);
    if (dateFrom) list = list.filter((e) => e.at.slice(0, 10) >= dateFrom);
    if (dateTo) list = list.filter((e) => e.at.slice(0, 10) <= dateTo);
    return list;
  }, [auditQuery.data, severityFilter, doctypeFilter, dateFrom, dateTo]);

  const activeFilterCount =
    (severityFilter !== "all" ? 1 : 0) +
    (doctypeFilter !== "all" ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const columns = React.useMemo<DataTableColumns<AuditLogEntry>>(
    () => [
      columnHelper.accessor("at", {
        header: "Time",
        cell: (info) => (
          <span className="whitespace-nowrap text-xs">{formatDateTime(info.getValue())}</span>
        ),
        meta: { searchable: false, headerName: "Time" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("userName", {
        header: "User",
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-[10px] font-medium text-sidebar-primary-foreground">
              {initialsOf(row.original.userName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm">{row.original.userName}</span>
            </span>
          </div>
        ),
        meta: { headerName: "User" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("action", {
        header: "Action",
        cell: (info) => (
          <span className="whitespace-nowrap text-sm">{info.getValue()}</span>
        ),
        meta: { headerName: "Action" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("doctype", {
        header: "Doctype",
        cell: (info) => (
          <Badge variant="outline" className="border-transparent bg-slate-500/15 font-normal">
            {info.getValue()}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Doctype" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("details", {
        header: "Details",
        cell: (info) => (
          <span className="line-clamp-2 text-xs text-muted-foreground">{info.getValue()}</span>
        ),
        meta: { headerName: "Details" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("severity", {
        header: "Severity",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={cn(
              "border-transparent font-normal",
              SEVERITY_BADGE[row.original.severity],
            )}
          >
            {SEVERITY_LABEL[row.original.severity]}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Severity" } satisfies DataTableMeta,
      }),
    ],
    [],
  );

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-4">
          <h1 className="text-lg font-semibold">Audit Logs</h1>
          <p className="text-sm text-muted-foreground">
            Audit trail of workspace activity — document changes, OCR runs, user and role
            administration. Every admin action in the demo is appended here.
          </p>
        </div>
        <DataTable<AuditLogEntry>
          data={rows}
          columns={columns}
          loading={auditQuery.loading}
          error={auditQuery.error}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          searchPlaceholder="Search the trail by user, action or details…"
          filters={
            <>
              <Select value={severityFilter} onValueChange={(v) => setSeverityFilter(v ?? "all")}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Filter by severity">
                  <SelectValue placeholder="Severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All severities</SelectItem>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
              <Select value={doctypeFilter} onValueChange={(v) => setDoctypeFilter(v ?? "all")}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Filter by doctype">
                  <SelectValue placeholder="Doctype" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All doctypes</SelectItem>
                  {doctypes.map((doctype) => (
                    <SelectItem key={doctype} value={doctype}>
                      {doctype}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => setDateFrom(e.currentTarget.value)}
                aria-label="From date"
                className="w-full sm:w-36"
              />
              <Input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => setDateTo(e.currentTarget.value)}
                aria-label="To date"
                className="w-full sm:w-36"
              />
            </>
          }
          activeFilterCount={activeFilterCount}
          onFiltersReset={() => {
            setSeverityFilter("all");
            setDoctypeFilter("all");
            setDateFrom("");
            setDateTo("");
          }}
          density="compact"
          rowId={(entry) => entry.id}
          emptyTitle="No audit entries match the filters"
          emptyDescription="Try clearing the severity, doctype or date filters."
        />
      </div>
    </AppPageLayout>
  );
}
