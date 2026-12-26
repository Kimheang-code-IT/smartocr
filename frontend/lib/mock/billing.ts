import { periodEnd, type AdminInvoice, type BillingInterval, type Payment, type Subscription, type SubscriptionStatus } from "@/lib/billing";
import { ORGANIZATIONS, TEAM_WORKSPACES } from "@/lib/mock/organizations";
import { DAY_MS } from "@/lib/mock/sample-time";
import { FREE_PLAN, SEED_PLANS, type PlanDraft } from "@/lib/plans";

/**
 * One ledger for the client's Billing page and the admin's Subscriptions and
 * Payments: a workspace's subscription, one invoice a month since it was
 * created, and the payments for them. Sample amounts; nothing is charged.
 */

export type Ledger = { subscription: Subscription; invoices: AdminInvoice[]; payments: Payment[] };

const SCENARIOS = new Map<string, { planId: string; subscription: SubscriptionStatus }>(
  [...TEAM_WORKSPACES, ...ORGANIZATIONS].map((w) => [w.id, w]),
);
const METHODS = ["Visa ending 4242", "Bank transfer", "Mastercard ending 5100", "KHQR"];
const TRIAL_DAYS = 14;

function addMonths(iso: string, months: number): Date {
  const start = new Date(iso);
  // Day 28 at most, so every month has it.
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, Math.min(start.getUTCDate(), 28), 2));
}

/** `order` is the workspace's position in the full list; it keeps invoice numbers unique. */
export function ledgerFor(
  workspace: { id: string; name: string; createdAt: string; ownerEmail: string | null },
  order: number,
  now = Date.now(),
): Ledger {
  const scenario = SCENARIOS.get(workspace.id) ?? { planId: FREE_PLAN.id, subscription: "active" as const };
  const plan = SEED_PLANS.find((p) => p.id === scenario.planId) ?? FREE_PLAN;
  const amountCents = (plan.priceMonthly ?? 0) * 100;
  const status = scenario.subscription;
  const trialing = status === "trialing";

  const dates: Date[] = [];
  for (let month = 0; !trialing && addMonths(workspace.createdAt, month).getTime() <= now; month++) {
    dates.push(addMonths(workspace.createdAt, month));
  }
  if (!trialing && dates.length === 0) dates.push(new Date(workspace.createdAt));
  const next = addMonths(workspace.createdAt, dates.length);
  // Canceled last month: the current month is no longer invoiced.
  if (status === "canceled") dates.pop();

  const base = { workspaceId: workspace.id, workspaceName: workspace.name };
  const invoices: AdminInvoice[] = [];
  const payments: Payment[] = [];
  dates.forEach((date, i) => {
    const last = i === dates.length - 1;
    const month = date.toISOString().slice(0, 7);
    const number = `SOCR-${month}-${String(order + 1).padStart(2, "0")}`;
    const method = METHODS[order % METHODS.length];
    // One customer was refunded for a month; the past-due one hasn't paid the latest.
    const unpaid = last && status === "past_due";
    const refunded = amountCents > 0 && order % 5 === 3 && i === dates.length - 2;
    invoices.push({
      ...base,
      id: `inv-${workspace.id}-${month}`,
      number,
      name: `SmartOCR ${plan.name} plan`,
      kind: "subscription",
      status: amountCents === 0 ? "no_charge" : unpaid ? "open" : refunded ? "refunded" : "paid",
      date: date.toISOString(),
      method: amountCents === 0 || unpaid ? null : method,
      amountCents,
      currency: "USD",
    });
    if (amountCents === 0) return;
    const pay = (suffix: string, delayMs: number, extra: Pick<Payment, "status" | "failureReason">) => {
      const at = date.getTime() + delayMs;
      if (at > now) return;
      payments.push({ ...base, id: `pay-${workspace.id}-${month}${suffix}`, invoiceNumber: number, amountCents, method, createdAt: new Date(at).toISOString(), ...extra });
    };
    if (unpaid) {
      pay("-1", 60_000, { status: "failed", failureReason: method === "Bank transfer" ? "Transfer rejected" : "Card declined" });
      pay("-2", 3 * DAY_MS, { status: "failed", failureReason: "Not enough funds" });
    } else {
      pay("", 60_000, { status: refunded ? "refunded" : "succeeded", failureReason: null });
    }
  });

  const newestFirst = (a: string, b: string) => b.localeCompare(a);
  return {
    subscription: {
      ...base,
      id: `sub-${workspace.id}`,
      ownerEmail: workspace.ownerEmail,
      planId: plan.id,
      planName: plan.name,
      status,
      amountCents,
      pagesPerMonth: plan.pagesPerMonth,
      apiRequestsPerMonth: plan.requestsPerMonth ?? null,
      createdAt: workspace.createdAt,
      currentPeriodEnd:
        status === "canceled"
          ? addMonths(workspace.createdAt, dates.length).toISOString()
          : trialing
            ? new Date(Date.parse(workspace.createdAt) + TRIAL_DAYS * DAY_MS).toISOString()
            : amountCents === 0
              ? null
              : next.toISOString(),
    },
    invoices: invoices.sort((a, b) => newestFirst(a.date, b.date)),
    payments: payments.sort((a, b) => newestFirst(a.createdAt, b.createdAt)),
  };
}

/** A plan someone subscribed to in this browser, as it was offered then. */
export type PlanChange = { plan: PlanDraft; interval: BillingInterval; method: string; startedAt: string };

/** The ledger once that plan started: billed on the start date and each renewal since. */
export function withPlanChange(ledger: Ledger, { plan, interval, method, startedAt }: PlanChange, index: number, now = Date.now()): Ledger {
  const { workspaceId, workspaceName } = ledger.subscription;
  const monthly = (plan.priceMonthly ?? 0) * 100;
  const amountCents = interval === "annual" ? monthly * 12 : monthly;
  const invoices = ledger.invoices.filter((i) => i.date < startedAt);
  const payments = ledger.payments.filter((p) => p.createdAt < startedAt);
  const order = ledger.invoices[0]?.number.split("-")[3] ?? "00";
  let start = new Date(startedAt);
  do {
    const date = start.toISOString();
    const month = date.slice(0, 7);
    const number = `SOCR-${month}-${order}-${index + 2}`;
    const base = { workspaceId, workspaceName, amountCents, method };
    invoices.unshift({ ...base, id: `inv-${workspaceId}-${month}-${index}`, number, name: `SmartOCR ${plan.name} plan`, kind: "subscription", status: "paid", date, currency: "USD" });
    payments.unshift({ ...base, id: `pay-${workspaceId}-${month}-${index}`, invoiceNumber: number, status: "succeeded", failureReason: null, createdAt: date });
    start = periodEnd(start, interval);
  } while (start.getTime() <= now);
  return {
    subscription: {
      ...ledger.subscription,
      planId: plan.id,
      planName: plan.name,
      status: "active",
      amountCents: monthly,
      pagesPerMonth: plan.pagesPerMonth,
      apiRequestsPerMonth: plan.requestsPerMonth ?? null,
      currentPeriodEnd: start.toISOString(),
    },
    invoices,
    payments,
  };
}
