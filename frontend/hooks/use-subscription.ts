"use client"

import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import type { Subscription } from "@/lib/billing"
import { FREE_PAGES_PER_MONTH, FREE_PLAN } from "@/lib/plans"

/** The open workspace's plan. Shows the free plan's limits until it is loaded. */
export function useSubscription(): { subscription?: Subscription; planName: string; pagesPerMonth: number } {
  const version = useDataVersion()
  const subscription = useMockQuery(() => getApi().billing.getSubscription(), [version]).data
  return {
    subscription,
    planName: subscription?.planName ?? FREE_PLAN.name,
    pagesPerMonth: subscription?.pagesPerMonth ?? FREE_PAGES_PER_MONTH,
  }
}
