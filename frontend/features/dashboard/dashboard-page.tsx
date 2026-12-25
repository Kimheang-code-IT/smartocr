"use client"

import { ModelLogo } from "@/components/shared/model-logo"
import * as React from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
} from "lucide-react"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { Button } from "@/components/ui/button"
import { getApi, useMockQuery, useDataVersion, refreshQueries } from "@/lib/api/api-client"
import { listJobRows } from "@/lib/api/job-rows"
import { ROUTES } from "@/lib/config/env"
import { formatMoney } from "@/lib/billing"
import { useSubscription } from "@/hooks/use-subscription"
import { OCR_STATUS_LABEL } from "@/lib/formatters"
import type { OcrJob } from "@/lib/types"
import { cn } from "@/lib/utils"
import { jobModel, primaryModel } from "@/lib/ocr-options"
import type { ModelRow } from "@/lib/models-catalog"
import { UsageChart } from "@/features/dashboard/usage-chart"

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

/**
 * Home dashboard, modelled on the approved console reference: usage headline
 * + cumulative chart on the left, "Get started" carousel and a compact
 * request list on the right.
 */

const GETTING_STARTED_KEY = "smartocr.demo.gettingStarted.v1"
const GETTING_STARTED_EVENT = "smartocr:getting-started-dismissed"

const GETTING_STARTED_STEPS = [
  {
    title: "Run your first OCR",
    description: "Upload a document on the OCR page and watch it being processed.",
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
    description: "Create a key to connect SmartOCR to your own app.",
    href: ROUTES.apiKeys,
    required: true,
    done: () => false,
  },
  {
    title: "Read the API reference",
    description: "See request, job status and result examples.",
    href: ROUTES.apiDocs,
    required: false,
    done: () => false,
  },
  {
    title: "Browse the model page",
    description: "See what each OCR model can read.",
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
  const { subscription, planName, pagesPerMonth } = useSubscription()
  const version = useDataVersion()
  const [stepIndex, setStepIndex] = React.useState(0)
  const dismissed = React.useSyncExternalStore(
    subscribeToDismissal,
    readDismissed,
    () => false
  )

  const dashboard = useMockQuery(async () => {
    const [metrics, jobs] = await Promise.all([getApi().reports.getDashboard(), listJobRows()])
    return { metrics, jobs }
  }, [version])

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
      pages: completed
        .filter((job) => (job.finishedAt ?? job.updatedAt).startsWith(key))
        .reduce((sum, job) => sum + (job.document?.pageCount ?? 0), 0),
    }
  })
  const month = monthDays[0].date.slice(0, 7)
  const pagesByModel = new Map<string, { model: ModelRow; pages: number }>()
  for (const job of completed) {
    if (!(job.finishedAt ?? job.updatedAt).startsWith(month)) continue
    const model = jobModel(job)
    const pages = (pagesByModel.get(model.id)?.pages ?? 0) + (job.document?.pageCount ?? 0)
    pagesByModel.set(model.id, { model, pages })
  }
  const topModel = [...pagesByModel.values()].sort((a, b) => b.pages - a.pages)[0] ?? { model: primaryModel(), pages: 0 }
  let running = 0
  const cumulative = monthDays.map((day) => {
    running += day.pages
    return { ...day, total: running }
  })
  const usedPct = Math.min(
    150,
    Math.round((running / pagesPerMonth) * 100)
  )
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

  const recentJobs = (data?.jobs ?? []).slice(0, 4)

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
            onClick={refreshQueries}
          >
            Try again
          </Button>
        </div>
      ) : data ? (
        // Sized by the page area, which narrows when the assistant is open.
        <div className="@container w-full">
        <div className="grid grid-cols-1 w-full gap-10 pb-6 @4xl:grid-cols-[minmax(0,1fr)_360px] @6xl:gap-14 @6xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* ── Main column: usage hero + info cards ─────────────────────── */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-medium tracking-tight">
                  Monthly {usedPct}% used
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {planName} plan · Resets in {daysLeft}d ·{" "}
                  {usedPct >= 100 ? (
                    <span className="text-amber-700 dark:text-amber-400">
                      Monthly limit reached
                    </span>
                  ) : (
                    <span>
                      {Math.max(0, pagesPerMonth - running).toLocaleString()} pages left
                    </span>
                  )}
                </p>
              </div>
              <Button variant="outline" nativeButton={false} render={<Link href={ROUTES.apiUsage} />}>
                My usage
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <UsageChart days={cumulative} today={dayOfMonth} limit={pagesPerMonth} />

            {/* Info cards row */}
            <div className="mt-10 grid gap-3 sm:grid-cols-3">
              <InfoCard
                title="Limits"
                description="Pages used"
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
                          .slice(Math.max(0, dayOfMonth - 7), dayOfMonth)
                          .reduce((sum, day) => sum + day.pages, 0)}{" "}
                        pages
                      </span>
                    </p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{
                          width: `${Math.min(100, Math.round((perDay * 7 / pagesPerMonth) * 100))}%`,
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
                    <ModelLogo model={topModel.model} className="size-7 rounded-md p-1" />
                    <span className="font-medium text-foreground">{topModel.model.name}</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {topModel.pages.toLocaleString()} {topModel.pages === 1 ? "page" : "pages"}
                  </span>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Reads PDF, PNG and JPEG
                </p>
              </InfoCard>

              <InfoCard
                title="Billing"
                description={`${planName} plan`}
                href={ROUTES.billing}
              >
                <div className="mt-3 text-xs text-muted-foreground">
                  <p>
                    {subscription?.amountCents ? `${formatMoney(subscription.amountCents)} a month` : "No charges this month."}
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
                    <h2 id="get-started-title" className="text-base font-medium">
                      Get started
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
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

                <div className="relative mt-8">
                  {/* The next card, peeking out from behind. */}
                  {stepIndex < stepState.length - 1 ? (
                    <div aria-hidden="true" className="absolute inset-x-4 -top-2.5 h-8 rounded-t-xl bg-foreground/35" />
                  ) : null}
                  <div className="relative flex min-h-46 flex-col rounded-2xl border border-blue-700/60 bg-linear-to-b from-[#4468f2] to-[#3557ee] p-5 text-white">
                    <p className="text-[15px] font-medium">
                      Step {stepIndex + 1} · {currentStep.title}
                    </p>
                    <p className="mt-1 max-w-80 text-[15px] leading-relaxed text-white/90">{currentStep.description}</p>
                    <Link
                      href={currentStep.href}
                      className="mt-auto inline-flex items-center gap-2 self-start rounded pt-6 text-[15px] font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <ChevronRight className="size-4" />
                      {currentStep.isDone ? "Review step" : "Show guide"}
                    </Link>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="mt-7 h-10 w-full"
                  onClick={dismissGettingStarted}
                >
                  Dismiss
                </Button>
              </section>
            ) : null}

            <section aria-labelledby="requests-title" className={dismissed ? "border-b pb-8" : "mt-7 border-y py-8"}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="requests-title" className="text-base font-medium">
                    Requests
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {data.jobs.length > 1 ? `Last ${Math.min(data.jobs.length, STRIP_SLOTS)} requests` : "Latest OCR requests"}
                  </p>
                </div>
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={ROUTES.systemLogs} />}
                >
                  Details
                  <ChevronRight className="size-4" />
                </Button>
              </div>

              <RequestStrip jobs={data.jobs.slice(0, STRIP_SLOTS)} />

              <ul className="mt-6 flex flex-col gap-4">
                {recentJobs.length === 0 ? (
                  <li className="py-6 text-center text-xs text-muted-foreground">
                    No OCR jobs yet — run your first one from the OCR page.
                  </li>
                ) : (
                  recentJobs.map((job) => (
                    <li
                      key={job.id}
                      className="flex items-center gap-3 text-sm"
                    >
                      <span
                        className={cn(
                          "w-23 shrink-0 rounded-sm border bg-muted px-1.5 py-0.5 text-center text-xs font-medium text-muted-foreground",
                          job.status === "failed" && "text-red-700 dark:text-red-400"
                        )}
                      >
                        {OCR_STATUS_LABEL[job.status]}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-foreground">
                          {jobModel(job).name}
                        </span>
                        <span className="text-muted-foreground">
                          {" · "}
                          {job.document?.name ?? "Removed document"}
                        </span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {shortDate.format(new Date(job.createdAt))}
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

// ── Requests strip: one slot per recent job, taller = took longer ─────────────

const STRIP_SLOTS = 40

function RequestStrip({ jobs }: { jobs: OcrJob[] }) {
  const longest = Math.max(1, ...jobs.map((job) => job.durationMs ?? 0))
  const slots = [...Array<undefined>(STRIP_SLOTS - jobs.length).fill(undefined), ...jobs.slice().reverse()]
  return (
    <div aria-hidden="true" className="mt-6 flex h-11 gap-1">
      {slots.map((job, index) => (
        <div key={job?.id ?? `empty-${index}`} className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex-1 rounded-[1px] bg-muted" />
          <div
            className={job?.status === "failed" ? "rounded-[1px] bg-yellow-600 dark:bg-yellow-400" : "rounded-[1px] bg-foreground/15"}
            style={{ height: `${Math.max(7, ((job?.durationMs ?? 0) / longest) * 85)}%` }}
          />
        </div>
      ))}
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
