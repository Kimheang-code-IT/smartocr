/**
 * Billing types and labels. Subscriptions, invoices and payments come from
 * `getApi()`. There is no payment provider yet, so nothing is ever charged.
 */

export type InvoiceStatus = "paid" | "no_charge" | "refunded" | "open"

export type Invoice = {
  id: string
  /** Invoice number shown to users, e.g. "SOCR-2026-12". */
  number: string
  name: string
  kind: "subscription" | "top_up" | "refund" | "adjustment"
  status: InvoiceStatus
  /** ISO date (UTC). */
  date: string
  /** Payment method label, or null when nothing was charged. */
  method: string | null
  amountCents: number
  currency: "USD"
  /** Short-lived link to the PDF, when the API issued one. */
  pdfUrl?: string | null
}

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "expired"

/** A workspace's plan and what it includes. */
export type Subscription = {
  id: string
  workspaceId: string
  workspaceName: string
  ownerEmail: string | null
  planId: string
  planName: string
  status: SubscriptionStatus
  /** Per month. */
  amountCents: number
  pagesPerMonth: number | null
  apiRequestsPerMonth: number | null
  createdAt: string
  /** Next renewal, end of the trial or end of access; null when there is no billing cycle. */
  currentPeriodEnd: string | null
}

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded"

export type Payment = {
  id: string
  workspaceId: string
  workspaceName: string
  invoiceNumber: string | null
  amountCents: number
  status: PaymentStatus
  method: string | null
  failureReason: string | null
  createdAt: string
}

export type BillingInterval = "monthly" | "annual"

export type SubscribeInput = {
  planId: string
  interval: BillingInterval
  /** A saved method, or the kind to add while paying. */
  paymentMethod: { id: string } | { type: PaymentMethodType }
}

/** Same day next month or year; the last day when that month is shorter. */
export function periodEnd(start: Date, interval: BillingInterval): Date {
  const end = new Date(start)
  end.setUTCDate(1)
  end.setUTCMonth(end.getUTCMonth() + (interval === "annual" ? 12 : 1))
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()
  end.setUTCDate(Math.min(start.getUTCDate(), lastDay))
  return end
}

export type PaymentMethodType = "card" | "khqr" | "bank_transfer" | "paypal"

/** A saved way to pay. Only a label: never a card or account number. */
export type PaymentMethod = {
  id: string
  type: PaymentMethodType
  /** "Visa ending 4242" */
  label: string
  /** "08/28" for cards. */
  expires: string | null
  isDefault: boolean
}

/** An invoice as the platform administrator sees it. */
export type AdminInvoice = Invoice & { workspaceId: string; workspaceName: string }

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  paid: "Paid",
  no_charge: "No charge",
  refunded: "Refunded",
  open: "Due",
}

export type CompanyDetails = {
  name: string
  address: string
  taxId: string
}

export type SpendLimit = { cents: number } | null

export const COMPANY_KEY = "smartocr.demo.billing.company.v1"
export const SPEND_LIMIT_KEY = "smartocr.demo.billing.spendLimit.v1"

export const DEFAULT_COMPANY: CompanyDetails = { name: "", address: "Cambodia", taxId: "" }

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export function formatMoney(cents: number): string {
  return money.format(cents / 100)
}

const invoiceDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

/** "Dec 1, 2026" (UTC, so server and client match). */
export function formatInvoiceDate(iso: string): string {
  return invoiceDate.format(new Date(iso))
}

/** A subscription that brings in money this month: not free, on trial or ended. */
export const isPaying = (s: Subscription) => s.amountCents > 0 && (s.status === "active" || s.status === "past_due");

export const sumCents = (rows: { amountCents: number }[]) => rows.reduce((total, row) => total + row.amountCents, 0);
