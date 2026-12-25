"use client";

import * as React from "react";
import Link from "next/link";
import { Table2, Upload } from "lucide-react";

import { showProblem } from "@/lib/problem";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { ROUTES, UPLOAD_LIMITS } from "@/lib/config/env";
import { useSubscription } from "@/hooks/use-subscription";
import type { Document, OcrJob, UsageEvent } from "@/lib/types";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import {
  formatLogTime,
  inRange,
  LogTable,
  RangeMenu,
  StatusDot,
  type LogColumn,
  type LogRange,
} from "@/features/logs/log-table";

/**
 * Usage: workspace allowances (daily jobs, monthly pages, monthly API
 * requests), document totals, headline numbers for the selected range and
 * an activity chart. Everything comes from the demo dataset; the allowances
 * are proposed demo values, not enforced limits.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Proposed allowance — shown for UX only, not enforced anywhere. */
const JOBS_PER_DAY = 50;

type Metric = "jobs" | "pages" | "requests";
const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: "jobs", label: "Jobs", unit: "OCR jobs" },
  { id: "pages", label: "Pages", unit: "pages" },
  { id: "requests", label: "Requests", unit: "API requests" },
];

type JobRow = OcrJob & { pages: number };

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function untilText(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return days > 0 ? `${days}d ${hours}h` : `${hours}h ${minutes}m`;
}

function startOfUtcDay(ms: number) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function startOfUtcMonth(ms: number, offset = 0) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
}

export function ApiUsagePage() {
  const { planName, pagesPerMonth } = useSubscription();
  const version = useDataVersion();
  // Frozen "now" for this visit so render stays pure.
  const [now] = React.useState(() => Date.now());
  const [range, setRange] = React.useState<LogRange>("all");
  const [metric, setMetric] = React.useState<Metric>("jobs");

  const query = useMockQuery(async () => {
    const api = getApi();
    const [jobs, events, usage, dashboard] = await Promise.all([
      api.ocr.listJobs(),
      api.reports.listUsageEvents(1_000),
      api.reports.getUsage(),
      api.reports.getDashboard(),
    ]);
    const docs = await Promise.all(
      [...new Set(jobs.map((job) => job.documentId))].map((id) =>
        api.documents.get(id).catch(() => null),
      ),
    );
    const pagesById = new Map(
      docs
        .filter((doc): doc is Document => doc?.kind === "file")
        .map((doc) => [doc.id, doc.pageCount ?? 1]),
    );
    const jobRows: JobRow[] = jobs.map((job) => ({
      ...job,
      pages: job.status === "completed" ? (pagesById.get(job.documentId) ?? 1) : 0,
    }));
    return { jobs: jobRows, events, requestQuota: usage.quotaLimit, dashboard };
  }, [version]);

  const data = query.data;

  // ── Allowances (fixed windows, independent of the range picker) ────────
  const dayStart = startOfUtcDay(now);
  const monthStart = startOfUtcMonth(now);
  const nextMonth = startOfUtcMonth(now, 1);
  const jobsToday = (data?.jobs ?? []).filter((j) => Date.parse(j.createdAt) >= dayStart).length;
  const pagesThisMonth = (data?.jobs ?? [])
    .filter((j) => Date.parse(j.createdAt) >= monthStart)
    .reduce((sum, j) => sum + j.pages, 0);
  const requestsThisMonth = (data?.events ?? []).filter(
    (e) => Date.parse(e.at) >= monthStart,
  ).length;

  const allowances = [
    {
      id: "daily-jobs",
      title: "Daily OCR jobs",
      hint: `Resets in ${untilText(dayStart + DAY_MS - now)}`,
      used: jobsToday,
      limit: JOBS_PER_DAY,
      reached: `Daily job limit reached. Resets in ${untilText(dayStart + DAY_MS - now)}.`,
    },
    {
      id: "monthly-pages",
      title: "Monthly pages",
      hint: `Resets in ${untilText(nextMonth - now)}`,
      used: pagesThisMonth,
      limit: pagesPerMonth,
      reached: `Monthly page limit reached. Resets in ${untilText(nextMonth - now)}.`,
    },
    {
      id: "monthly-requests",
      title: "Monthly API requests",
      hint: `Resets in ${untilText(nextMonth - now)}`,
      used: requestsThisMonth,
      limit: data?.requestQuota ?? 500,
      reached: `Monthly API request limit reached. Resets in ${untilText(nextMonth - now)}.`,
    },
  ];
  const reachedNotice = allowances.find((a) => a.used >= a.limit)?.reached;

  // ── Range-filtered totals ──────────────────────────────────────────────
  const jobsInRange = (data?.jobs ?? []).filter((j) => inRange(j.createdAt, range, now));
  const eventsInRange = (data?.events ?? []).filter((e) => inRange(e.at, range, now));
  const totals: Record<Metric, number> = {
    jobs: jobsInRange.length,
    pages: jobsInRange.reduce((sum, j) => sum + j.pages, 0),
    requests: eventsInRange.length,
  };

  const buckets = React.useMemo(
    () => buildBuckets(range, now, data?.jobs ?? [], data?.events ?? []),
    [range, now, data],
  );

  const { prefs, update: updatePrefs } = usePreferences();
  const autoOcrOn = prefs.documents.ocrAutoRunOnUpload;
  const toggleAutoOcr = async (checked: boolean) => {
    try {
      await updatePrefs({ documents: { ocrAutoRunOnUpload: checked } });
    } catch {
      showProblem("Couldn't save the setting. Try again.");
    }
  };

  const failed = data?.dashboard.failedJobs ?? 0;
  const review = data?.dashboard.needsReview ?? 0;

  return (
    <AppPageLayout scroll="page">
      <div className="flex flex-col gap-6 pb-6">
        <PageHeader
          className="pb-0"
          title="Usage"
          description="Track your OCR jobs, pages and API requests."
          actions={<RangeMenu value={range} onChange={setRange} />}
        />

        {query.error ? (
          <div className="rounded-xl border p-6 text-sm">
            <p className="font-medium">Couldn&apos;t load usage</p>
            <p className="mt-1 text-muted-foreground">{query.error}</p>
          </div>
        ) : null}

        {/* ── Allowances + documents ──────────────────────────────────── */}
        <div className="grid gap-5 lg:grid-cols-2">
          <section
            aria-labelledby="allowance-title"
            className="flex flex-col overflow-hidden rounded-xl border bg-card"
          >
            <div className="flex items-center justify-between gap-3 px-5 pt-4">
              <h2 id="allowance-title" className="text-sm font-medium">
                {planName} plan <span className="font-normal text-muted-foreground">· Limits</span>
              </h2>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={ROUTES.rules} />}
              >
                Manage
              </Button>
            </div>
            <div className="flex flex-1 flex-col gap-4 px-5 py-4">
              {allowances.map((a) => (
                <AllowanceRow key={a.id} {...a} loading={!data} />
              ))}
            </div>
            {reachedNotice ? (
              <p className="flex items-center gap-2 border-t bg-red-500/10 px-5 py-3 text-sm text-red-700 dark:text-red-400">
                <span className="size-1.5 shrink-0 rounded-full bg-red-500" />
                {reachedNotice}
              </p>
            ) : null}
          </section>

          <section
            aria-labelledby="documents-title"
            className="flex flex-col overflow-hidden rounded-xl border bg-card"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-4">
              <h2 id="documents-title" className="text-sm font-medium">
                Documents
              </h2>
              <Button size="sm" nativeButton={false} render={<Link href={ROUTES.documents} />}>
                <Upload className="size-4" />
                Upload documents
              </Button>
            </div>
            <div className="flex-1 px-5 pb-5">
              <p className="text-3xl font-semibold tabular-nums">
                {data ? data.dashboard.totalFiles.toLocaleString("en-US") : "—"}
              </p>
              <p
                className={cn(
                  "mt-2 text-sm",
                  failed > 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground",
                )}
              >
                {data
                  ? `${review} need review · ${failed} failed OCR ${failed === 1 ? "job" : "jobs"}`
                  : "Loading…"}
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 border-t px-5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Run OCR on upload</p>
                <p className="text-sm text-muted-foreground">
                  Start an OCR job automatically for every new document
                </p>
              </div>
              <Switch
                checked={autoOcrOn}
                disabled={!data}
                onCheckedChange={(checked) => void toggleAutoOcr(checked)}
                aria-label="Run OCR on upload"
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t px-5 py-3 text-sm">
              <span className="text-muted-foreground">
                Up to {Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024)} MB per file ·{" "}
                {UPLOAD_LIMITS.maxFilesPerBatch} files per batch
              </span>
              <Link href={ROUTES.rules} className="underline underline-offset-4">
                Set limits
              </Link>
            </div>
          </section>
        </div>

        {/* ── Headline numbers for the range ──────────────────────────── */}
        <dl className="grid gap-5 sm:grid-cols-3">
          {METRICS.map((m) => (
            <div key={m.id} className="rounded-xl border bg-card px-5 py-4">
              <dt className="text-sm text-muted-foreground">
                {m.id === "jobs" ? "OCR jobs" : m.id === "pages" ? "Pages processed" : "API requests"}
              </dt>
              <dd className="mt-1 text-3xl font-semibold tabular-nums">
                {data ? compact.format(totals[m.id]) : "—"}
              </dd>
            </div>
          ))}
        </dl>

        {/* ── Activity chart ───────────────────────────────────────────── */}
        <ActivityChart
          buckets={buckets}
          metric={metric}
          onMetricChange={setMetric}
          hourly={range === "1"}
          loading={!data}
        />

        {/* ── Recent API requests ─────────────────────────────────────── */}
        <section aria-labelledby="requests-title" className="flex flex-col gap-4">
          <div>
            <h2 id="requests-title" className="text-lg font-semibold tracking-tight">
              API requests
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Most recent requests in the selected range.
            </p>
          </div>
          <div className="flex max-h-[480px] min-h-0 flex-col">
            <LogTable
              columns={REQUEST_COLUMNS}
              rows={eventsInRange}
              rowKey={(e) => e.id}
              loading={query.loading}
              error={query.error}
              emptyTitle="No API requests in range"
              emptyDescription="Widen the date range to see older requests."
            />
          </div>
        </section>
      </div>
    </AppPageLayout>
  );
}

// ── Allowance row ──────────────────────────────────────────────────────────

function AllowanceRow({
  title,
  hint,
  used,
  limit,
  loading,
}: {
  title: string;
  hint: string;
  used: number;
  limit: number;
  loading: boolean;
}) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = percent >= 100 ? "danger" : percent >= 80 ? "warning" : "ok";
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-x-5">
      <div className="min-w-0">
        <p className="truncate text-sm">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{hint}</p>
      </div>
      <div
        role="progressbar"
        aria-label={`${title} used`}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={`${used} of ${limit} (${percent}%)`}
        title={`${used.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")}`}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width]",
            tone === "danger" ? "bg-red-500" : tone === "warning" ? "bg-amber-500" : "bg-blue-500",
          )}
          style={{ width: loading ? "0%" : `${Math.max(percent, used > 0 ? 2 : 0)}%` }}
        />
      </div>
      <p
        className={cn(
          "w-20 text-right text-sm tabular-nums",
          tone === "danger" && "text-red-700 dark:text-red-400",
        )}
      >
        {loading ? "—" : `${percent}% used`}
      </p>
    </div>
  );
}

// ── Chart ──────────────────────────────────────────────────────────────────

type Bucket = { key: string; label: string; jobs: number; pages: number; requests: number };

function buildBuckets(
  range: LogRange,
  now: number,
  jobs: JobRow[],
  events: UsageEvent[],
): Bucket[] {
  const hourly = range === "1";
  const size = hourly ? 60 * 60 * 1000 : DAY_MS;
  let start: number;
  if (hourly) {
    start = Math.floor(now / size) * size - 23 * size;
  } else if (range === "all") {
    const times = [...jobs.map((j) => j.createdAt), ...events.map((e) => e.at)].map(Date.parse);
    const earliest = times.length ? Math.min(...times) : now;
    // Cap at 90 days so bars stay readable.
    start = Math.max(startOfUtcDay(earliest), startOfUtcDay(now) - 89 * DAY_MS);
  } else {
    start = startOfUtcDay(now) - (Number(range) - 1) * DAY_MS;
  }
  const count = Math.floor((now - start) / size) + 1;
  const fmt = new Intl.DateTimeFormat("en-US", hourly
    ? { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }
    : { month: "short", day: "numeric", timeZone: "UTC" });
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => ({
    key: String(start + i * size),
    label: fmt.format(new Date(start + i * size)),
    jobs: 0,
    pages: 0,
    requests: 0,
  }));
  const indexOf = (iso: string) => Math.floor((Date.parse(iso) - start) / size);
  for (const job of jobs) {
    const b = buckets[indexOf(job.createdAt)];
    if (b) {
      b.jobs += 1;
      b.pages += job.pages;
    }
  }
  for (const event of events) {
    const b = buckets[indexOf(event.at)];
    if (b) b.requests += 1;
  }
  return buckets;
}

function ActivityChart({
  buckets,
  metric,
  onMetricChange,
  hourly,
  loading,
}: {
  buckets: Bucket[];
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  hourly: boolean;
  loading: boolean;
}) {
  const [hovered, setHovered] = React.useState<number | null>(null);
  const [showTable, setShowTable] = React.useState(false);
  const unit = METRICS.find((m) => m.id === metric)?.unit ?? "";
  const max = Math.max(1, ...buckets.map((b) => b[metric]));
  const active = hovered !== null ? buckets[hovered] : null;
  // Label every Nth bucket so the axis never collides.
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 8));

  return (
    <section aria-labelledby="activity-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="activity-title" className="text-lg font-semibold tracking-tight">
            {hourly ? "Hourly" : "Daily"} activity
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            OCR jobs, pages and API requests for the selected range.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
          >
            <Table2 className="size-4" />
            {showTable ? "Chart" : "Table"}
          </Button>
          <div role="group" aria-label="Chart metric" className="flex rounded-lg border bg-muted/50 p-0.5">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => onMetricChange(m.id)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  metric === m.id
                    ? "bg-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-5">
        {loading ? (
          <div className="h-56 animate-pulse rounded-lg bg-muted/50" />
        ) : showTable ? (
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                <tr>
                  <th className="py-2 font-normal">{hourly ? "Hour (UTC)" : "Day (UTC)"}</th>
                  {METRICS.map((m) => (
                    <th key={m.id} className="py-2 text-right font-normal">
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {buckets.map((b) => (
                  <tr key={b.key} className="border-t">
                    <td className="py-1.5">{b.label}</td>
                    <td className="py-1.5 text-right">{b.jobs}</td>
                    <td className="py-1.5 text-right">{b.pages}</td>
                    <td className="py-1.5 text-right">{b.requests}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <figure aria-label={`${unit} per ${hourly ? "hour" : "day"}`}>
            <div className="relative h-56 pl-10">
              {/* Recessive grid + y labels (0, half, max) */}
              {[1, 0.5, 0].map((f) => (
                <div
                  key={f}
                  className="pointer-events-none absolute right-0 left-10 border-t border-dashed border-border/70"
                  style={{ top: `${(1 - f) * 100}%` }}
                >
                  <span className="absolute -top-2 -left-10 w-8 text-right text-xs text-muted-foreground tabular-nums">
                    {compact.format(Math.round(max * f))}
                  </span>
                </div>
              ))}
              <div
                className="relative flex h-full items-end gap-[2px]"
                onMouseLeave={() => setHovered(null)}
              >
                {buckets.map((b, i) => {
                  const value = b[metric];
                  return (
                    <div
                      key={b.key}
                      className="group flex h-full min-w-0 flex-1 flex-col justify-end"
                      onMouseEnter={() => setHovered(i)}
                      aria-label={`${b.label}: ${value} ${unit}`}
                      role="img"
                    >
                      <div
                        className={cn(
                          "rounded-t-[4px] transition-colors",
                          hovered === i ? "bg-foreground" : "bg-foreground/55",
                        )}
                        style={{ height: value ? `max(2px, ${(value / max) * 100}%)` : 0 }}
                      />
                    </div>
                  );
                })}
              </div>
              {active ? (
                <div
                  className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
                  style={{
                    left: `calc(2.5rem + (100% - 2.5rem) * ${((hovered ?? 0) + 0.5) / buckets.length})`,
                  }}
                >
                  <p className="text-muted-foreground">{active.label}</p>
                  <p className="font-medium tabular-nums">
                    {active[metric].toLocaleString("en-US")} {unit}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="mt-2 flex pl-10 text-xs text-muted-foreground">
              {buckets.map((b, i) => (
                <span key={b.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
                  {i % labelEvery === 0 ? b.label : ""}
                </span>
              ))}
            </div>
          </figure>
        )}
      </div>
    </section>
  );
}

// ── Request log columns ────────────────────────────────────────────────────

const REQUEST_COLUMNS: LogColumn<UsageEvent>[] = [
  {
    id: "time",
    header: "Time",
    required: true,
    className: "w-44 whitespace-nowrap tabular-nums text-muted-foreground",
    cell: (e) => formatLogTime(e.at),
  },
  {
    id: "status",
    header: "Status",
    className: "w-28",
    cell: (e) => (
      <StatusDot tone={e.responseStatus < 400 ? "success" : "danger"} colorText>
        {e.responseStatus}
      </StatusDot>
    ),
  },
  {
    id: "endpoint",
    header: "Endpoint",
    cell: (e) => (
      <span className="flex min-w-0 items-center gap-2">
        <span className="rounded border px-1.5 font-mono text-[11px] text-muted-foreground">
          {e.method}
        </span>
        <code className="truncate font-mono text-xs">{e.endpoint}</code>
      </span>
    ),
  },
  {
    id: "latency",
    header: "Latency",
    align: "right",
    className: "hidden w-28 whitespace-nowrap tabular-nums sm:table-cell",
    cell: (e) => `${e.latencyMs} ms`,
  },
  {
    id: "key",
    header: "API key",
    className: "hidden w-40 md:table-cell",
    cell: (e) => (
      <span className="block truncate font-mono text-xs text-muted-foreground">{e.apiKeyId}</span>
    ),
  },
];
