"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  SummaryCard,
  ChartCard,
  ChartEmptyState,
  CategoryBarChart,
  DailyJobsChart,
} from "@/components/shared/summary-card"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { ErrorState, LoadingState } from "@/components/shared/states"
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client"
import { ROUTES } from "@/lib/config/env"
import { CATEGORY_LABEL } from "@/lib/formatters"

const PERIOD_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "14", label: "Last 14 days" },
  { value: "30", label: "Last 30 days" },
]

function isoDay(offsetDays: number): string {
  return new Date(Date.now() - offsetDays * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

export function DashboardPage() {
  const router = useRouter()
  const version = useDataVersion()
  const [refreshKey, setRefreshKey] = React.useState(0)
  const [periodDays, setPeriodDays] = React.useState("14")
  const metrics = useMockQuery(
    () => getApi().reports.getDashboard(),
    [version, refreshKey]
  )
  const jobsReport = useMockQuery(
    () =>
      getApi().reports.getReport({
        from: isoDay(Number(periodDays)),
        to: isoDay(0),
      }),
    [periodDays, version, refreshKey]
  )

  const m = metrics.data
  const report = jobsReport.data
  const hasCategoryData = m ? m.categoryCounts.some((c) => c.count > 0) : false
  const hasJobData = report ? report.byDay.some((d) => d.submitted > 0) : false
  const refresh = () => setRefreshKey((k) => k + 1)

  return (
    <AppPageLayout scroll="page">
      <div className="flex flex-col gap-4 pb-2">
        {metrics.loading ? (
          <LoadingState label="Loading metrics…" />
        ) : metrics.error ? (
          <ErrorState message={metrics.error} />
        ) : m ? (
          <>
            {/* Summary cards — row 1 */}
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <SummaryCard
                title="Documents"
                value={m.totalFiles}
                hint={`${m.totalFolders} folders`}
                onViewAll={() => router.push(ROUTES.documents)}
                onRefresh={refresh}
              />
              <SummaryCard
                title="Completed Jobs"
                value={m.completedJobs}
                onViewAll={() => router.push(ROUTES.extraction)}
                onRefresh={refresh}
              />
              <SummaryCard
                title="Needs Review"
                value={m.needsReview}
                onViewAll={() => router.push(ROUTES.extraction)}
                onRefresh={refresh}
              />
              <SummaryCard
                title="Failed Jobs"
                value={m.failedJobs}
                onViewAll={() => router.push(ROUTES.extraction)}
                onRefresh={refresh}
              />
            </div>

            {/* Chart cards */}
            <div className="grid gap-3 lg:grid-cols-2">
              <ChartCard
                title="Documents by Category"
                period={periodDays}
                onPeriodChange={setPeriodDays}
                periodOptions={PERIOD_OPTIONS}
                onViewAll={() => router.push(ROUTES.documents)}
                onRefresh={refresh}
              >
                {hasCategoryData && m ? (
                  <CategoryBarChart
                    items={m.categoryCounts.map((entry) => ({
                      label: (
                        CATEGORY_LABEL[entry.category] ?? entry.category
                      ).toUpperCase(),
                      value: entry.count,
                    }))}
                  />
                ) : (
                  <ChartEmptyState />
                )}
              </ChartCard>

              <ChartCard
                title="OCR Jobs Over Time"
                period={periodDays}
                onPeriodChange={setPeriodDays}
                periodOptions={PERIOD_OPTIONS}
                onViewAll={() => router.push(ROUTES.extraction)}
                onRefresh={refresh}
              >
                {jobsReport.loading ? (
                  <LoadingState label="Building chart…" />
                ) : hasJobData && report ? (
                  <DailyJobsChart days={report.byDay} />
                ) : (
                  <ChartEmptyState />
                )}
              </ChartCard>
            </div>
          </>
        ) : null}
      </div>
    </AppPageLayout>
  )
}
