"use client"

import Link from "next/link"
import { Check, Plus } from "lucide-react"

import { AppPageLayout } from "@/components/shared/app-page-layout"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useStoredState } from "@/hooks/use-stored-state"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import { COMPANY_KEY, DEFAULT_COMPANY, formatMoney, type CompanyDetails } from "@/lib/billing"
import { ROUTES, UPLOAD_LIMITS } from "@/lib/config/env"
import { PLANS_KEY, SEED_PLANS, pageQuotaLabel, planFeatures, type PlanDraft } from "@/lib/plans"
import { useSession } from "@/lib/session"

/**
 * /subscription — plan cards and a limits comparison, read from the catalog
 * edited in Admin › Plans. There is no payment provider, so only the active
 * plan is in use and every other plan is "Coming soon".
 */

const LIMITS: { label: string; value: (plan: PlanDraft) => string }[] = [
  { label: "Pages per month", value: pageQuotaLabel },
  { label: "Largest file", value: (plan) => `${plan.maxFileMb} MB` },
  { label: "Pages per PDF", value: () => String(UPLOAD_LIMITS.maxPdfPages) },
  { label: "Files per upload", value: () => String(UPLOAD_LIMITS.maxFilesPerBatch) },
]

export function SubscriptionPage() {
  const { session } = useSession()
  const [plans] = useStoredState<PlanDraft[]>(PLANS_KEY, SEED_PLANS)
  const [company] = useWorkspaceState<CompanyDetails>(COMPANY_KEY, DEFAULT_COMPANY)
  const invoicedTo = company.name || session?.user.name

  return (
    <AppPageLayout>
      <div className="w-full">
        <PageHeader title="Subscription" description="Compare plans and what each one includes." />

        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </ul>

        <p className="mt-4 text-sm text-muted-foreground">
          Paid plans aren&apos;t available yet. You won&apos;t be charged.
        </p>
        {invoicedTo ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Invoiced to{" "}
            <Link
              href={ROUTES.billing}
              className="underline underline-offset-4 hover:text-foreground"
              lang="und"
            >
              {invoicedTo}
            </Link>
          </p>
        ) : null}

        <section className="pt-12 pb-2" aria-labelledby="plan-limits">
          <h2 id="plan-limits" className="text-lg font-semibold tracking-tight">
            Limits
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">What you can process on each plan.</p>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4">Limit</TableHead>
                  {plans.map((plan) => (
                    <TableHead key={plan.id} className="px-4 text-right">
                      {plan.name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {LIMITS.map(({ label, value }) => (
                  <TableRow key={label} className="hover:bg-transparent">
                    <TableCell className="px-4 py-3">{label}</TableCell>
                    {plans.map((plan) => (
                      <TableCell key={plan.id} className="px-4 py-3 text-right">
                        {value(plan)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      </div>
    </AppPageLayout>
  )
}

function PlanCard({ plan }: { plan: PlanDraft }) {
  const current = plan.status === "active"
  const Icon = current ? Check : Plus

  return (
    <li className="flex flex-col rounded-lg border bg-muted/40 p-5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm text-muted-foreground" title={plan.name}>
          {plan.name}
        </h2>
        {current ? <Badge variant="secondary">Current plan</Badge> : null}
      </div>

      <p className="mt-3 flex min-h-9 flex-wrap items-baseline gap-x-2">
        {plan.priceMonthly === null ? (
          <span className="text-xl font-semibold tracking-tight">Price not set yet</span>
        ) : (
          <>
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {formatMoney(plan.priceMonthly * 100).replace(/\.00$/, "")}
            </span>
            <span className="text-sm text-muted-foreground">a month</span>
          </>
        )}
      </p>
      {plan.description ? <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p> : null}

      <ul className="mt-5 mb-6 space-y-3 text-sm">
        {planFeatures(plan).map((feature) => (
          <li key={feature} className="flex gap-2.5">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 break-words">{feature}</span>
          </li>
        ))}
      </ul>

      {current ? (
        <Button
          variant="outline"
          className="mt-auto w-full"
          nativeButton={false}
          render={<Link href={ROUTES.apiUsage} />}
        >
          View usage
        </Button>
      ) : (
        <Button variant="outline" className="mt-auto w-full" disabled>
          Coming soon
        </Button>
      )}
    </li>
  )
}
