"use client"

import * as React from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Building2, CreditCard, Download, Plus } from "lucide-react"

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
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { useStoredState } from "@/hooks/use-stored-state"
import {
  BILLING_PLAN,
  COMPANY_KEY,
  DEFAULT_COMPANY,
  SPEND_LIMIT_KEY,
  formatMoney,
  type CompanyDetails,
  type SpendLimit,
} from "@/lib/billing"
import { ROUTES } from "@/lib/config/env"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

/**
 * Billing › Payment: plan, balance, top-up, spend limit, legal documents,
 * payment methods and the company details invoices are made out to.
 * Demo only — no payment provider is connected, so nothing can be charged
 * and no card details are collected. Company details and the spend limit
 * are saved in this browser.
 */

export function PaymentPage() {
  const { session } = useSession()
  const canManage = session?.user.role === "owner"
  const [company, setCompany] = useStoredState<CompanyDetails>(COMPANY_KEY, DEFAULT_COMPANY)
  const [spendLimit, setSpendLimit] = useStoredState<SpendLimit>(SPEND_LIMIT_KEY, null)
  const [companyOpen, setCompanyOpen] = React.useState(false)
  const [limitOpen, setLimitOpen] = React.useState(false)
  const [dialogKey, setDialogKey] = React.useState(0)

  const companyName = company.name || session?.user.name || "—"

  const open = (setter: (open: boolean) => void) => {
    setDialogKey((k) => k + 1)
    setter(true)
  }

  return (
    <AppPageLayout>
      <div className="flex w-full flex-col gap-12 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-16">
        {/* ── Left column ───────────────────────────────────────────── */}
        <div className="min-w-0">
          <header className="border-b pb-6">
            <h1 className="text-lg font-semibold tracking-tight">Payment</h1>
            <p className="mt-1 text-sm text-muted-foreground">Your balance and how you pay.</p>
          </header>

          <section className="pt-8" aria-labelledby="billing-general">
            <h2 id="billing-general" className="mb-4 font-semibold">
              General
            </h2>
            <div className="divide-y rounded-xl border bg-muted/40 px-6">
              <Row
                title="Subscription"
                description={
                  <>
                    {BILLING_PLAN.name} · {BILLING_PLAN.price} · {BILLING_PLAN.note}
                  </>
                }
                action={
                  <Button variant="outline" nativeButton={false} render={<Link href={ROUTES.apiUsage} />}>
                    View plan &amp; usage
                  </Button>
                }
              />
              <Row
                title="Balance"
                description="Credit used once a paid plan's allowance runs out."
                action={<span className="text-2xl font-semibold tabular-nums">{formatMoney(0)}</span>}
              />
              <Row
                title="Top up balance"
                description="Available once a payment provider is connected."
                action={
                  <Button variant="outline" disabled>
                    Add payment method
                  </Button>
                }
              />
              <Row
                title="Spend limit"
                description={
                  spendLimit
                    ? `Monthly spend capped at ${formatMoney(spendLimit.cents)}.`
                    : "No monthly spend cap yet."
                }
                action={
                  spendLimit ? (
                    <div className="flex gap-2">
                      <Button variant="outline" disabled={!canManage} onClick={() => open(setLimitOpen)}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!canManage}
                        onClick={() => {
                          setSpendLimit(null)
                          toast.success("Spend limit removed")
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" disabled={!canManage} onClick={() => open(setLimitOpen)}>
                      <Plus className="size-4" />
                      Add spend limit
                    </Button>
                  )
                }
              />
            </div>
          </section>

          <section className="pt-10" aria-labelledby="billing-legal">
            <h2 id="billing-legal" className="mb-4 font-semibold">
              Legal
            </h2>
            <div className="divide-y rounded-xl border bg-muted/40 px-6">
              <LegalRow title="Terms of use" description="Terms that apply to your use of SmartOCR." />
              <LegalRow title="Privacy policy" description="How SmartOCR handles documents and personal data." />
            </div>
          </section>

          <p className="mt-6 text-xs text-muted-foreground">
            Demo only — no payment provider is connected and nothing is charged. Pricing hasn&apos;t
            been decided yet.
          </p>
        </div>

        {/* ── Right rail ────────────────────────────────────────────── */}
        <aside className="min-w-0">
          <header className="border-b pb-6">
            <h2 className="text-lg font-semibold tracking-tight">Payment methods</h2>
            <p className="mt-1 text-sm text-muted-foreground">Top-ups and paid plans charge the default.</p>
          </header>

          <div className="mt-8 flex flex-col items-center rounded-xl border bg-muted/40 px-8 py-12 text-center">
            <CreditCard className="size-5 text-muted-foreground" />
            <p className="mt-3 font-medium">No payment method yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Cards can be added once a payment provider is connected.
            </p>
            <Button variant="outline" className="mt-5" disabled>
              Add method
            </Button>
          </div>

          <section className="mt-10 border-t pt-8" aria-labelledby="company-details">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="company-details" className="text-lg font-semibold tracking-tight">
                  Company details
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">Who your invoices are made out to.</p>
              </div>
              <Button variant="outline" disabled={!canManage} onClick={() => open(setCompanyOpen)}>
                Edit
              </Button>
            </div>
            <div className="mt-6 flex gap-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground">
                <Building2 className="size-4" />
              </span>
              <dl className="grid flex-1 grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
                <dt className="text-muted-foreground">Company name</dt>
                <dd className="truncate" lang="und">{companyName}</dd>
                <dt className="text-muted-foreground">Address</dt>
                <dd className="break-words" lang="und">{company.address || "None"}</dd>
                <dt className="text-muted-foreground">Tax ID</dt>
                <dd className={cn(!company.taxId && "text-muted-foreground")}>{company.taxId || "None"}</dd>
              </dl>
            </div>
          </section>
        </aside>
      </div>

      <CompanyDialog
        key={`company-${dialogKey}`}
        open={companyOpen}
        onOpenChange={setCompanyOpen}
        initial={{ ...company, name: company.name || session?.user.name || "" }}
        onSave={(next) => {
          setCompany(next)
          toast.success("Company details saved")
        }}
      />
      <SpendLimitDialog
        key={`limit-${dialogKey}`}
        open={limitOpen}
        onOpenChange={setLimitOpen}
        initialCents={spendLimit?.cents}
        onSave={(cents) => {
          setSpendLimit({ cents })
          toast.success(`Spend limit set to ${formatMoney(cents)} a month`)
        }}
      />
    </AppPageLayout>
  )
}

function Row({
  title,
  description,
  action,
}: {
  title: string
  description: React.ReactNode
  action: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-6">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  )
}

function LegalRow({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-6">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
        Not published yet
        <Download className="size-4 opacity-40" aria-hidden="true" />
      </span>
    </div>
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
            <DialogDescription>Shown on your invoices. Saved in this browser (demo).</DialogDescription>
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
              <FieldDescription>Demo only — saved in this browser, not enforced.</FieldDescription>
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
