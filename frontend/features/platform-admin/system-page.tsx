"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";

import {
  AdminCard,
  StatTile,
  StatTileSkeleton,
  useAdminAction,
} from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ListTable,
  RefreshButton,
  StackedCell,
  StatusDot,
  formatLogTime,
  type ListColumn,
  type ListTone,
} from "@/components/shared/list-table";
import { Button } from "@/components/ui/button";
import { apiMode, getApi, useDataVersion, useMockQuery, refreshQueries } from "@/lib/api/api-client";
import type { PlatformSystemStatus } from "@/lib/types";

type Service = { name: string; detail: string; tone: ListTone; state: string };

const SERVICE_NAME: Record<string, string> = {
  api: "API server",
  database: "Database",
  queue: "Job queue",
  storage: "File storage",
  ocr_model: "OCR engine",
};

/**
 * Service states are statements of fact about this build, not probes:
 * nothing is pinged, so nothing claims to be "Operational" unless the API
 * reports it.
 */
function services(reported: PlatformSystemStatus["services"]): Service[] {
  if (reported) {
    return reported.map((s) => ({
      name: SERVICE_NAME[s.key] ?? s.key,
      detail: s.detail ?? "",
      tone: s.status === "operational" ? "success" : s.status === "degraded" ? "warning" : s.status === "down" ? "danger" : "neutral",
      state: s.status[0].toUpperCase() + s.status.slice(1),
    }));
  }
  const mock = apiMode() === "mock";
  return [
    { name: "Web app", detail: "Workspace and admin interface.", tone: "success", state: "Running" },
    {
      name: "Data source",
      detail: mock ? "Stored in this browser." : "SmartOCR API.",
      tone: mock ? "warning" : "info",
      state: mock ? "Local" : "Live API",
    },
    { name: "API server", detail: "Handles requests from the web app.", tone: mock ? "neutral" : "info", state: mock ? "Not connected" : "Configured" },
    { name: "OCR engine", detail: "Reads text from uploaded documents.", tone: "neutral", state: "Not connected" },
    { name: "Database", detail: "Stores accounts, documents and jobs.", tone: "neutral", state: "Not connected" },
    { name: "File storage", detail: "Stores uploaded files.", tone: "neutral", state: "Not connected" },
  ];
}

type Failure = PlatformSystemStatus["recentFailures"][number];

/** /admin/system — service list + the OCR job queue. */
export function AdminSystemPage() {
  const version = useDataVersion();
  const query = useMockQuery(() => getApi().platform.getSystemStatus(), [version]);
  const { pending, run } = useAdminAction();
  const data = query.data;

  const columns: ListColumn<Failure>[] = [
    {
      id: "document",
      header: "Document",
      required: true,
      cell: (f) => <StackedCell primary={f.documentName} secondary={<code className="font-mono text-[11px]">{f.jobId}</code>} />,
    },
    {
      id: "error",
      header: "Error",
      className: "hidden md:table-cell",
      cell: (f) => (
        <span className="block truncate text-red-700 dark:text-red-400" title={f.error}>
          {f.error}
        </span>
      ),
    },
    { id: "at", header: "Failed", className: "w-44", cell: (f) => <span className="text-muted-foreground">{formatLogTime(f.at)}</span> },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-28",
      cell: (f) => (
        <Button
          size="sm"
          variant="outline"
          disabled={pending === f.jobId}
          onClick={() => void run(f.jobId, () => getApi().ocr.retry(f.jobId))}
        >
          <RotateCcw className="size-3.5" />
          {pending === f.jobId ? "Retrying…" : "Retry"}
        </Button>
      ),
    },
  ];

  return (
    <AppPageLayout>
      <div className="flex flex-col gap-5">
        <PageHeader
          className="pb-0"
          title="System Health"
          description="Platform services and the OCR job queue."
          actions={<RefreshButton label="Refresh status" spinning={query.loading} onClick={refreshQueries} />}
        />

        <AdminCard title="Services" description="Connection status of each platform service.">
          <ul className="divide-y">
            {services(data?.services).map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.detail}</p>
                </div>
                <StatusDot tone={s.tone}>{s.state}</StatusDot>
              </li>
            ))}
          </ul>
        </AdminCard>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {!data ? (
            Array.from({ length: 4 }, (_, i) => <StatTileSkeleton key={i} />)
          ) : (
            <>
              <StatTile label="Queued jobs" value={data.jobs.queued} />
              <StatTile label="Processing" value={data.jobs.processing} />
              <StatTile label="Failed jobs" value={data.jobs.failed} hint={`${data.jobs.completed} completed`} />
              <StatTile
                label="API error rate"
                value={data.apiRequests ? `${((data.apiErrors / data.apiRequests) * 100).toFixed(1)}%` : "—"}
                hint={`${data.apiErrors} of ${data.apiRequests} requests`}
              />
            </>
          )}
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Recent failed OCR jobs</h2>
          <ListTable
            columns={columns}
            rows={data?.recentFailures ?? []}
            rowKey={(f) => f.jobId}
            rowLabel={(f) => f.documentName}
            loading={query.loading && !data}
            error={query.error}
            onRetry={refreshQueries}
            density="compact"
            emptyTitle="No failed jobs"
            emptyDescription="Failed OCR jobs appear here with their error."
          />
        </section>
      </div>
    </AppPageLayout>
  );
}
