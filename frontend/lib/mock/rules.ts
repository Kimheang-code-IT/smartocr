import { sampleDate } from "@/lib/mock/sample-time"
import type { Rule, RuleTarget } from "@/lib/rules"

/** Example rules for the sample workspace; the targets are its members and API keys. */

const role = (id: string, label: string): RuleTarget => ({ kind: "role", id, label })
const user = (id: string, label: string): RuleTarget => ({ kind: "user", id, label })
const key = (n: number, label: string): RuleTarget => ({ kind: "apiKey", id: `key-ws-demo-${n}`, label })

const ROWS: Omit<Rule, "id" | "createdAt">[] = [
  { kind: "models", mode: "block", modelId: "mistral-ocr", target: role("viewer", "Viewers") },
  { kind: "export", target: role("viewer", "Viewers") },
  { kind: "jobs", limit: 40, target: role("member", "Members") },
  { kind: "pages", limit: 50, target: role("member", "Members") },
  { kind: "pages", limit: 20, target: user("u-analyst-dara", "Chan Dara") },
  { kind: "models", mode: "only", modelId: "dots-mocr", target: user("u-finance-ratana", "Lim Ratana") },
  { kind: "jobs", limit: 100, target: user("u-team-mate", "Sokha Chen") },
  { kind: "export", target: user("u-auditor-sophy", "Nhep Sophy") },
  { kind: "jobs", limit: 200, target: key(1, "Accounting sync") },
  { kind: "pages", limit: 10, target: key(2, "Mobile scanner") },
  { kind: "models", mode: "block", modelId: "google-document-ai", target: key(4, "Website upload form") },
  { kind: "jobs", limit: 25, target: key(5, "Data export script") },
]

export const SAMPLE_RULES: Rule[] = ROWS.map((row, i) => ({
  ...row,
  id: `rule-seed-${i + 1}`,
  createdAt: sampleDate(2 + i * 6, 480 + i * 23),
}))
