"use client"

import { ModelLogo } from "@/components/shared/model-logo"
import * as React from "react"
import { jobModel } from "@/lib/ocr-options"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { FileTypeIcon } from "@/components/shared/file-type-icon"
import { PageHeader } from "@/components/shared/page-header"
import { useDataVersion, useMockQuery, refreshQueries } from "@/lib/api/api-client"
import { listJobRows } from "@/lib/api/job-rows"
import { downloadTextFile, toCsv } from "@/lib/formatters"
import type { Document, OcrJob } from "@/lib/types"

import {
  ExportButton,
  formatLogTime,
  inRange,
  LogTable,
  RangeMenu,
  RefreshButton,
  StackedCell,
  StatusDot,
  ViewMenu,
  type LogColumn,
  type LogRange,
  type LogTone,
} from "./log-table"

/**
 * Logs › Requests: every OCR job request in the workspace — time, status,
 * model, document, pages and duration. Demo data from the mock API;
 * Export downloads a local CSV only.
 */

type RequestRow = OcrJob & { document?: Document }

const STATUS: Record<OcrJob["status"], { tone: LogTone; label: string }> = {
  completed: { tone: "success", label: "Completed" },
  failed: { tone: "danger", label: "Failed" },
  needs_review: { tone: "warning", label: "Needs review" },
  processing: { tone: "info", label: "Processing" },
  queued: { tone: "neutral", label: "Queued" },
  not_processed: { tone: "neutral", label: "Not processed" },
}


const COLUMNS: LogColumn<RequestRow>[] = [
  {
    id: "time",
    header: "Time",
    required: true,
    className: "w-44 whitespace-nowrap tabular-nums",
    cell: (row) => formatLogTime(row.createdAt),
  },
  {
    id: "status",
    header: "Status",
    className: "w-36",
    cell: (row) => {
      const status = STATUS[row.status] ?? { tone: "neutral", label: row.status }
      return (
        <StatusDot tone={status.tone} colorText>
          {status.label}
        </StatusDot>
      )
    },
  },
  {
    id: "model",
    header: "Model",
    className: "hidden lg:table-cell",
    cell: (row) => (
      <span className="flex items-center gap-3">
        <ModelLogo model={jobModel(row)} />
        <StackedCell primary={jobModel(row).name} secondary={jobModel(row).provider} />
      </span>
    ),
  },
  {
    id: "document",
    header: "Document",
    cell: (row) => (
      <span className="flex max-w-80 min-w-0 items-center gap-2.5">
        <FileTypeIcon
          mimeType={row.document?.mimeType}
          name={row.document?.name}
          className="shrink-0 text-muted-foreground"
        />
        <span className="truncate" lang="und">
          {row.document?.name ?? "Removed document"}
        </span>
      </span>
    ),
  },
  {
    id: "pages",
    header: "Pages",
    align: "right",
    className: "hidden w-24 tabular-nums sm:table-cell",
    cell: (row) => row.document?.pageCount ?? "—",
  },
  {
    id: "duration",
    header: "Duration",
    align: "right",
    className: "w-28 whitespace-nowrap tabular-nums",
    cell: (row) => (row.durationMs ? `${(row.durationMs / 1000).toFixed(2)} s` : "—"),
  },
  {
    id: "attempt",
    header: "Attempt",
    align: "right",
    className: "hidden w-24 tabular-nums md:table-cell",
    cell: (row) => row.attempt,
  },
]

export function RequestsPage() {
  const version = useDataVersion()
  const query = useMockQuery(listJobRows, [version])

  const [status, setStatus] = React.useState("all")
  const [range, setRange] = React.useState<LogRange>("all")
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set())

  const rows = React.useMemo(
    () =>
      (query.data ?? []).filter(
        (job) =>
          (status === "all" || job.status === status) && inRange(job.createdAt, range)
      ),
    [query.data, status, range]
  )

  const exportCsv = () => {
    const csv = toCsv([
      ["time", "status", "model", "document", "pages", "duration_s", "attempt"],
      ...rows.map((job) => [
        job.createdAt,
        job.status,
        jobModel(job).name,
        job.document?.name ?? "",
        job.document?.pageCount ?? "",
        job.durationMs ? (job.durationMs / 1000).toFixed(2) : "",
        job.attempt,
      ]),
    ])
    downloadTextFile("requests.csv", csv, "text/csv")
  }

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          title="Requests"
          description="Workspace OCR requests — status, model, document and processing time."
          actions={
            <>
              <Select value={status} onValueChange={(value) => setStatus(value ?? "all")}>
                <SelectTrigger className="w-40" aria-label="Filter by status">
                  <SelectValue>
                    {(value: string) =>
                      value === "all"
                        ? "All statuses"
                        : STATUS[value as OcrJob["status"]]?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {Object.entries(STATUS).map(([value, option]) => (
                    <SelectItem key={value} value={value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ViewMenu columns={COLUMNS} hidden={hidden} onHiddenChange={setHidden} />
              <RangeMenu value={range} onChange={setRange} />
              <ExportButton onClick={exportCsv} />
              <RefreshButton
                label="Refresh requests"
                spinning={query.loading}
                onClick={refreshQueries}
              />
            </>
          }
        />
        <LogTable
          columns={COLUMNS}
          rows={rows}
          rowKey={(row) => row.id}
          hidden={hidden}
          loading={query.loading}
          error={query.error}
          onRetry={refreshQueries}
          emptyTitle="No requests in range"
          emptyDescription="Run an OCR job from the OCR page or widen the date range."
        />
      </div>
    </AppPageLayout>
  )
}
