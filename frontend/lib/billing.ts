/**
 * Billing demo data (frontend only). SmartOCR has no payment provider and no
 * approved pricing yet, so the plan is free, amounts are $0.00 and the
 * invoice list is SAMPLE data generated from the current month. Replace with
 * the billing API once pricing and a provider are approved.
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
}

export type CompanyDetails = {
  name: string
  address: string
  taxId: string
}

export type SpendLimit = { cents: number } | null

export const BILLING_PLAN = {
  name: "SmartOCR Demo",
  price: "Free",
  /** Pricing is a team/supervisor decision — nothing is published yet. */
  note: "Pricing not decided",
} as const

export const COMPANY_KEY = "smartocr.demo.billing.company.v1"
export const SPEND_LIMIT_KEY = "smartocr.demo.billing.spendLimit.v1"

export const DEFAULT_COMPANY: CompanyDetails = { name: "", address: "Cambodia", taxId: "" }

/** One sample "no charge" invoice per month for the last `months` months. */
export function sampleInvoices(now = new Date(), months = 6): Invoice[] {
  return Array.from({ length: months }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    const yyyy = date.getUTCFullYear()
    const mm = String(date.getUTCMonth() + 1).padStart(2, "0")
    return {
      id: `inv-${yyyy}-${mm}`,
      number: `SOCR-${yyyy}-${mm}`,
      name: "SmartOCR Demo plan",
      kind: "subscription" as const,
      status: "no_charge" as const,
      date: date.toISOString(),
      method: null,
      amountCents: 0,
      currency: "USD" as const,
    }
  })
}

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
