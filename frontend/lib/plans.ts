import { UPLOAD_LIMITS } from "@/lib/config/env"

/**
 * Plan catalog shared by Admin › Plans (edits it) and /subscription (shows it).
 *
 * SmartOCR has no approved pricing and no billing API, so plans live in this
 * browser only and nobody can subscribe. "Free" mirrors the upload limits the
 * app really checks; "Pro" and "Team" are PROPOSALS without a price.
 */

export type PlanDraft = {
  id: string
  name: string
  description: string
  /** USD per month; null = price not decided. */
  priceMonthly: number | null
  /** Pages per month; null = no monthly quota. */
  pagesPerMonth: number | null
  maxFileMb: number
  status: "active" | "draft"
  /** Selling points on the plan card; the plan's limits are shown when empty. */
  features?: string[]
}

export const PLANS_KEY = "smartocr.admin.plans.v1"

const APP_MAX_FILE_MB = UPLOAD_LIMITS.maxFileBytes / (1024 * 1024)

export const SEED_PLANS: PlanDraft[] = [
  {
    id: "plan-demo",
    name: "Free",
    description: "Current workspace plan. No charges.",
    priceMonthly: 0,
    pagesPerMonth: null,
    maxFileMb: APP_MAX_FILE_MB,
    status: "active",
  },
  {
    id: "plan-pro",
    name: "Pro",
    description: "For people who process documents every day.",
    priceMonthly: null,
    pagesPerMonth: null,
    maxFileMb: APP_MAX_FILE_MB,
    status: "draft",
    features: ["Everything in Free", "Higher limits", "Built for larger document batches"],
  },
  {
    id: "plan-team",
    name: "Team",
    description: "For teams that share one workspace.",
    priceMonthly: null,
    pagesPerMonth: null,
    maxFileMb: APP_MAX_FILE_MB,
    status: "draft",
    features: ["Everything in Pro", "Limits shared by all members", "One bill for the whole workspace"],
  },
]

/** Monthly page quota. A missing quota on a draft just isn't decided yet. */
export function pageQuotaLabel(plan: PlanDraft): string {
  if (plan.pagesPerMonth !== null) return plan.pagesPerMonth.toLocaleString("en-US")
  return plan.status === "active" ? "No monthly limit" : "Not decided"
}

export function planFeatures(plan: PlanDraft): string[] {
  if (plan.features?.length) return plan.features
  return [
    plan.pagesPerMonth !== null
      ? `${pageQuotaLabel(plan)} pages a month`
      : plan.status === "active"
        ? "No monthly page limit"
        : "Page limit not decided",
    `Files up to ${plan.maxFileMb} MB`,
    `PDFs up to ${UPLOAD_LIMITS.maxPdfPages} pages`,
    `${UPLOAD_LIMITS.maxFilesPerBatch} files per upload`,
  ]
}
