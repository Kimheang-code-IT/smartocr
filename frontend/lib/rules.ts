import { RUNTIME } from "@/lib/config/runtime"
import { SAMPLE_RULES } from "@/lib/mock/rules"

/** Workspace rules: who may use which model, and how much. */

export type RuleKind = "models" | "pages" | "jobs" | "export"
export type TargetKind = "user" | "role" | "apiKey"

export type RuleTarget = { kind: TargetKind; id: string; label: string }

export type Rule = {
  id: string
  kind: RuleKind
  target: RuleTarget
  /** models: block one model, or allow only that model. */
  mode?: "block" | "only"
  modelId?: string
  /** pages: max pages per document · jobs: max OCR jobs per day. */
  limit?: number
  createdAt: string
}

export const RULES_KEY = "smartocr.demo.rules.v1"

/** What a workspace starts with; the example is only shown without an API. */
export const SEED_RULES: Rule[] = RUNTIME.mode === "mock" ? SAMPLE_RULES : []
