"use client"

import * as React from "react"
import { ScanText } from "lucide-react"
import { toast } from "sonner"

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
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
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

const MODEL = { name: "dots.mOCR", provider: "SmartOCR" }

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
    cell: () => (
      <span className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
          <ScanText className="size-5" />
        </span>
        <StackedCell primary={MODEL.name} secondary={MODEL.provider} />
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
    className: "w-24 tabular-nums",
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
    className: "w-24 tabular-nums",
    cell: (row) => row.attempt,
  },
]

export function RequestsPage() {
  const version = useDataVersion()
  const [refreshKey, setRefreshKey] = React.useState(0)
  const query = useMockQuery(async () => {
    const api = getApi()
    const jobs = await api.ocr.listJobs()
    const documents = await Promise.all(
      [...new Set(jobs.map((job) => job.documentId))].map(async (id) => {
        const item = await api.documents.get(id).catch(() => null)
        return item?.kind === "file" ? item : null
      })
    )
    const byId = new Map(
      documents.filter((doc): doc is Document => doc !== null).map((doc) => [doc.id, doc])
    )
    return jobs
      .map((job) => ({ ...job, document: byId.get(job.documentId) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [version, refreshKey])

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
        MODEL.name,
        job.document?.name ?? "",
        job.document?.pageCount ?? "",
        job.durationMs ? (job.durationMs / 1000).toFixed(2) : "",
        job.attempt,
      ]),
    ])
    downloadTextFile("requests.csv", csv, "text/csv")
    toast.success(`Exported ${rows.length} request(s).`)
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
                onClick={() => setRefreshKey((key) => key + 1)}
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
          onRetry={() => setRefreshKey((key) => key + 1)}
          emptyTitle="No requests in range"
          emptyDescription="Run an OCR job from the OCR page or widen the date range."
        />
      </div>
    </AppPageLayout>
  )
}
