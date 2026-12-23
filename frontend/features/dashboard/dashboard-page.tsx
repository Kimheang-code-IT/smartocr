"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  ChevronRight,
} from "lucide-react"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { Button } from "@/components/ui/button"
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client"
import { ROUTES } from "@/lib/config/env"
import { formatRelative } from "@/lib/formatters"
import type { Document, OcrJob } from "@/lib/types"

/**
 * Home dashboard, modelled on the approved console reference: usage headline
 * + cumulative chart on the left, "Get started" carousel and a compact
 * request list on the right. Everything runs on demo data and is labelled
 * as such — the "monthly limit" is a simulated quota, not real billing.
 */

const DEMO_MONTHLY_LIMIT = 1000 // simulated pages/month for the usage chart
const GETTING_STARTED_KEY = "smartocr.demo.gettingStarted.v1"
const GETTING_STARTED_EVENT = "smartocr:getting-started-dismissed"

const GETTING_STARTED_STEPS = [
  {
    title: "Run your first OCR",
    description: "Upload a document on the OCR page and watch the demo job process it end to end.",
    href: ROUTES.ocr,
    required: true,
    done: (metrics: { totalFiles: number }) => metrics.totalFiles > 0,
  },
  {
    title: "Review an extracted result",
    description: "Open the extraction history and correct a field on a completed document.",
    href: ROUTES.extraction,
    required: true,
    done: () => false,
  },
  {
    title: "Create an API key",
    description: "Generate a demo key from the API page — no real credentials are issued.",
    href: ROUTES.apiKeys,
    required: true,
    done: () => false,
  },
  {
    title: "Read the API reference",
    description: "See the planned request, job-status and result examples.",
    href: ROUTES.apiDocs,
    required: false,
    done: () => false,
  },
  {
    title: "Browse the model page",
    description: "What dots.mOCR is designed to do — and what is not verified yet.",
    href: ROUTES.apiModels,
    required: false,
    done: () => false,
  },
]

function readDismissed(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(GETTING_STARTED_KEY) === "dismissed"
  } catch {
    return false
  }
}

function subscribeToDismissal(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(GETTING_STARTED_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(GETTING_STARTED_EVENT, callback)
  }
}

export function DashboardPage() {
  const version = useDataVersion()
  const [refreshKey, setRefreshKey] = React.useState(0)
  const [stepIndex, setStepIndex] = React.useState(0)
  const dismissed = React.useSyncExternalStore(
    subscribeToDismissal,
    readDismissed,
    () => false
  )

  const dashboard = useMockQuery(async () => {
    const api = getApi()
    const [metrics, jobs] = await Promise.all([
      api.reports.getDashboard(),
      api.ocr.listJobs(),
    ])
    const documents = await Promise.all(
      [...new Set(jobs.map((job) => job.documentId))].map(async (id) => {
        // Removed documents may still have historical job records.
        const item = await api.documents.get(id).catch(() => null)
        return item?.kind === "file" ? item : null
      })
    )
    const byId = new Map(
      documents
        .filter((doc): doc is Document => doc !== null)
        .map((doc) => [doc.id, doc])
    )
    return {
      metrics,
      jobs: jobs
        .map((job) => ({ ...job, document: byId.get(job.documentId) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }
  }, [version, refreshKey])

  const data = dashboard.data
  const completed = data?.jobs.filter((job) => job.status === "completed") ?? []

  // ── Usage series (current month, cumulative pages vs demo limit) ──────────
  const now = new Date()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const dayOfMonth = now.getDate()
  const monthDays = Array.from({ length: daysInMonth }, (_, index) => {
    const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), index + 1))
    const key = date.toISOString().slice(0, 10)
    return {
      date: key,
      label: key.slice(5).replace("-", "/"),
      pages: completed
        .filter((job) => (job.finishedAt ?? job.updatedAt).startsWith(key))
        .reduce((sum, job) => sum + (job.document?.pageCount ?? 0), 0),
    }
  })
  let running = 0
  const cumulative = monthDays.map((day) => {
    running += day.pages
    return { ...day, total: running }
  })
  const usedPct = Math.min(
    150,
    Math.round((running / DEMO_MONTHLY_LIMIT) * 100)
  )
  const elapsedPct = (dayOfMonth / daysInMonth) * 100
  const forecastPct = Math.round((usedPct / Math.max(elapsedPct, 1)) * 100)
  const perDay = dayOfMonth ? running / dayOfMonth : 0
  const daysLeft = daysInMonth - dayOfMonth

  // ── Getting started progress ──────────────────────────────────────────────
  const metrics = data?.metrics ?? { totalFiles: 0, completedJobs: 0, failedJobs: 0 }
  const stepState = GETTING_STARTED_STEPS.map((step) => ({
    ...step,
    isDone: step.done(metrics),
  }))
  const requiredTotal = stepState.filter((step) => step.required).length
  const requiredDone = stepState.filter((step) => step.required && step.isDone).length
  const optionalTotal = stepState.filter((step) => !step.required).length
  const optionalDone = stepState.filter((step) => !step.required && step.isDone).length
  const currentStep = stepState[stepIndex] ?? stepState[0]

  const dismissGettingStarted = () => {
    try {
      window.localStorage.setItem(GETTING_STARTED_KEY, "dismissed")
    } catch {
      // Private-mode storage: dismissal lasts for this session only.
    }
    window.dispatchEvent(new Event(GETTING_STARTED_EVENT))
  }

  const recentJobs = (data?.jobs ?? []).slice(0, 5)

  return (
    <AppPageLayout scroll="page">
      {dashboard.loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading workspace activity…
        </p>
      ) : dashboard.error ? (
        <div className="py-10 text-center">
          <p className="text-sm">{dashboard.error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Try again
          </Button>
        </div>
      ) : data ? (
        // Sized by the page area, which narrows when the assistant is open.
        <div className="@container w-full">
        <div className="grid w-full gap-10 pb-6 @4xl:grid-cols-[minmax(0,1fr)_360px]">
          {/* ── Main column: usage hero + info cards ─────────────────────── */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-medium tracking-tight">
                  Monthly {usedPct}% used
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Demo OCR usage · Resets in {daysLeft}d ·{" "}
                  {usedPct >= 100 ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      At the demo limit
                    </span>
                  ) : (
                    <span>
                      {Math.max(0, DEMO_MONTHLY_LIMIT - running)} pages left
                    </span>
                  )}
                </p>
              </div>
              <Button variant="outline" nativeButton={false} render={<Link href={ROUTES.apiUsage} />}>
                My usage
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <UsageChart
              cumulative={cumulative}
              usedPct={usedPct}
              forecastPct={forecastPct}
              dayOfMonth={dayOfMonth}
              perDay={perDay}
            />

            {/* Info cards row */}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <InfoCard
                title="Limits"
                description="When demo usage resets"
                href={ROUTES.apiUsage}
              >
                <div className="mt-3 flex flex-col gap-3 text-xs">
                  <div>
                    <p className="flex items-center justify-between">
                      <span>
                        This month ·{" "}
                        <span className="font-medium text-foreground">
                          {usedPct}% used
                        </span>
                      </span>
                    </p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={
                          usedPct >= 100
                            ? "h-full rounded-full bg-red-500"
                            : usedPct >= 80
                              ? "h-full rounded-full bg-amber-500"
                              : "h-full rounded-full bg-primary"
                        }
                        style={{ width: `${Math.min(usedPct, 100)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <p>
                      Last 7 days ·{" "}
                      <span className="font-medium text-foreground">
                        {cumulative
                          .slice(-7)
                          .reduce((sum, day) => sum + day.pages, 0)}{" "}
                        pages
                      </span>
                    </p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{
                          width: `${Math.min(100, Math.round((perDay * 7 / DEMO_MONTHLY_LIMIT) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </InfoCard>

              <InfoCard
                title="Models"
                description="Most used this period"
                href={ROUTES.apiModels}
              >
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground text-background">
                      <Bot className="size-4" />
                    </span>
                    <span className="font-medium text-foreground">dots.mOCR</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {usedPct > 0 ? `>${Math.min(usedPct, 99)}%` : "<1%"}
                  </span>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Fixed model · PDF, PNG, JPEG · demo data only
                </p>
              </InfoCard>

              <InfoCard
                title="Billing"
                description="Requests stop at demo limits"
                href={ROUTES.apiUsage}
              >
                <div className="mt-3 text-xs text-muted-foreground">
                  <p>
                    No billing connected — this workspace runs entirely on
                    simulated data.
                  </p>
                  <p className="mt-2 font-medium text-foreground">
                    {running.toLocaleString()} pages processed
                  </p>
                </div>
              </InfoCard>
            </div>
          </div>

          {/* ── Right rail: get started + requests ───────────────────────── */}
          <aside className="min-w-0">
            {!dismissed ? (
              <section aria-labelledby="get-started-title">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="get-started-title" className="text-sm font-medium">
                      Get started
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {requiredDone} of {requiredTotal} required ·{" "}
                      {optionalDone} of {optionalTotal} optional
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Previous step"
                      disabled={stepIndex === 0}
                      onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
                    >
                      <ArrowLeft className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Next step"
                      disabled={stepIndex >= stepState.length - 1}
                      onClick={() =>
                        setStepIndex((index) => Math.min(stepState.length - 1, index + 1))
                      }
                    >
                      <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-indigo-600 p-4 text-white dark:bg-indigo-500">
                  <p className="text-sm font-medium">
                    Step {stepIndex + 1} · {currentStep.title}
                  </p>
                  <p className="mt-1.5 text-xs text-white/85">
                    {currentStep.description}
                  </p>
                  <Link
                    href={currentStep.href}
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                  >
                    <ChevronRight className="size-3.5" />
                    {currentStep.isDone ? "Review step" : "Show guide"}
                  </Link>
                </div>

                <Button
                  variant="outline"
                  className="mt-2 w-full"
                  onClick={dismissGettingStarted}
                >
                  Dismiss
                </Button>
              </section>
            ) : null}

            <section aria-labelledby="requests-title" className="mt-8">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="requests-title" className="text-sm font-medium">
                    Requests
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Latest OCR jobs in this workspace
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<Link href={ROUTES.systemLogs} />}
                >
                  Details
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>

              <RequestStrip jobs={data.jobs.slice(0, 40)} />

              <ul className="mt-3 flex flex-col">
                {recentJobs.length === 0 ? (
                  <li className="py-6 text-center text-xs text-muted-foreground">
                    No OCR jobs yet — run your first one from the OCR page.
                  </li>
                ) : (
                  recentJobs.map((job) => (
                    <li
                      key={job.id}
                      className="flex items-center gap-2 border-b py-2.5 text-xs last:border-b-0"
                    >
                      <span
                        className={
                          "shrink-0 rounded-sm border px-1.5 py-0.5 font-medium " +
                          (job.status === "completed"
                            ? "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : job.status === "failed"
                              ? "border-transparent bg-red-500/15 text-red-700 dark:text-red-300"
                              : "border-transparent bg-muted text-muted-foreground")
                        }
                      >
                        {job.status === "completed" ? "done" : job.status}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-foreground">
                          dots.mOCR
                        </span>
                        <span className="text-muted-foreground">
                          {" · "}
                          {job.document?.name ?? "Removed document"}
                        </span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {formatRelative(job.createdAt)}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </aside>
        </div>
        </div>
      ) : null}
    </AppPageLayout>
  )
}

// ── Usage chart (SVG line, 0–150% scale, dashed limit + forecast) ────────────

function UsageChart({
  cumulative,
  usedPct,
  forecastPct,
  dayOfMonth,
  perDay,
}: {
  cumulative: { date: string; label: string; pages: number; total: number }[]
  usedPct: number
  forecastPct: number
  dayOfMonth: number
  perDay: number
}) {
  const W = 600
  const H = 240
  const MAX = 150
  const y = (pct: number) => H - (Math.min(pct, MAX) / MAX) * (H - 24) - 12
  const points = cumulative.map((day, index) => {
    const x = (index / Math.max(cumulative.length - 1, 1)) * (W - 8) + 4
    const pct = (day.total / DEMO_MONTHLY_LIMIT) * 100
    return { x, pct: Math.min(pct, MAX), date: day.date, pages: day.pages }
  })
  const last = points[Math.min(dayOfMonth, points.length) - 1] ?? points[0]
  const hasData = points.some((point) => point.pct > 0)

  return (
    <section className="mt-6" aria-label="Cumulative monthly demo usage">
      <div
        role="img"
        aria-label={
          "Cumulative pages this month (demo limit " +
          DEMO_MONTHLY_LIMIT +
          " pages): " +
          cumulative
            .filter((day) => day.pages > 0)
            .map((day) => day.date + ": " + day.total + " pages")
            .join(", ")
        }
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-56 w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* gridlines at 0 / 50 / 100% */}
          {[0, 50, 100].map((pct) => (
            <line
              key={pct}
              x1="36"
              x2={W}
              y1={y(pct)}
              y2={y(pct)}
              stroke="currentColor"
              strokeDasharray={pct === 100 ? "5 5" : "3 5"}
              className={
                pct === 100 ? "text-muted-foreground/70" : "text-border"
              }
              strokeWidth="1"
            />
          ))}
          {["0%", "50%", "100%"].map((label, index) => (
            <text
              key={label}
              x="28"
              y={y(index * 50) + 3}
              textAnchor="end"
              className="fill-muted-foreground text-[9px]"
            >
              {label}
            </text>
          ))}

          {/* forecast: straight line from now to end of month */}
          {hasData && last ? (
            <line
              x1={last.x}
              y1={y(last.pct)}
              x2={W - 4}
              y2={y(Math.min(forecastPct, MAX))}
              stroke="currentColor"
              strokeDasharray="4 4"
              className="text-amber-500"
              strokeWidth="1.5"
            />
          ) : null}

          {/* actual usage line */}
          {hasData ? (
            <polyline
              points={points
                .slice(0, Math.max(dayOfMonth, 1))
                .map((point) => `${point.x},${y(point.pct)}`)
                .join(" ")}
              fill="none"
              stroke="currentColor"
              className="text-emerald-600 dark:text-emerald-400"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          ) : null}

          {/* month-end marker */}
          <line
            x1={W - 4}
            x2={W - 4}
            y1="12"
            y2={H - 12}
            stroke="currentColor"
            className="text-border"
            strokeWidth="1"
            strokeDasharray="2 4"
          />
        </svg>
      </div>

      <div className="mt-2 flex justify-between text-[10px] text-muted-foreground tabular-nums">
        <span>{cumulative[0]?.label}</span>
        <span>
          {cumulative[Math.floor(cumulative.length / 2)]?.label}
        </span>
        <span>{cumulative[cumulative.length - 1]?.label}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          Averaging{" "}
          <span className="font-medium text-foreground">
            {perDay.toFixed(1)}%
          </span>{" "}
          of the demo limit a day
        </span>
        <span className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            Usage
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-amber-500" />
            Forecast
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full border-t border-dashed border-muted-foreground" />
            Demo limit
          </span>
        </span>
      </div>
      {!hasData ? (
        <p className="mt-2 text-xs text-muted-foreground">
          No completed pages yet this month — the forecast is a straight line
          from 0%.
        </p>
      ) : null}
      {usedPct >= 100 ? (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
          Demo limit reached — real usage limits arrive with the backend.
        </p>
      ) : null}
      {/* keeps forecastPct in the aria summary consumers may rely on */}
      <span className="sr-only">
        Forecast end of month: {forecastPct}% · {usedPct}% used so far
      </span>
    </section>
  )
}

// ── Requests mini bar strip (one bar per recent job, deterministic) ──────────

function RequestStrip({ jobs }: { jobs: (OcrJob & { document?: Document })[] }) {
  const bars = jobs
    .slice()
    .reverse()
    .map((job, index) => {
      const seed = [...job.id].reduce((sum, char) => sum + char.charCodeAt(0), index)
      const base = job.status === "completed" ? 0.55 : job.status === "failed" ? 0.9 : 0.35
      const height = Math.min(1, base + ((seed % 40) / 100))
      return { id: job.id + index, height }
    })
  return (
    <div
      aria-hidden="true"
      className="mt-3 flex h-10 items-end gap-[3px]"
    >
      {bars.map((bar) => (
        <div
          key={bar.id}
          className="w-1 flex-1 rounded-sm bg-foreground/15"
          style={{ height: `${bar.height * 100}%` }}
        />
      ))}
      {bars.length === 0 ? (
        <div className="h-px w-full bg-border" />
      ) : null}
    </div>
  )
}

// ── Info card (title + description + chevron link + children) ────────────────

function InfoCard({
  title,
  description,
  href,
  children,
}: {
  title: string
  description: string
  href: string
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-44 flex-col rounded-lg border bg-card p-4 transition-colors hover:bg-muted/40"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        <ChevronRight className="size-4 text-muted-foreground" />
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      <div className="mt-auto pt-3">{children}</div>
    </Link>
  )
}
