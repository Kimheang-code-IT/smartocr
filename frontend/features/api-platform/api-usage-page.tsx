"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  createColumnHelper,
  
} from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { SummaryCard } from "@/components/shared/summary-card";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { EmptyState, LoadingState } from "@/components/shared/states";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { formatDateTime } from "@/lib/formatters";
import { ROUTES } from "@/lib/config/env";
import type { UsageEvent, UsageSummary } from "@/lib/types";

/**
 * Usage page (spec §9/§12): quota + request metrics from the demo dataset
 * and the shared DataTable for the request log — all labelled demo.
 */

const columnHelper = createColumnHelper<UsageEvent>();

export function ApiUsagePage() {
  const router = useRouter();
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);
  const usage = useMockQuery(() => getApi().reports.getUsage(), [version, refreshKey]);
  const events = useMockQuery(() => getApi().reports.listUsageEvents(200), [version, refreshKey]);

  const [statusFilter, setStatusFilter] = React.useState("all");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const data: UsageSummary | undefined = usage.data;
  const maxDay = data ? Math.max(...data.byDay.map((d) => d.requests), 1) : 1;
  const quotaPercent = data ? Math.min(100, Math.round((data.quotaUsed / data.quotaLimit) * 100)) : 0;

  const rows = React.useMemo(() => {
    let list = [...(events.data ?? [])];
    if (statusFilter === "ok") list = list.filter((e) => e.responseStatus < 400);
    if (statusFilter === "error") list = list.filter((e) => e.responseStatus >= 400);
    if (fromDate) list = list.filter((e) => e.at.slice(0, 10) >= fromDate);
    if (toDate) list = list.filter((e) => e.at.slice(0, 10) <= toDate);
    return list;
  }, [events.data, statusFilter, fromDate, toDate]);

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (fromDate ? 1 : 0) + (toDate ? 1 : 0);

  const columns = React.useMemo<DataTableColumns<UsageEvent>>(
    () => [
      columnHelper.accessor("at", {
        header: "Time (UTC)",
        cell: (info) => <span className="whitespace-nowrap text-xs">{formatDateTime(info.getValue())}</span>,
        meta: { headerName: "Time (UTC)" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("method", {
        header: "Method",
        cell: (info) => (
          <Badge variant="outline" className="font-mono text-[10px] font-normal">
            {info.getValue()}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Method" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("endpoint", {
        header: "Endpoint",
        cell: (info) => <code className="font-mono text-xs">{info.getValue()}</code>,
        meta: { headerName: "Endpoint" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("responseStatus", {
        header: "Status",
        cell: (info) => (
          <Badge
            variant="outline"
            className={
              Number(info.getValue()) < 400
                ? "border-transparent bg-emerald-500/15 font-normal text-emerald-700 dark:text-emerald-300"
                : "border-transparent bg-red-500/15 font-normal text-red-700 dark:text-red-300"
            }
          >
            {info.getValue()}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Status" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("latencyMs", {
        header: "Latency",
        cell: (info) => <span className="whitespace-nowrap text-xs tabular-nums">{info.getValue()} ms</span>,
        meta: { headerName: "Latency" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("apiKeyId", {
        header: "API key",
        cell: (info) => <span className="font-mono text-[11px] text-muted-foreground">{info.getValue()}</span>,
        meta: { headerName: "API key", headerClassName: "hidden md:table-cell", cellClassName: "hidden md:table-cell" } satisfies DataTableMeta,
      }),
    ],
    [],
  );

  return (
    <AppPageLayout scroll="page">
      <div className="flex flex-col gap-4 pb-4">
        {usage.loading ? (
          <LoadingState label="Loading usage…" />
        ) : usage.error ? (
          <EmptyState title="Could not load usage" description={usage.error} />
        ) : data ? (
          <>
            <div className="grid gap-3 md:grid-cols-3">
              <SummaryCard
                title="Requests"
                value={data.totalRequests}
                hint={`${data.okRequests} ok · ${data.errorRequests} errors`}
                onRefresh={refresh}
              />
              <SummaryCard
                title="Quota"
                value={`${data.quotaUsed}/${data.quotaLimit}`}
                hint={`${quotaPercent}% of demo monthly quota`}
                onRefresh={refresh}
              >
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${quotaPercent}%` }} />
                </div>
              </SummaryCard>
              <SummaryCard
                title="Top endpoint"
                value={<span className="text-sm font-medium">{data.byEndpoint[0]?.endpoint ?? "—"}</span>}
                hint={data.byEndpoint[0] ? `${data.byEndpoint[0].requests} requests` : undefined}
                onViewAll={() => router.push(ROUTES.help)}
                onRefresh={refresh}
              />
            </div>

            <Card className="py-4">
              <CardHeader className="px-4 pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  Requests per day
                  
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <div className="flex h-32 items-end gap-1">
                  {data.byDay.map((day) => (
                    <div
                      key={day.date}
                      className="flex h-full flex-1 flex-col justify-end"
                      title={`${day.date}: ${day.requests} requests, ${day.errors} errors`}
                    >
                      <div
                        className="rounded-t bg-primary/60"
                        style={{ height: `${(day.requests / maxDay) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="flex h-[380px] flex-col">
              <h2 className="pb-2 text-sm font-medium">Request log</h2>
              <DataTable<UsageEvent>
                data={rows}
                columns={columns}
                loading={events.loading}
                error={events.error}
                onRefresh={() => setRefreshKey((k) => k + 1)}
                searchPlaceholder="Search endpoints, keys…"
                filters={
                  <>
                    <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
                      <SelectTrigger className="w-full sm:w-36" aria-label="Filter by response status">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All responses</SelectItem>
                        <SelectItem value="ok">Successful (2xx)</SelectItem>
                        <SelectItem value="error">Errors (4xx)</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="date"
                      value={fromDate}
                      max={toDate || undefined}
                      onChange={(e) => setFromDate(e.currentTarget.value)}
                      aria-label="From date"
                      className="w-full sm:w-36"
                    />
                    <Input
                      type="date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(e) => setToDate(e.currentTarget.value)}
                      aria-label="To date"
                      className="w-full sm:w-36"
                    />
                  </>
                }
                activeFilterCount={activeFilterCount}
                onFiltersReset={() => {
                  setStatusFilter("all");
                  setFromDate("");
                  setToDate("");
                }}
                density="compact"
                rowId={(event) => event.id}
                emptyTitle="No simulated requests in range"
                emptyDescription="Adjust the date range or status filter."
              />
            </div>
            <p className="text-xs text-muted-foreground">{data.caption}</p>
          </>
        ) : null}
      </div>
    </AppPageLayout>
  );
}
