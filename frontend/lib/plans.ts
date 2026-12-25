import { UPLOAD_LIMITS } from "@/lib/config/env"
import { RUNTIME } from "@/lib/config/runtime"

/**
 * Plan catalog shared by Admin › Plans (edits it) and /subscription (shows it).
 *
 * "Free" mirrors the upload limits the app really checks. "Pro" and "Team"
 * have NO approved price: with an API they are drafts without one, and only
 * the sample data gives them example prices so billing can be shown.
 */

export type PlanDraft = {
  id: string
  name: string
  description: string
  /** USD per month; null = price not decided. */
  priceMonthly: number | null
  /** Pages per month; null = no monthly quota. */
  pagesPerMonth: number | null
  /** API requests per month. */
  requestsPerMonth?: number | null
  maxFileMb: number
  status: "active" | "draft"
  /** Selling points on the plan card; the plan's limits are shown when empty. */
  features?: string[]
}

export const PLANS_KEY = "smartocr.admin.plans.v2"

/** Free plan quota, also shown on Home and Usage. */
export const FREE_PAGES_PER_MONTH = 1000

const APP_MAX_FILE_MB = UPLOAD_LIMITS.maxFileBytes / (1024 * 1024)

/** Example values, only for the sample data. */
const example = (priceMonthly: number, pagesPerMonth: number, requestsPerMonth: number) =>
  RUNTIME.mode === "mock"
    ? { priceMonthly, pagesPerMonth, requestsPerMonth, status: "active" as const }
    : { priceMonthly: null, pagesPerMonth: null, requestsPerMonth: null, status: "draft" as const }

export const SEED_PLANS: PlanDraft[] = [
  {
    id: "plan-demo",
    name: "Free",
    description: "Everything you need to get started.",
    priceMonthly: 0,
    pagesPerMonth: FREE_PAGES_PER_MONTH,
    requestsPerMonth: 500,
    maxFileMb: APP_MAX_FILE_MB,
    status: "active",
  },
  {
    id: "plan-pro",
    name: "Pro",
    description: "For people who process documents every day.",
    ...example(19, 10_000, 5_000),
    maxFileMb: APP_MAX_FILE_MB,
    features: ["Everything in Free", "Higher limits", "Built for larger document batches"],
  },
  {
    id: "plan-team",
    name: "Team",
    description: "For teams that share one workspace.",
    ...example(59, 50_000, 25_000),
    maxFileMb: APP_MAX_FILE_MB,
    features: ["Everything in Pro", "Limits shared by all members", "One bill for the whole workspace"],
  },
]

export const FREE_PLAN = SEED_PLANS[0]

/** Monthly page quota. A missing quota on a draft just isn't decided yet. */
export function pageQuotaLabel(plan: PlanDraft): string {
  if (plan.pagesPerMonth !== null) return plan.pagesPerMonth.toLocaleString("en-US")
  return plan.status === "active" ? "No monthly limit" : "To be announced"
}

export function planFeatures(plan: PlanDraft): string[] {
  if (plan.features?.length) return plan.features
  return [
    plan.pagesPerMonth !== null
      ? `${pageQuotaLabel(plan)} pages a month`
      : plan.status === "active"
        ? "No monthly page limit"
        : "Page limit to be announced",
    `Files up to ${plan.maxFileMb} MB`,
    `PDFs up to ${UPLOAD_LIMITS.maxPdfPages} pages`,
    `${UPLOAD_LIMITS.maxFilesPerBatch} files per upload`,
  ]
}
