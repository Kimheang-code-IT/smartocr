"use client"

import * as React from "react"
import { CreditCard, Ellipsis, Landmark, Plus, QrCode, Star, Trash2, Wallet, type LucideIcon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessageOf, getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import type { PaymentMethod, PaymentMethodType } from "@/lib/billing"
import { RUNTIME } from "@/lib/config/runtime"
import { showProblem } from "@/lib/problem"

export const PAYMENT_TYPES: Record<PaymentMethodType, { label: string; hint: string; icon: LucideIcon }> = {
  card: { label: "Card", hint: "Visa, Mastercard, American Express, JCB or UnionPay", icon: CreditCard },
  khqr: { label: "KHQR", hint: "Scan with ABA, ACLEDA, Wing or another Bakong app", icon: QrCode },
  bank_transfer: { label: "Bank transfer", hint: "Pay each invoice from your bank account", icon: Landmark },
  paypal: { label: "PayPal", hint: "Pay with your PayPal account", icon: Wallet },
}

/** Goes to the provider's page, when there is one to go to. */
export function openProviderPage(url: string | null): void {
  if (!url) return
  if (!url.startsWith("https://")) throw new Error("Couldn't open the payment page. Try again.")
  window.location.assign(url)
}

/**
 * How the workspace pays. Card and account details are never typed here: the
 * payment provider's own page asks for them, and only a label comes back.
 */
export function PaymentMethods({ canManage, renews }: { canManage: boolean; renews: boolean }) {
  const version = useDataVersion()
  const query = useMockQuery(
    () => (canManage ? getApi().billing.listPaymentMethods() : Promise.resolve([])),
    [canManage, version]
  )
  const methods = query.data ?? []
  const [adding, setAdding] = React.useState(false)
  const [removing, setRemoving] = React.useState<PaymentMethod | null>(null)
  const [busy, setBusy] = React.useState(false)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      return true
    } catch (error) {
      showProblem(errorMessageOf(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (type: PaymentMethodType) => {
    const done = await run(async () => {
      const { redirectUrl } = await getApi().billing.addPaymentMethod(type)
      openProviderPage(redirectUrl)
    })
    if (done) setAdding(false)
  }

  let content: React.ReactNode
  if (!canManage) {
    content = <Notice title="Payment methods" text="Only workspace owners can see and change these." />
  } else if (query.loading && !query.data) {
    content = <Skeleton className="h-44 w-full rounded-xl" />
  } else if (query.error) {
    content = <Notice title="Couldn't load your payment methods" text={query.error} />
  } else if (methods.length === 0) {
    content = (
      <Notice title="No payment method yet" text="Add one to top up your balance or pay for a plan.">
        <Button variant="outline" className="mt-5" onClick={() => setAdding(true)}>
          Add method
        </Button>
      </Notice>
    )
  } else {
    content = (
      <div className="rounded-xl border bg-muted/40">
        <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-4">
          <p className="text-sm text-muted-foreground">Payment methods</p>
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            Add method
          </Button>
        </div>
        <ul className="max-h-60 divide-y overflow-y-auto rounded-b-xl border-t bg-background">
          {methods.map((method) => {
            const Icon = PAYMENT_TYPES[method.type].icon
            return (
              <li key={method.id} className="flex items-center gap-3 py-2.5 pr-2 pl-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" title={method.label}>
                    {method.label}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {method.expires ? `Expires ${method.expires}` : PAYMENT_TYPES[method.type].hint}
                  </span>
                </span>
                {method.isDefault ? <Badge variant="secondary">Default</Badge> : null}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Actions for ${method.label}`} />}
                  >
                    <Ellipsis className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem
                      disabled={method.isDefault}
                      onClick={() => void run(() => getApi().billing.setDefaultPaymentMethod(method.id))}
                    >
                      <Star className="size-3.5" />
                      Make default
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => setRemoving(method)}>
                      <Trash2 className="size-3.5" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  return (
    <section aria-label="Payment methods" className="min-w-0">
      {content}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a payment method</DialogTitle>
            <DialogDescription>
              {RUNTIME.mode === "mock"
                ? "Preview: this adds a sample. No real details are needed and nothing is charged."
                : "You'll enter the details on our payment provider's secure page."}
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2">
            {(Object.keys(PAYMENT_TYPES) as PaymentMethodType[]).map((type) => {
              const { label, hint, icon: Icon } = PAYMENT_TYPES[type]
              // A workspace can keep several cards, but one of each other kind.
              const added = type !== "card" && methods.some((method) => method.type === type)
              return (
                <li key={type}>
                  <button
                    type="button"
                    disabled={busy || added}
                    onClick={() => void add(type)}
                    className="flex w-full items-center gap-3 rounded-lg border p-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60"
                  >
                    <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{label}</span>
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                    {added ? <span className="text-xs text-muted-foreground">Added</span> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removing?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              {renews && methods.length === 1
                ? "This is your only payment method. Your plan can't renew until you add another."
                : "It won't be used for payments anymore. You can add it again later."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (removing && (await run(() => getApi().billing.removePaymentMethod(removing.id)))) setRemoving(null)
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function Notice({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border bg-muted/40 px-6 py-6 text-center">
      <CreditCard className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="mt-2 text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-60 text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  )
}
