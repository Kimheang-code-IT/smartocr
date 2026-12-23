"use client"

import * as React from "react"
import Link from "next/link"
import { Check, ChevronRight, Download } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PaymentMethods } from "@/features/billing/payment-methods"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { ListTable, StackedCell, type ListColumn } from "@/components/shared/list-table"
import { PageHeader } from "@/components/shared/page-header"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import {
  COMPANY_KEY,
  DEFAULT_COMPANY,
  SPEND_LIMIT_KEY,
  formatInvoiceDate,
  formatMoney,
  INVOICE_STATUS_LABEL as STATUS_LABEL,
  type CompanyDetails,
  type Invoice,
  type InvoiceStatus,
  type Subscription,
  type SpendLimit,
} from "@/lib/billing"
import { useSubscription } from "@/hooks/use-subscription"
import { ROUTES } from "@/lib/config/env"
import { downloadTextFile } from "@/lib/formatters"
import { getApi, useMockQuery } from "@/lib/api/api-client"
import { useSession } from "@/lib/session"

/**
 * /billing — plan, balance and invoices on one page.
 * No payment provider is connected, so credits can't be bought. Company
 * details and the spend limit are saved per workspace.
 */

export function BillingPage() {
  const { session } = useSession()
  const { subscription, planName } = useSubscription()
  const price = subscription?.amountCents ?? 0
  const canManage = session?.user.role === "owner"
  const [company, setCompany] = useWorkspaceState<CompanyDetails>(COMPANY_KEY, DEFAULT_COMPANY)
  const [spendLimit, setSpendLimit] = useWorkspaceState<SpendLimit>(SPEND_LIMIT_KEY, null)
  const invoicesQuery = useMockQuery(() => getApi().billing.listInvoices(), [])
  const invoices = invoicesQuery.data ?? []
  const [invoice, setInvoice] = React.useState<Invoice | null>(null)
  const [companyOpen, setCompanyOpen] = React.useState(false)
  const [limitOpen, setLimitOpen] = React.useState(false)
  const [dialogKey, setDialogKey] = React.useState(0)

  const columns: ListColumn<Invoice>[] = [
    {
      id: "date",
      header: "Date",
      cell: (item) => (
        <StackedCell
          primary={<span className="font-medium">{formatInvoiceDate(item.date)}</span>}
          secondary={item.name}
        />
      ),
    },
    {
      id: "number",
      header: "Invoice",
      className: "hidden md:table-cell",
      cell: (item) => <span className="text-muted-foreground">{item.number}</span>,
    },
    { id: "status", header: "Status", cell: (item) => <InvoiceStatusBadge status={item.status} /> },
    {
      id: "total",
      header: "Total",
      align: "right",
      cell: (item) => <span className="tabular-nums">{formatMoney(item.amountCents)}</span>,
    },
    {
      id: "actions",
      header: "",
      align: "right",
      className: "w-12",
      cell: (item) => (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`View invoice ${item.number}`}
          onClick={() => setInvoice(item)}
        >
          <ChevronRight className="size-4" />
        </Button>
      ),
    },
  ]

  const billTo: CompanyDetails = { ...company, name: company.name || session?.user.name || "" }

  const open = (setter: (open: boolean) => void) => {
    setDialogKey((k) => k + 1)
    setter(true)
  }

  return (
    <AppPageLayout>
      <div className="w-full">
        <PageHeader title="Billing" />

        <div className="grid gap-10 pt-2 md:grid-cols-2 xl:grid-cols-[1fr_1fr_minmax(20rem,1fr)]">
          <Summary
            label="Current plan"
            value={price ? `${formatMoney(price)} a month` : "$0"}
            description={planSummary(planName, subscription)}
          >
            <Button nativeButton={false} render={<Link href={ROUTES.subscription} />}>
              View plans
            </Button>
          </Summary>

          <Summary
            label="Available balance"
            value={formatMoney(0)}
            description={
              spendLimit
                ? `Monthly spend limit: ${formatMoney(spendLimit.cents)}.`
                : "Credits can be added once payments are available."
            }
          >
            <Button variant="outline" disabled>
              Add credits
            </Button>
            <Button
              variant="ghost"
              className="text-muted-foreground"
              disabled={!canManage}
              onClick={() => open(setLimitOpen)}
            >
              {spendLimit ? "Edit spend limit" : "Set spend limit"}
            </Button>
            {spendLimit ? (
              <Button
                variant="ghost"
                className="text-muted-foreground"
                disabled={!canManage}
                onClick={() => {
                  setSpendLimit(null)
                }}
              >
                Remove
              </Button>
            ) : null}
          </Summary>

          <PaymentMethods canManage={canManage} renews={price > 0} />
        </div>

        <section className="pt-12" aria-labelledby="billing-invoices">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
            <h2 id="billing-invoices" className="text-lg font-semibold tracking-tight">
              Invoices
            </h2>
            <Button
              variant="ghost"
              className="text-muted-foreground"
              disabled={!canManage}
              onClick={() => open(setCompanyOpen)}
            >
              Edit company details
            </Button>
          </div>
          <ListTable
            columns={columns}
            rows={invoices}
            rowKey={(item) => item.id}
            onRowClick={setInvoice}
            loading={invoicesQuery.loading && !invoicesQuery.data}
            error={invoicesQuery.error}
            errorTitle="Couldn't load your invoices"
            emptyTitle="No invoices yet"
            emptyDescription={price ? "Your first invoice will show here." : `You're on the ${planName} plan, so nothing is due.`}
          />
          {invoices.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              {invoices.some((item) => item.status === "open")
                ? "An invoice is due. Contact support if you need help paying it."
                : price
                  ? "All invoices are paid."
                  : `You're on the ${planName} plan, so nothing is due.`}
            </p>
          ) : null}
        </section>
      </div>

      <InvoiceDialog invoice={invoice} billTo={billTo} onClose={() => setInvoice(null)} />
      <CompanyDialog
        key={`company-${dialogKey}`}
        open={companyOpen}
        onOpenChange={setCompanyOpen}
        initial={billTo}
        onSave={(next) => {
          setCompany(next)
        }}
      />
      <SpendLimitDialog
        key={`limit-${dialogKey}`}
        open={limitOpen}
        onOpenChange={setLimitOpen}
        initialCents={spendLimit?.cents}
        onSave={(cents) => {
          setSpendLimit({ cents })
        }}
      />
    </AppPageLayout>
  )
}

function planSummary(planName: string, subscription?: Subscription): string {
  const end = subscription?.currentPeriodEnd
  if (!end) return `Your workspace is on the ${planName} plan.`
  const date = formatInvoiceDate(end)
  switch (subscription.status) {
    case "trialing":
      return `${planName} trial until ${date}.`
    case "canceled":
    case "expired":
      return `Your ${planName} plan ended on ${date}.`
    case "past_due":
      return `${planName} plan. The latest payment failed.`
    default:
      return `${planName} plan. Renews on ${date}.`
  }
}

function chargeNote(invoice: Invoice): string {
  if (invoice.status === "no_charge") return "Nothing was charged."
  if (invoice.status === "open") return "Not paid yet."
  if (invoice.status === "refunded") return "Paid and refunded."
  return invoice.method ? `Paid with ${invoice.method}.` : "Paid."
}

function Summary({
  label,
  value,
  description,
  children,
}: {
  label: string
  value: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section aria-label={label}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-5 flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <Badge variant="secondary">
      {status === "paid" ? <Check /> : null}
      {STATUS_LABEL[status]}
    </Badge>
  )
}

function InvoiceDialog({
  invoice,
  billTo,
  onClose,
}: {
  invoice: Invoice | null
  billTo: CompanyDetails
  onClose: () => void
}) {
  const details: [string, string][] = invoice
    ? [
        ["Invoice", invoice.number],
        ["Date", formatInvoiceDate(invoice.date)],
        ["Item", invoice.name],
        ["Status", STATUS_LABEL[invoice.status]],
        ["Method", invoice.method ?? "—"],
        ["Bill to", billTo.name || "—"],
        ["Address", billTo.address || "—"],
        ["Tax ID", billTo.taxId || "—"],
        ["Total", `${formatMoney(invoice.amountCents)} ${invoice.currency}`],
      ]
    : []

  const download = () => {
    if (!invoice) return
    if (invoice.pdfUrl) {
      window.open(invoice.pdfUrl, "_blank", "noopener,noreferrer")
      return
    }
    downloadTextFile(
      `${invoice.number}.txt`,
      [
        "SmartOCR — Invoice",
        "",
        ...details.map(([label, value]) => `${`${label}:`.padEnd(11)}${value}`),
        "",
        `${chargeNote(invoice)} This is not a tax invoice.`,
      ].join("\n")
    )
  }

  return (
    <Dialog open={!!invoice} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invoice {invoice?.number}</DialogTitle>
          <DialogDescription>{invoice ? chargeNote(invoice) : null}</DialogDescription>
        </DialogHeader>
        <dl className="divide-y text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 py-2.5">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-right break-words" lang="und">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <DialogFooter>
          <Button variant="outline" onClick={download}>
            <Download className="size-4" />
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CompanyDialog({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: CompanyDetails
  onSave: (next: CompanyDetails) => void
}) {
  const [form, setForm] = React.useState(initial)
  const [error, setError] = React.useState<string>()
  const set = (key: keyof CompanyDetails) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [key]: event.currentTarget.value })
    setError(undefined)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            const next = {
              name: form.name.trim(),
              address: form.address.trim(),
              taxId: form.taxId.trim(),
            }
            if (!next.name) return setError("Company name is required.")
            if (next.name.length > 120 || next.address.length > 300 || next.taxId.length > 40) {
              return setError("One of the fields is too long.")
            }
            onSave(next)
            onOpenChange(false)
          }}
        >
          <DialogHeader>
            <DialogTitle>Company details</DialogTitle>
            <DialogDescription>Shown on your invoices.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="company-name">Company name</FieldLabel>
            <Input id="company-name" value={form.name} onChange={set("name")} autoFocus />
          </Field>
          <Field>
            <FieldLabel htmlFor="company-address">Address</FieldLabel>
            <Input id="company-address" value={form.address} onChange={set("address")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="company-tax">Tax ID (optional)</FieldLabel>
            <Input id="company-tax" value={form.taxId} onChange={set("taxId")} placeholder="e.g. VAT TIN" />
          </Field>
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SpendLimitDialog({
  open,
  onOpenChange,
  initialCents,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialCents?: number
  onSave: (cents: number) => void
}) {
  const [value, setValue] = React.useState(initialCents ? String(initialCents / 100) : "")
  const [error, setError] = React.useState<string>()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            const amount = Number(value)
            if (!value.trim() || !Number.isFinite(amount) || amount < 1 || amount > 100_000) {
              return setError("Enter an amount between $1 and $100,000.")
            }
            onSave(Math.round(amount * 100))
            onOpenChange(false)
          }}
        >
          <DialogHeader>
            <DialogTitle>Monthly spend limit</DialogTitle>
            <DialogDescription>
              Usage stops once this month&apos;s charges reach the limit.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="spend-limit">Limit (USD)</FieldLabel>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
                $
              </span>
              <Input
                id="spend-limit"
                inputMode="decimal"
                value={value}
                onChange={(event) => {
                  setValue(event.currentTarget.value)
                  setError(undefined)
                }}
                className="pl-7"
                placeholder="50"
                autoFocus
                aria-invalid={!!error}
              />
            </div>
            {error ? (
              <FieldError>{error}</FieldError>
            ) : (
              <FieldDescription>Applies to paid usage. The free plan has no charges.</FieldDescription>
            )}
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save limit</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
