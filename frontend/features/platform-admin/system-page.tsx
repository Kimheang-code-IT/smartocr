"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";

import {
  AdminCard,
  MissingApiNotice,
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
import { apiMode, getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import type { PlatformSystemStatus } from "@/lib/types";

type Service = { name: string; detail: string; tone: ListTone; state: string };

/**
 * Service states are statements of fact about this build, not probes:
 * nothing is pinged, so nothing claims to be "Operational".
 */
function services(): Service[] {
  const mock = apiMode() === "mock";
  return [
    { name: "Web app (Next.js)", detail: "This interface — it rendered this page.", tone: "success", state: "Running" },
    {
      name: "API mode",
      detail: mock ? "Mock adapter in the browser (localStorage)." : "HTTP adapter selected.",
      tone: mock ? "warning" : "info",
      state: mock ? "Demo mode" : "HTTP",
    },
    { name: "FastAPI backend", detail: "No backend code is deployed yet.", tone: "neutral", state: "Not connected" },
    { name: "OCR inference (dots.mOCR · vLLM)", detail: "OCR results in the demo are simulated.", tone: "neutral", state: "Not connected" },
    { name: "PostgreSQL", detail: "Data lives in the browser mock store.", tone: "neutral", state: "Not connected" },
    { name: "Object storage (R2)", detail: "Files are not uploaded anywhere.", tone: "neutral", state: "Not connected" },
  ];
}

type Failure = PlatformSystemStatus["recentFailures"][number];

/** /admin/system — honest service list + the mock job queue. */
export function AdminSystemPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const query = useMockQuery(() => getApi().platform.getSystemStatus(), [version, refreshKey]);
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
          onClick={() => void run(f.jobId, () => getApi().ocr.retry(f.jobId), `Retry queued for ${f.documentName}`)}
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
          description="Which services this build is connected to, and the OCR job queue."
          actions={<RefreshButton label="Refresh status" spinning={query.loading} onClick={() => setRefreshKey((k) => k + 1)} />}
        />

        <AdminCard title="Services" description="Configuration facts — no live health checks are run.">
          <ul className="divide-y">
            {services().map((s) => (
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
                hint={`${data.apiErrors} of ${data.apiRequests} simulated requests`}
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
            onRetry={() => setRefreshKey((k) => k + 1)}
            density="compact"
            emptyTitle="No failed jobs"
            emptyDescription="Failed OCR jobs appear here with their error."
          />
        </section>

        <MissingApiNotice
          title="No live monitoring"
          description="Uptime, latency, GPU and queue-depth metrics need health endpoints on the backend and the inference gateway."
          endpoints={["GET /api/v1/admin/system/health", "GET /api/v1/admin/system/metrics", "GET /healthz (inference gateway)"]}
        />
      </div>
    </AppPageLayout>
  );
}
