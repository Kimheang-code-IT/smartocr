"use client"

import * as React from "react"
import Link from "next/link"
import { Check } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PAYMENT_TYPES, openProviderPage } from "@/features/billing/payment-methods"
import { errorMessageOf, getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import {
  formatInvoiceDate,
  formatMoney,
  periodEnd,
  type BillingInterval,
  type PaymentMethodType,
} from "@/lib/billing"
import { ROUTES } from "@/lib/config/env"
import { RUNTIME } from "@/lib/config/runtime"
import { planFeatures, type PlanDraft } from "@/lib/plans"
import { showProblem } from "@/lib/problem"

const short = (cents: number) => formatMoney(cents).replace(/\.00$/, "")

/** Reviews the price and how to pay, then hands over to the payment provider. */
export function SubscribeDialog({
  plan,
  invoicedTo,
  onClose,
}: {
  plan: PlanDraft & { priceMonthly: number }
  invoicedTo?: string
  onClose: () => void
}) {
  const version = useDataVersion()
  const methods = useMockQuery(() => getApi().billing.listPaymentMethods(), [version]).data ?? []
  const [interval, setInterval] = React.useState<BillingInterval>("monthly")
  const [chosen, setChosen] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [today] = React.useState(() => new Date())

  // Saved methods use their id; "new:card" adds one while paying.
  const options = [
    ...methods.map((method) => ({ value: method.id, label: method.label, type: method.type })),
    ...(Object.keys(PAYMENT_TYPES) as PaymentMethodType[])
      .filter((type) => type === "card" || !methods.some((method) => method.type === type))
      .map((type) => ({
        value: `new:${type}`,
        label: type === "card" && methods.some((method) => method.type === "card") ? "New card" : PAYMENT_TYPES[type].label,
        type,
      })),
  ]
  const method = options.find((option) => option.value === chosen) ?? options[0]

  const monthlyCents = plan.priceMonthly * 100
  const yearly = interval === "annual"
  const dueCents = yearly ? monthlyCents * 12 : monthlyCents

  const submit = async () => {
    setBusy(true)
    try {
      const { redirectUrl } = await getApi().billing.subscribe({
        planId: plan.id,
        interval,
        paymentMethod: method.value.startsWith("new:") ? { type: method.type } : { id: method.value },
      })
      openProviderPage(redirectUrl)
      onClose()
    } catch (error) {
      showProblem(errorMessageOf(error))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="gap-5 sm:max-w-xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Subscribe to {plan.name}</DialogTitle>
          <DialogDescription className="sr-only">Check the price and choose how to pay.</DialogDescription>
        </DialogHeader>

        <div className="divide-y rounded-xl border bg-muted/40">
          <div className="p-5">
            <p className="text-sm text-muted-foreground">{plan.name}</p>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{short(monthlyCents)}</span>
              <span className="text-sm text-muted-foreground">a month + applicable tax</span>
            </p>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {planFeatures(plan).map((feature) => (
                <li key={feature} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4 text-sm">
            <span className="text-muted-foreground">Billing cycle</span>
            <span className="flex items-center gap-3">
              <span className="font-medium" aria-live="polite">
                {yearly ? "Yearly" : "Monthly"}
              </span>
              <button
                type="button"
                className="rounded text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setInterval(yearly ? "monthly" : "annual")}
              >
                Change cycle
              </button>
            </span>
          </div>

          <div className="px-5 text-sm">
            <div className="flex items-center justify-between gap-4 border-b py-3">
              <span id="subscribe-method" className="text-muted-foreground">
                Payment method
              </span>
              <Select value={method.value} onValueChange={(value) => setChosen(value)}>
                <SelectTrigger aria-labelledby="subscribe-method" className="max-w-56 border-0 bg-transparent pr-0 shadow-none dark:bg-transparent">
                  <SelectValue>{() => <MethodLabel type={method.type} label={method.label} />}</SelectValue>
                </SelectTrigger>
                <SelectContent align="end">
                  {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      <MethodLabel type={option.type} label={option.label} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4 py-4">
              <span className="font-medium">Due today before tax</span>
              <span className="text-lg font-semibold tabular-nums">{formatMoney(dueCents)}</span>
            </div>
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          Renews at{" "}
          <strong className="font-medium text-foreground">
            {short(dueCents)} {yearly ? "a year" : "a month"}
          </strong>{" "}
          plus applicable tax on{" "}
          <strong className="font-medium text-foreground">
            {formatInvoiceDate(periodEnd(today, interval).toISOString())}
          </strong>
          . To cancel, contact support.
          {RUNTIME.mode === "mock" ? " This is a preview: nothing is charged." : null}
        </p>

        <DialogFooter className="items-center sm:justify-between">
          <p className="min-w-0 truncate text-sm text-muted-foreground">
            {invoicedTo ? (
              <>
                Invoiced to{" "}
                <Link href={ROUTES.billing} className="underline underline-offset-4 hover:text-foreground" lang="und">
                  {invoicedTo}
                </Link>
              </>
            ) : null}
          </p>
          <div className="flex shrink-0 gap-2 max-sm:w-full max-sm:*:flex-1">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Close
            </Button>
            <Button disabled={busy} onClick={() => void submit()}>
              {busy ? "Please wait…" : "Continue to payment"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MethodLabel({ type, label }: { type: PaymentMethodType; label: string }) {
  const Icon = PAYMENT_TYPES[type].icon
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  )
}
