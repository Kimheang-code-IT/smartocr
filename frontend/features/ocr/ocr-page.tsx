"use client"

import { showProblem } from "@/lib/problem"
import { useCopy } from "@/hooks/use-copy"
import { ModelLogo } from "@/components/shared/model-logo"
import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Check,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  Upload,
} from "lucide-react"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { errorMessageOf, getApi } from "@/lib/api/api-client"
import { formatBytes } from "@/lib/formatters"
import type { OcrJob, OcrResult } from "@/lib/types"
import { ROUTES, UPLOAD_LIMITS } from "@/lib/config/env"
import { RUNTIME } from "@/lib/config/runtime"
import { CATALOG, DEFAULT_ENABLED, ENABLED_KEY, type ModelRow } from "@/lib/models-catalog"
import { availableOcrModels, primaryModel, supportsLayout } from "@/lib/ocr-options"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import { usePreferences } from "@/lib/preferences"
import { applyNamingTemplate, type ExportFormat } from "@/lib/preferences-schema"

/**
 * OCR page (approved reference design): upload + queue + configuration on
 * one screen, and a split-panel result workspace below. Everything goes
 * through the API service: upload, OCR job, result, corrections.
 */

// ── Types ────────────────────────────────────────────────────────────────────

type OcrMode = "full" | "plain"
type FileState = "ready" | "processing" | "completed" | "failed"

type ResultVersion = OcrResult & { version: number; createdAt: string }

type OcrFile = {
  id: string
  name: string
  size: number
  /** Unknown until the file has been read. */
  pages: number | null
  ext: string
  state: FileState
  error?: string
  objectUrl?: string
  isImage: boolean
  /** The chosen file; absent when opened from Documents. */
  file?: File
  /** Set once uploaded, so another run doesn't upload it again. */
  documentId?: string
  /** Refused before upload: it can't be retried. */
  rejected?: boolean
  mode: OcrMode
  results: ResultVersion[]
  corrected?: string
}

function hashString(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  }
  return hash
}

const POLL_MS = RUNTIME.mode === "mock" ? 400 : 1500
const MAX_WAIT_MS = 10 * 60 * 1000

/** Follows a job until it ends. null = the caller is gone. */
async function waitForJob(job: OcrJob, wanted: () => boolean): Promise<OcrJob | null> {
  const giveUpAt = Date.now() + MAX_WAIT_MS
  let current = job
  while (current.status === "queued" || current.status === "processing") {
    if (Date.now() > giveUpAt) throw new Error("This is taking longer than usual. Follow it under Logs.")
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    if (!wanted()) return null
    current = await getApi().ocr.getJob(job.id)
  }
  return current
}

// ── Page component ───────────────────────────────────────────────────────────

export function OcrPage() {
  const [files, setFiles] = React.useState<OcrFile[]>([])
  const { prefs } = usePreferences()
  // Starting options come from Settings › Document Preferences.
  const [chosenMode, setMode] = React.useState<OcrMode>(() =>
    prefs.documents.preserveLayout && prefs.documents.outputFormat !== "text" ? "full" : "plain"
  )
  const [modelId, setModelId] = React.useState(prefs.documents.modelId)
  const [storedModels] = useWorkspaceState<Record<string, boolean>>(ENABLED_KEY, DEFAULT_ENABLED)
  const models = availableOcrModels({ ...DEFAULT_ENABLED, ...storedModels })
  const model = models.find((entry) => entry.id === modelId) ?? primaryModel()
  const mode: OcrMode = supportsLayout(model) ? chosenMode : "plain"
  const [running, setRunning] = React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  // Result split view replaces the upload screen while open.
  const [resultOpen, setResultOpen] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const alive = React.useRef(true)
  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const patch = React.useCallback((id: string, update: Partial<OcrFile>) => {
    setFiles((prev) =>
      prev.map((file) => (file.id === id ? { ...file, ...update } : file))
    )
  }, [])

  // ── "Open in OCR Workspace" (?documentId=) ────────────────────────────────
  const documentId = useSearchParams().get("documentId")
  React.useEffect(() => {
    if (!documentId) return
    let wanted = true
    const load = async () => {
      const api = getApi()
      const [doc, jobs] = await Promise.all([
        api.documents.get(documentId),
        api.ocr.listJobsForDocument(documentId),
      ])
      if (doc.kind !== "file") return
      const done = jobs.find((job) => job.status === "completed" || job.status === "needs_review")
      const result = done ? await api.ocr.getResult(done.id) : null
      if (!wanted) return
      const ext = (doc.name.split(".").pop() ?? "").toLowerCase()
      const supported = UPLOAD_LIMITS.acceptedExtensions.includes(ext as never)
      const text = doc.correctedFields?.text
      const entry: OcrFile = {
        id: `document-${doc.id}`,
        documentId: doc.id,
        name: doc.name,
        size: doc.sizeBytes,
        pages: result?.pageCount ?? doc.pageCount ?? null,
        ext,
        state: result ? "completed" : supported ? "ready" : "failed",
        rejected: !result && !supported,
        error: result || supported ? undefined : `.${ext} not supported`,
        objectUrl: doc.localObjectUrl ?? doc.previewFixtureUrl,
        isImage: doc.mimeType.startsWith("image/"),
        mode: done?.options?.preserveLayout === false ? "plain" : "full",
        results: result && done ? [{ ...result, version: 1, createdAt: done.finishedAt ?? done.updatedAt }] : [],
        corrected: typeof text === "string" ? text : result?.text,
      }
      setFiles((prev) => (prev.some((file) => file.documentId === doc.id) ? prev : [...prev, entry]))
      if (result) {
        setSelectedId(entry.id)
        setResultOpen(true)
      }
    }
    load().catch((error) => wanted && showProblem(errorMessageOf(error)))
    return () => {
      wanted = false
    }
  }, [documentId])

  // ── Adding files ─────────────────────────────────────────────────────────
  const addFiles = React.useCallback(
    (incoming: FileList | File[]) => {
      setFiles((prev) => {
        const next = [...prev]
        let rejected = 0
        const names = new Set(next.map((file) => file.name))
        for (const file of Array.from(incoming)) {
          if (next.length >= UPLOAD_LIMITS.maxFilesPerBatch) {
            rejected += 1
            continue
          }
          if (names.has(file.name)) {
            rejected += 1
            continue
          }
          const ext = (file.name.split(".").pop() ?? "").toLowerCase()
          const reasons: string[] = []
          if (!UPLOAD_LIMITS.acceptedExtensions.includes(ext as never)) {
            reasons.push(`.${ext || "?"} not supported`)
          }
          if (file.size > UPLOAD_LIMITS.maxFileBytes) {
            reasons.push("over 20 MB")
          }
          const hash = hashString(file.name + file.size)
          const isImage = ext === "png" || ext === "jpg" || ext === "jpeg"
          next.push({
            id: `${file.name}-${file.size}-${hash}`,
            name: file.name,
            size: file.size,
            pages: isImage ? 1 : null,
            ext,
            state: reasons.length ? "failed" : "ready",
            rejected: reasons.length > 0,
            error: reasons.join(" · ") || undefined,
            file,
            objectUrl: reasons.length ? undefined : URL.createObjectURL(file),
            isImage,
            mode,
            results: [],
          })
          names.add(file.name)
        }
        if (rejected > 0) {
          showProblem(
            `${rejected} file(s) skipped — duplicates, unsupported, or over the ${UPLOAD_LIMITS.maxFilesPerBatch}-file batch.`
          )
        }
        return next
      })
    },
    [mode]
  )

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const file = prev.find((entry) => entry.id === id)
      // Once uploaded, the document list uses the same preview.
      if (file?.objectUrl && !file.documentId) URL.revokeObjectURL(file.objectUrl)
      return prev.filter((entry) => entry.id !== id)
    })
    if (selectedId === id) setSelectedId(null)
  }

  const openResult = (id: string) => {
    setSelectedId(id)
    setResultOpen(true)
  }

  /** Uploads the file (once), runs OCR and adds the result as a new version. */
  const processFile = async (file: OcrFile) => {
    patch(file.id, { state: "processing", mode, error: undefined })
    try {
      const api = getApi()
      let documentId = file.documentId
      if (!documentId) {
        const uploaded = await api.documents.upload({
          name: file.name,
          mimeType: file.file?.type || (file.ext === "pdf" ? "application/pdf" : `image/${file.ext === "jpg" ? "jpeg" : file.ext}`),
          sizeBytes: file.size,
          parentId: null,
          source: "upload",
          file: file.file,
          objectUrl: file.objectUrl,
        })
        documentId = uploaded.id
        patch(file.id, { documentId })
      }
      const started = await api.ocr.start(documentId, {
        modelId: model.status === "primary" ? "" : model.id,
        language: prefs.documents.ocrLanguage,
        preserveLayout: mode === "full",
        outputFormat: mode === "full" ? "markdown" : "text",
      })
      const job = await waitForJob(started, () => alive.current)
      if (!job) return // the page was closed; the job carries on
      if (job.status === "failed") throw new Error(job.errorMessage ?? "The file couldn't be read. Try again.")
      const result = await api.ocr.getResult(job.id)
      setFiles((prev) =>
        prev.map((entry) =>
          entry.id === file.id
            ? {
                ...entry,
                state: "completed" as const,
                pages: result.pageCount ?? entry.pages,
                corrected: result.text,
                results: [
                  ...entry.results,
                  { ...result, version: entry.results.length + 1, createdAt: new Date().toISOString() },
                ],
              }
            : entry
        )
      )
      setSelectedId((currentId) => currentId ?? file.id)
      return true
    } catch (error) {
      patch(file.id, { state: "failed", error: errorMessageOf(error) })
      return false
    }
  }

  // ── Processing (max 2 at a time, the rest wait in the queue) ─────────────
  const startOcr = async () => {
    const queue = files.filter((file) => file.state === "ready")
    if (queue.length === 0) return
    setRunning(true)
    let cursor = 0
    let done = 0
    const workers = Array.from(
      { length: Math.min(2, queue.length) },
      async () => {
        while (cursor < queue.length && alive.current) {
          if (await processFile(queue[cursor++])) done += 1
        }
      }
    )
    await Promise.all(workers)
    setRunning(false)
    // Jump straight to the split view once the batch is done.
    if (done > 0) setResultOpen(true)
  }

  const readyCount = files.filter((file) => file.state === "ready").length
  const completedCount = files.filter((file) => file.state === "completed").length
  const failedCount = files.filter((file) => file.state === "failed" && !file.rejected).length
  const selected = files.find((file) => file.id === selectedId) ?? null
  const selectedResult = selected?.results.at(-1) ?? null
  const completedFiles = files.filter((file) => file.state === "completed" && file.results.length > 0)

  if (resultOpen && selected && selectedResult) {
    return (
      <AppPageLayout scroll="fill" contentClassName="p-0 md:p-0">
        <ResultWorkspace
          key={selected.id + selectedResult.version}
          file={selected}
          result={selectedResult}
          completedFiles={completedFiles}
          onSelectFile={setSelectedId}
          onBack={() => setResultOpen(false)}
          onSaved={(corrected) => patch(selected.id, { corrected })}
        />
      </AppPageLayout>
    )
  }

  return (
    <AppPageLayout scroll="page">
      <div className="grid grid-cols-1 w-full gap-4 pb-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ── Screen A left: dropzone + queue ───────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-4">
          <h1 className="sr-only">OCR</h1>
          <div
            className="rounded-lg border border-dashed bg-muted/30 p-8 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              if (event.dataTransfer.files.length > 0) {
                addFiles(event.dataTransfer.files)
              }
            }}
          >
            <Upload className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">Drop files here or browse</p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, PNG or JPEG · up to 20 MB per file · 50 pages per PDF · 10
              files per batch
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                onClick={() => inputRef.current?.click()}
                aria-label="Browse files"
              >
                Browse files
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              aria-label="Choose files"
              tabIndex={-1}
              multiple
              className="sr-only"
              accept={UPLOAD_LIMITS.acceptedExtensions
                .map((ext) => `.${ext}`)
                .join(",")}
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files)
                event.target.value = ""
              }}
            />
          </div>

          <QueueCard
            files={files}
            running={running}
            completedCount={completedCount}
            failedCount={failedCount}
            onRemove={removeFile}
            onSelect={openResult}
            onRetry={(id) => patch(id, { state: "ready", error: undefined })}
          />
        </div>

        {/* ── Screen A right: model + configuration ─────────────────────── */}
        <aside className="min-w-0">
          <div className="rounded-lg border bg-card p-4">
            <div>
              <p className="text-xs font-medium">Model</p>
              <Select value={model.id} onValueChange={(value) => value && setModelId(value)}>
                <SelectTrigger className="mt-2 h-11! w-full" aria-label="Model">
                  <SelectValue>{() => <ModelName model={model} />}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {models.map((entry) => (
                      <SelectItem key={entry.id} value={entry.id}>
                        <ModelName model={entry} />
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>Turned off</SelectLabel>
                    {CATALOG.filter((entry) => entry.capabilities.includes("ocr") && !models.includes(entry)).map((entry) => (
                      <SelectItem key={entry.id} value={entry.id} disabled>
                        <ModelName model={entry} />
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Turn more models on in{" "}
                <Link href={ROUTES.apiModels} className="underline underline-offset-2 hover:text-foreground">
                  Models
                </Link>
                .
              </p>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium">Extraction mode</p>
              <div
                role="radiogroup"
                aria-label="Extraction mode"
                className="mt-2 flex flex-col gap-2"
              >
                <ModeOption
                  value="full"
                  selected={mode === "full"}
                  disabled={!supportsLayout(model)}
                  onSelect={() => setMode("full")}
                  title="Full document"
                  description={supportsLayout(model) ? "Text layout: headings, tables, reading order" : `${model.name} reads text only`}
                />
                <ModeOption
                  value="plain"
                  selected={mode === "plain"}
                  onSelect={() => setMode("plain")}
                  title="Plain text"
                  description="Text only, without layout structure"
                />
              </div>
            </div>

            <Button
              className="mt-4 w-full"
              disabled={readyCount === 0 || running}
              onClick={() => void startOcr()}
            >
              {running
                ? "Processing…"
                : `Start OCR${readyCount > 0 ? ` (${readyCount} file${readyCount === 1 ? "" : "s"})` : ""}`}
            </Button>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Up to 2 files process at a time; the rest wait in the queue.
            </p>
          </div>
        </aside>
      </div>

    </AppPageLayout>
  )
}

// ── Queue card ───────────────────────────────────────────────────────────────

function QueueCard({
  files,
  running,
  completedCount,
  failedCount,
  onRemove,
  onSelect,
  onRetry,
}: {
  files: OcrFile[]
  running: boolean
  completedCount: number
  failedCount: number
  onRemove: (id: string) => void
  onSelect: (id: string) => void
  onRetry: (id: string) => void
}) {
  if (files.length === 0) return null
  return (
    <section
      className="rounded-lg border bg-card"
      aria-label="Upload queue"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-medium">
          Queue · {files.length} file{files.length === 1 ? "" : "s"}
        </h2>
        <p className="text-xs text-muted-foreground">
          {completedCount} completed · {failedCount} failed ·{" "}
          {files.filter((file) => file.rejected).length}{" "}
          rejected
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">File</th>
              <th className="px-4 py-2 font-medium">Size</th>
              <th className="px-4 py-2 font-medium">Pages</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id} className="border-b last:border-b-0">
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    className="flex items-center gap-2 text-left"
                    onClick={() => file.state === "completed" && onSelect(file.id)}
                    disabled={file.state !== "completed"}
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-sm border bg-muted/40 text-[9px] font-medium uppercase text-muted-foreground">
                      {file.ext === "jpg" || file.ext === "jpeg" ? "jpg" : file.ext}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block max-w-56 truncate text-xs",
                          file.state === "completed" && "font-medium hover:underline"
                        )}
                        lang="und"
                      >
                        {file.name}
                      </span>
                      <span className="block text-[10px] text-muted-foreground">
                        {file.error
                          ? file.error
                          : file.state === "completed"
                            ? `Completed · ${file.results.length} result version${file.results.length === 1 ? "" : "s"}`
                            : file.state === "processing"
                              ? "Processing…"
                              : "Checked · ready to process"}
                      </span>
                    </span>
                  </button>
                </td>
                <td className="px-4 py-2.5 text-xs">{formatBytes(file.size)}</td>
                <td className="px-4 py-2.5 text-xs">{file.pages ?? "—"}</td>
                <td className="px-4 py-2.5">
                  <StatusPill state={file.state} rejected={file.rejected} />
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  {file.state === "completed" ? (
                    <Button size="sm" className="mr-2" onClick={() => onSelect(file.id)}>
                      View result
                    </Button>
                  ) : null}
                  {file.state === "failed" && !file.rejected ? (
                    <Button size="sm" variant="outline" className="mr-2" onClick={() => onRetry(file.id)}>
                      Try again
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={file.state === "processing"}
                    onClick={() => onRemove(file.id)}
                    aria-label={`Remove ${file.name}`}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {running ? (
        <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">
          Processing up to 2 files at a time — the rest wait in the queue.
        </p>
      ) : null}
    </section>
  )
}

function StatusPill({ state, rejected }: { state: FileState; rejected?: boolean }) {
  const map: Record<FileState, string> = {
    ready: "border-transparent bg-muted text-muted-foreground",
    processing: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
    completed: "border-transparent bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
    failed: "border-transparent bg-red-500/15 text-red-700 dark:text-red-300",
  }
  return (
    <span
      className={cn("inline-block rounded-sm px-1.5 py-0.5 text-[10px] font-medium", map[state])}
    >
      {state === "ready"
        ? "Ready"
        : state === "processing"
          ? "Processing"
          : state === "completed"
            ? "Completed"
            : rejected
              ? "Rejected"
              : "Failed"}
    </span>
  )
}

function ModelName({ model }: { model: ModelRow }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ModelLogo model={model} className="size-6 rounded-md p-0.5" />
      <span className="truncate">{model.name}</span>
    </span>
  )
}

function ModeOption({
  value,
  selected,
  disabled,
  onSelect,
  title,
  description,
}: {
  value: OcrMode
  selected: boolean
  disabled?: boolean
  onSelect: () => void
  title: string
  description: string
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-md border p-3 transition-colors",
        selected ? "border-ring bg-muted/40" : "hover:bg-muted/30",
        disabled && "pointer-events-none opacity-60"
      )}
    >
      <input
        type="radio"
        name="ocr-mode"
        value={value}
        checked={selected}
        disabled={disabled}
        onChange={onSelect}
        className="mt-0.5 accent-primary"
      />
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </label>
  )
}

// ── Result workspace (screen B: full-height split view) ─────────────────────

type ResultTab = "text" | "markdown" | "json" | "tables" | "corrected" | "raw"

const EXPORT_OPTIONS: { kind: ExportFormat; label: string }[] = [
  { kind: "json", label: "JSON" },
  { kind: "txt", label: "Plain text" },
  { kind: "csv", label: "Tables (CSV)" },
]

const RESULT_TABS: { id: ResultTab; label: string }[] = [
  { id: "text", label: "Text" },
  { id: "markdown", label: "Markdown" },
  { id: "json", label: "JSON" },
  { id: "tables", label: "Tables" },
  { id: "corrected", label: "Corrected" },
  { id: "raw", label: "Raw" },
]

/** Parses a simple Markdown pipe table ("| a | b |" rows) into cells. */
function parseMarkdownTable(markdown: string): string[][] {
  return markdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|") && !/^\|\s*-/.test(line))
    .map((line) =>
      line
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cell.trim().replace(/\*\*/g, ""))
    )
}

function ResultWorkspace({
  file,
  result,
  completedFiles,
  onSelectFile,
  onBack,
  onSaved,
}: {
  file: OcrFile
  result: ResultVersion
  completedFiles: OcrFile[]
  onSelectFile: (id: string) => void
  onBack: () => void
  onSaved: (corrected: string) => void
}) {
  const { prefs } = usePreferences()
  const { outputFormat, exportFormat, namingTemplate } = prefs.documents
  // Opens on the preferred output; plain-text runs have no Markdown/JSON layout view.
  const [tab, setTab] = React.useState<ResultTab>(file.mode === "plain" && outputFormat === "markdown" ? "text" : outputFormat)
  const [page, setPage] = React.useState(1)
  const [zoom, setZoom] = React.useState(100)
  const [fitWidth, setFitWidth] = React.useState(false)
  const [rotation, setRotation] = React.useState(0)
  const [corrected, setCorrected] = React.useState(file.corrected ?? result.text)
  const [saved, setSaved] = React.useState(false)
  const previewRef = React.useRef<HTMLDivElement>(null)

  const index = completedFiles.findIndex((entry) => entry.id === file.id)
  const prevFile = index > 0 ? completedFiles[index - 1] : undefined
  const nextFile = index >= 0 ? completedFiles[index + 1] : undefined

  const pages = file.pages ?? 1
  const [saving, setSaving] = React.useState(false)
  const saveDocument = async () => {
    if (!file.documentId) return
    setSaving(true)
    try {
      await getApi().documents.updateExtraction(file.documentId, { text: corrected }, { markReviewed: true })
      setSaved(true)
      onSaved(corrected)
    } catch (error) {
      showProblem(errorMessageOf(error))
    } finally {
      setSaving(false)
    }
  }

  const exportAs = (kind: ExportFormat) => {
    // File name from the naming template (Settings › Document Preferences).
    const stem = applyNamingTemplate(namingTemplate, { name: file.name, date: new Date(), language: prefs.documents.ocrLanguage === "auto" ? "mixed" : prefs.documents.ocrLanguage })
    let content = ""
    let mime = "text/plain"
    if (kind === "json") {
      content = JSON.stringify({ file: file.name, result, corrected }, null, 2)
      mime = "application/json"
    } else if (kind === "txt") {
      content = corrected
    } else {
      content = parseMarkdownTable(result.tables)
        .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
        .join("\n")
      mime = "text/csv"
    }
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${stem}.${kind}`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const tabContent: Record<ResultTab, string> = {
    text: result.text,
    markdown: result.markdown,
    json: result.json,
    tables: result.tables,
    corrected,
    raw: result.raw,
  }

  const { copied, copy } = useCopy()
  const copyTab = () => {
    const value = tabContent[tab]
    if (value) void copy(value)
  }

  const fullscreen = () => {
    const node = previewRef.current
    if (!node) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void node.requestFullscreen().catch(() => undefined)
  }

  const zoomBy = (delta: number) => {
    setFitWidth(false)
    setZoom((value) => Math.min(200, Math.max(50, value + delta)))
  }

  const tableRows = parseMarkdownTable(result.tables)

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background"
      aria-label={`OCR result for ${file.name}`}
    >
      <h1 className="sr-only" lang="und">
        {file.name}
      </h1>

      {/* ── Split panel ──────────────────────────────────────────────────── */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-2 lg:overflow-hidden">
        {/* Left: document preview */}
        <div
          ref={previewRef}
          className="flex min-h-[520px] flex-col border-b bg-muted/40 lg:min-h-0 lg:border-r lg:border-b-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2">
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="icon-sm" aria-label="Back to the queue" title="Back to the queue" onClick={onBack}>
                <ArrowLeft className="size-4" />
              </Button>
              {completedFiles.length > 1 ? (
                <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Previous result"
                    disabled={!prevFile}
                    onClick={() => prevFile && onSelectFile(prevFile.id)}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="tabular-nums">
                    {index + 1} / {completedFiles.length}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Next result"
                    disabled={!nextFile}
                    onClick={() => nextFile && onSelectFile(nextFile.id)}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              ) : null}
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="px-1 text-xs tabular-nums">
                Page {page} of {pages}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next page"
                disabled={page >= pages}
                onClick={() => setPage((value) => Math.min(pages, value + 1))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="icon-sm" aria-label="Zoom out" disabled={!fitWidth && zoom <= 50} onClick={() => zoomBy(-10)}>
                <Minus className="size-4" />
              </Button>
              <span className="w-11 text-center text-xs tabular-nums">{fitWidth ? "Fit" : `${zoom}%`}</span>
              <Button variant="outline" size="icon-sm" aria-label="Zoom in" disabled={!fitWidth && zoom >= 200} onClick={() => zoomBy(10)}>
                <Plus className="size-4" />
              </Button>
              <Button
                variant={fitWidth ? "secondary" : "outline"}
                size="sm"
                onClick={() => setFitWidth((value) => !value)}
                aria-pressed={fitWidth}
              >
                Fit width
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Rotate" onClick={() => setRotation((value) => (value + 90) % 360)}>
                <RotateCw className="size-4" />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Full-screen preview" onClick={fullscreen}>
                <Maximize2 className="size-4" />
              </Button>
            </div>
          </div>

          <div role="group" aria-label="Page preview" tabIndex={0} className="min-h-0 flex-1 overflow-auto p-6">
            <div
              className="mx-auto flex aspect-[1/1.414] flex-col rounded-sm border bg-background shadow-sm transition-[width,transform] duration-150"
              style={{
                width: fitWidth ? "100%" : `${(380 * zoom) / 100}px`,
                maxWidth: fitWidth ? undefined : "none",
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            >
              {file.ext === "pdf" && file.objectUrl ? (
                <iframe key={page} src={`${file.objectUrl}#page=${page}`} title={`Preview of ${file.name}`} className="h-full w-full rounded-sm" />
              ) : file.isImage && file.objectUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file.objectUrl} className="h-full w-full rounded-sm object-contain" alt={`Page ${page} of ${file.name}`} />
              ) : (
                <SamplePage page={page} />
              )}
            </div>
          </div>
        </div>

        {/* Right: extracted content */}
        <div className="flex min-h-[520px] flex-col lg:min-h-0">
          <div className="flex items-center border-b pr-2">
            <div role="tablist" aria-label="Result views" className="flex min-w-0 flex-1 overflow-x-auto px-2">
              {RESULT_TABS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.id}
                  onClick={() => setTab(entry.id)}
                  className={cn(
                    "shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors outline-none focus-visible:bg-muted",
                    tab === entry.id
                      ? "border-foreground font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy this view"
              title="Copy this view"
              disabled={!tabContent[tab]}
              onClick={copyTab}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Export" title="Export" />}>
                <Download className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* The default export format (Settings) is listed first. */}
                {EXPORT_OPTIONS.toSorted((a, b) => Number(b.kind === exportFormat) - Number(a.kind === exportFormat)).map(
                  (option) => (
                    <DropdownMenuItem
                      key={option.kind}
                      disabled={option.kind === "csv" && !tableRows.length}
                      onClick={() => exportAs(option.kind)}
                    >
                      {option.label}
                      {option.kind === exportFormat ? (
                        <span className="ml-auto text-xs text-muted-foreground">Default</span>
                      ) : null}
                    </DropdownMenuItem>
                  ),
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-5 text-sm leading-relaxed">
            {tab === "text" ? (
              <pre className="font-sans whitespace-pre-wrap" lang="und">
                {result.text}
              </pre>
            ) : tab === "markdown" ? (
              result.markdown ? (
                <pre className="font-mono text-xs whitespace-pre-wrap" lang="und">
                  {result.markdown}
                </pre>
              ) : (
                <EmptyTab>Plain text mode doesn&apos;t produce Markdown.</EmptyTab>
              )
            ) : tab === "json" ? (
              <pre className="rounded-lg bg-muted/50 p-4 font-mono text-xs whitespace-pre-wrap">{result.json}</pre>
            ) : tab === "tables" ? (
              tableRows.length ? (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm" lang="und">
                    <thead className="bg-muted/50 text-left text-muted-foreground">
                      <tr>
                        {tableRows[0]!.map((cell, i) => (
                          <th key={i} scope="col" className="px-3 py-2 font-normal">
                            {cell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="[&>tr]:border-t">
                      {tableRows.slice(1).map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, i) => (
                            <td key={i} className={cn("px-3 py-2", i > 0 && "tabular-nums")}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyTab>No tables were found in this result.</EmptyTab>
              )
            ) : tab === "corrected" ? (
              <div className="flex h-full min-h-72 flex-col gap-3">
                <label className="flex min-h-0 flex-1 flex-col">
                <span className="sr-only">Corrected result</span>
                <textarea
                  value={corrected}
                  onChange={(event) => {
                    setCorrected(event.currentTarget.value)
                    setSaved(false)
                  }}
                  className="min-h-72 w-full flex-1 resize-none rounded-lg border bg-background p-3 font-sans text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                  lang="und"
                />
                </label>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground" role="status">
                    {saved ? "Saved with the document." : "Save to keep your edits with the document."}
                  </p>
                  <Button size="sm" disabled={saving || saved} onClick={() => void saveDocument()}>
                    {saving ? "Saving…" : saved ? "Saved" : "Save"}
                  </Button>
                </div>
              </div>
            ) : (
              <pre className="font-mono text-xs whitespace-pre-wrap text-muted-foreground" lang="und">
                {result.raw}
              </pre>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function EmptyTab({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>
}

function SamplePage({ page }: { page: number }) {
  return (
    <div className="flex flex-1 flex-col gap-3 p-[7%]">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold tracking-wide">{page === 1 ? "INVOICE" : `PAGE ${page}`}</span>
        <span className="text-[10px] text-muted-foreground">INV-2026-0042</span>
      </div>
      <div className="mt-2 h-1.5 w-1/2 rounded-full bg-muted" />
      <div className="h-1.5 w-2/5 rounded-full bg-muted" />
      <div className="mt-4 rounded-sm border">
        <div className="h-5 border-b bg-muted/60" />
        <div className="h-4 border-b" />
        <div className="h-4 border-b" />
        <div className="h-4" />
      </div>
      <div className="ml-auto h-1.5 w-1/3 rounded-full bg-muted" />
      <p className="mt-auto text-center text-[9px] text-muted-foreground">
        Preview not available
      </p>
    </div>
  )
}
