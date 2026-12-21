"use client";

import * as React from "react";

import {
  AdminCard,
  JobsByDayChart,
  MissingApiNotice,
  StatTile,
  StatTileSkeleton,
} from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ExportButton,
  ListTable,
  LogSearch,
  RefreshButton,
  StackedCell,
  type ListColumn,
  type SortState,
} from "@/components/shared/list-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { UPLOAD_LIMITS } from "@/lib/config/env";
import { downloadTextFile, formatBytes, toCsv } from "@/lib/formatters";
import type { PlatformUserUsage } from "@/lib/types";

const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "14", label: "Last 14 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

type SortKey = "name" | "documents" | "storageBytes" | "ocrJobs" | "pages";

/** /admin/usage — OCR, storage and API usage from the demo store. */
export function AdminUsagePage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [days, setDays] = React.useState("30");
  const query = useMockQuery(() => getApi().platform.getUsage(Number(days)), [version, refreshKey, days]);
  const [search, setSearch] = React.useState("");
  const [sort, setSort] = React.useState<SortState>({ id: "pages", direction: "desc" });
  const data = query.data;

  const rows = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    const key = sort.id as SortKey;
    const dir = sort.direction === "asc" ? 1 : -1;
    return (data?.byUser ?? [])
      .filter((u) => !needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle))
      .sort((a, b) => (key === "name" ? a.name.localeCompare(b.name) : a[key] - b[key]) * dir);
  }, [data, search, sort]);

  const columns: ListColumn<PlatformUserUsage>[] = [
    {
      id: "name",
      header: "User",
      required: true,
      sortable: true,
      cell: (u) => <StackedCell primary={u.name} secondary={u.email} />,
    },
    { id: "documents", header: "Documents", sortable: true, align: "right", className: "w-28", cell: (u) => u.documents },
    {
      id: "storageBytes",
      header: "Storage",
      sortable: true,
      align: "right",
      className: "hidden w-28 md:table-cell",
      cell: (u) => formatBytes(u.storageBytes),
    },
    { id: "ocrJobs", header: "OCR jobs", sortable: true, align: "right", className: "w-28", cell: (u) => u.ocrJobs },
    { id: "pages", header: "Pages", sortable: true, align: "right", className: "w-24", cell: (u) => u.pages },
    {
      id: "quota",
      header: "Quota",
      className: "hidden w-36 lg:table-cell",
      cell: () => <span className="text-muted-foreground">No monthly quota</span>,
    },
  ];

  const exportCsv = () =>
    downloadTextFile(
      "platform-usage-by-user.csv",
      toCsv([
        ["name", "email", "documents", "storage_bytes", "ocr_jobs", "pages"],
        ...rows.map((u) => [u.name, u.email, u.documents, u.storageBytes, u.ocrJobs, u.pages]),
      ]),
      "text/csv",
    );

  return (
    <AppPageLayout>
      <div className="flex flex-col gap-5">
        <PageHeader
          className="pb-0"
          title="Usage & Quotas"
          description="OCR jobs, pages and storage across the platform. Per-user totals are all-time; the chart follows the selected range."
          actions={
            <>
              <Select value={days} onValueChange={(v) => v && setDays(v)}>
                <SelectTrigger className="w-40" aria-label="Date range">
                  <SelectValue>{(v: string) => RANGES.find((r) => r.value === v)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {RANGES.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <RefreshButton label="Refresh usage" spinning={query.loading} onClick={() => setRefreshKey((k) => k + 1)} />
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {!data ? (
            Array.from({ length: 4 }, (_, i) => <StatTileSkeleton key={i} />)
          ) : (
            <>
              <StatTile label="OCR jobs" value={data.totals.ocrJobs.toLocaleString("en-US")} hint="Finished in range" />
              <StatTile label="Pages processed" value={data.totals.pages.toLocaleString("en-US")} hint="Completed jobs in range" />
              <StatTile label="Storage used" value={formatBytes(data.totals.storageBytes)} hint="Current, excluding trash" />
              <StatTile label="API requests" value={data.totals.apiRequests.toLocaleString("en-US")} hint="Simulated events, all time" />
            </>
          )}
        </div>

        <AdminCard title="OCR jobs per day" description="Completed and failed jobs (UTC days).">
          {query.error ? (
            <p className="text-sm text-destructive">{query.error}</p>
          ) : data ? (
            <JobsByDayChart days={data.byDay} />
          ) : (
            <div className="h-44 animate-pulse rounded-lg bg-muted" />
          )}
        </AdminCard>

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Usage by user</h2>
            <div className="flex items-center gap-2">
              <LogSearch value={search} onChange={setSearch} placeholder="Search users" />
              <ExportButton onClick={exportCsv} />
            </div>
          </div>
          <ListTable
            columns={columns}
            rows={rows}
            rowKey={(u) => u.userId}
            rowLabel={(u) => u.email}
            loading={query.loading && !data}
            error={query.error}
            onRetry={() => setRefreshKey((k) => k + 1)}
            density="compact"
            sort={sort}
            onSortChange={setSort}
            pageSize={10}
            emptyTitle={search ? "No matching users" : "No usage yet"}
          />
        </section>

        <AdminCard title="Limits in effect" description="What the demo actually checks on upload (frontend only).">
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Max file size", formatBytes(UPLOAD_LIMITS.maxFileBytes)],
              ["Max PDF pages", `${UPLOAD_LIMITS.maxPdfPages} pages`],
              ["Files per batch", `${UPLOAD_LIMITS.maxFilesPerBatch}`],
              ["Accepted types", UPLOAD_LIMITS.acceptedExtensions.join(", ").toUpperCase()],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </AdminCard>

        <MissingApiNotice
          title="Quotas are not enforced"
          description="Monthly page quotas, per-workspace overrides and API rate limits need server-side metering. These limits are checked in the browser only and can be bypassed."
          endpoints={[
            "GET /api/v1/admin/usage?from=&to=",
            "GET /api/v1/admin/quotas",
            "PUT /api/v1/admin/workspaces/{id}/quota",
          ]}
        />
      </div>
    </AppPageLayout>
  );
}
