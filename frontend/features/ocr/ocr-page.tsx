"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  FileText,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  Upload,
} from "lucide-react"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/formatters"
import { UPLOAD_LIMITS } from "@/lib/config/env"
import { usePreferences } from "@/lib/preferences"
import { applyNamingTemplate, type ExportFormat, type Preferences } from "@/lib/preferences-schema"

/** Starting options from Settings › Document Preferences (changeable per run). */
function defaultsFrom(documents: Preferences["documents"]): { mode: OcrMode; language: DocLanguage } {
  return {
    mode: documents.preserveLayout && documents.outputFormat !== "text" ? "full" : "plain",
    language: documents.ocrLanguage === "auto" ? "mixed" : documents.ocrLanguage,
  }
}

/**
 * OCR page (approved reference design): upload + queue + configuration on
 * one screen, and a split-panel result workspace below. Everything is
 * simulated client-side — no real OCR inference, no backend calls. Limits
 * shown are the approved initial design settings, not backend enforcement.
 */

// ── Types ────────────────────────────────────────────────────────────────────

type OcrMode = "full" | "plain"
type DocLanguage = "km" | "en" | "mixed" | "other"
type FileState = "ready" | "processing" | "completed" | "failed"
type SampleKind = "invoice" | "receipt" | "khmer"

type MockResult = {
  version: number
  createdAt: string
  durationMs: number
  text: string
  markdown: string
  json: string
  tables: string
  raw: string
}

type OcrFile = {
  id: string
  name: string
  size: number
  pages: number
  ext: string
  state: FileState
  error?: string
  objectUrl?: string
  isImage: boolean
  kind: SampleKind
  jobRef: string
  mode: OcrMode
  language: DocLanguage
  results: MockResult[]
  corrected?: string
  reviewed: boolean
}

const LANGUAGES: { value: DocLanguage; label: string }[] = [
  { value: "mixed", label: "Mixed (Khmer and English)" },
  { value: "km", label: "Khmer" },
  { value: "en", label: "English" },
  { value: "other", label: "Other" },
]

// ── Mock content generators ──────────────────────────────────────────────────

const INVOICE_TEXT = `INVOICE INV-2026-0042
Date: 18 December 2026
Bill to: [Customer name]

ប្រភេទ សេវាកម្ម ចំនួន តម្លៃរួមគ្រប់ [TIN]

Item          Qty   Unit price   Amount
Printing service   2   $15.00   $30.00
Delivery           1    $5.00    $5.00
Total                            $35.00`

const INVOICE_TABLE = `| Item             | Qty | Unit price | Amount |
| ---------------- | --- | ---------- | ------ |
| Printing service | 2   | $15.00     | $30.00 |
| Delivery         | 1   | $5.00      | $5.00  |
| **Total**        |     |            | **$35.00** |`

const RECEIPT_TEXT = `LUCKY MART
Receipt #R-88413
2026-12-20 14:32

Rice 1kg            $2.50
Water 2L            $1.00
សាច់មាន់ ១គីឡូ        $4.50
ផ្លែចំការមាន         $3.00

TOTAL               $11.00
អរគុណដែលបានទិញ!`

const RECEIPT_TABLE = `| Item       | Price  |
| ---------- | ------ |
| Rice 1kg   | $2.50  |
| Water 2L   | $1.00  |
| សាច់មាន់    | $4.50  |
| ផ្លែចំការមាន | $3.00  |
| **TOTAL**  | **$11.00** |`

const KHMER_TEXT = `បញ្ជីការផ្គត់ផ្គង់ — ក្រុមហ៊ុន ABC

កាលបរិច្ឆេទ៖ ២០ ធ្នូ ២០២៦
អាជ្ញាបណ្ណអតិថិជន៖ ០០២៣៤

លិខិតសំគាល់៖
ផលិតផលទាំងអស់ត្រូវបានត្រួតពិនិត្យគុណភាពមុនពេលបញ្ជូន។
ការដឹកជញ្ជូននឹងធ្វើឡើងវិញប្រសិនបើផលិតផលខូចខាត។

| សេវាកម្ម          | ចំនួន | តម្លៃ    |
| បោះពុម្ពឯកសារ     | ១០   | $៥០.០០  |
| ស្កេនឯកសារ        | ៥    | $២០.០០  |`

function buildResult(
  file: Pick<OcrFile, "name" | "kind" | "mode" | "pages">,
  version: number
): MockResult {
  const base =
    file.kind === "receipt"
      ? RECEIPT_TEXT
      : file.kind === "khmer"
        ? KHMER_TEXT
        : INVOICE_TEXT
  const table =
    file.kind === "receipt"
      ? RECEIPT_TABLE
      : file.kind === "khmer"
        ? KHMER_TEXT.slice(KHMER_TEXT.indexOf("|"))
        : INVOICE_TABLE
  const structured = {
    document: file.name,
    kind: file.kind,
    total: file.kind === "receipt" ? "$11.00" : "$35.00",
    currency: "USD",
    language: file.kind === "khmer" ? "km" : "mixed",
    demo: true,
  }
  const durationMs = 1400 + (file.name.length * 137) % 1700
  const rawNoise =
    file.kind === "receipt"
      ? RECEIPT_TEXT.replace("LUCKY MART", "LUCKY  MART").replace(
          "TOTAL",
          "T0TAL"
        )
      : INVOICE_TEXT.replace("INVOICE", "1NV0ICE").replace(
          "Delivery",
          "De1ivery"
        )
  return {
    version,
    createdAt: new Date().toISOString(),
    durationMs,
    text: base,
    markdown:
      file.mode === "full"
        ? `# ${file.name.replace(/\.[^.]+$/, "")}\n\n${base}`
        : "",
    json: JSON.stringify(structured, null, 2),
    tables: file.mode === "full" ? table : "",
    raw: rawNoise,
  }
}

function hashString(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  }
  return hash
}

// ── Page component ───────────────────────────────────────────────────────────

export function OcrPage() {
  const [files, setFiles] = React.useState<OcrFile[]>([])
  const { prefs } = usePreferences()
  const [mode, setMode] = React.useState<OcrMode>(() => defaultsFrom(prefs.documents).mode)
  const [language, setLanguage] = React.useState<DocLanguage>(() => defaultsFrom(prefs.documents).language)
  const [running, setRunning] = React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  // Result split view replaces the upload screen while open.
  const [resultOpen, setResultOpen] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const patch = React.useCallback((id: string, update: Partial<OcrFile>) => {
    setFiles((prev) =>
      prev.map((file) => (file.id === id ? { ...file, ...update } : file))
    )
  }, [])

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
            pages: Math.max(1, (hash % 12) + 1),
            ext,
            state: reasons.length ? "failed" : "ready",
            error: reasons.join(" · ") || undefined,
            objectUrl: isImage ? URL.createObjectURL(file) : undefined,
            isImage,
            kind: ext === "pdf" ? "invoice" : "receipt",
            jobRef: `job_${hash.toString(36).slice(0, 6)}`,
            mode,
            language,
            results: [],
            reviewed: false,
          })
          names.add(file.name)
        }
        if (rejected > 0) {
          toast.warning(
            `${rejected} file(s) skipped — duplicates, unsupported, or over the ${UPLOAD_LIMITS.maxFilesPerBatch}-file batch.`
          )
        }
        return next
      })
    },
    [mode, language]
  )

  // Synthetic samples so the journey works without local files.
  const addSampleFiles = React.useCallback(() => {
    setFiles((prev) => {
      const next = [...prev]
      const samples: Omit<
        OcrFile,
        "id" | "jobRef" | "results" | "reviewed" | "state"
      >[] = [
        {
          name: "invoice_INV-2026-0042.pdf",
          size: 1_258_291,
          pages: 3,
          ext: "pdf",
          objectUrl: undefined,
          isImage: false,
          kind: "invoice",
          mode,
          language,
        },
        {
          name: "receipt_lucky_mart.jpg",
          size: 860_160,
          pages: 1,
          ext: "jpg",
          objectUrl: undefined,
          isImage: true,
          kind: "receipt",
          mode,
          language,
        },
        {
          name: "របាយការណ៍_ផ្គត់ផ្គង់.pdf",
          size: 6_920_602,
          pages: 12,
          ext: "pdf",
          objectUrl: undefined,
          isImage: false,
          kind: "khmer",
          mode,
          language,
        },
      ]
      for (const sample of samples) {
        if (next.length >= UPLOAD_LIMITS.maxFilesPerBatch) break
        if (next.some((file) => file.name === sample.name)) continue
        const hash = hashString(sample.name)
        next.push({
          ...sample,
          id: `sample-${hash}`,
          jobRef: `job_${hash.toString(36).slice(0, 6)}`,
          state: "ready",
          results: [],
          reviewed: false,
        })
      }
      return next
    })
  }, [mode, language])

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const file = prev.find((entry) => entry.id === id)
      if (file?.objectUrl) URL.revokeObjectURL(file.objectUrl)
      return prev.filter((entry) => entry.id !== id)
    })
    if (selectedId === id) setSelectedId(null)
  }

  const openResult = (id: string) => {
    setSelectedId(id)
    setResultOpen(true)
  }

  // Mock reprocess: adds a new result version for the open file.
  const reprocess = (id: string) => {
    setFiles((prev) =>
      prev.map((entry) =>
        entry.id === id
          ? {
              ...entry,
              reviewed: false,
              results: [...entry.results, buildResult(entry, entry.results.length + 1)],
            }
          : entry
      )
    )
    toast.success("Reprocessed (mock) — a new result version was added.")
  }

  // ── Processing (max 2 at a time, the rest wait in the queue) ─────────────
  const startOcr = async () => {
    // Snapshot from the current render's state; handler runs on the latest
    // render so `files` is fresh without touching a ref.
    const queue = files.filter((file) => file.state === "ready")
    if (queue.length === 0) return
    setRunning(true)
    let cursor = 0
    const processOne = async (file: OcrFile) => {
      patch(file.id, { state: "processing", mode, language })
      await new Promise((resolve) => setTimeout(resolve, 1400 + (hashString(file.id) % 1800)))
      const result = buildResult(file, 1)
      setFiles((prev) =>
        prev.map((entry) =>
          entry.id === file.id
            ? {
                ...entry,
                state: "completed" as const,
                results: [
                  ...entry.results,
                  { ...result, version: entry.results.length + 1 },
                ],
                corrected: entry.corrected ?? result.text,
              }
            : entry
        )
      )
      setSelectedId((currentId) => currentId ?? file.id)
    }
    const workers = Array.from(
      { length: Math.min(2, queue.length) },
      async () => {
        while (cursor < queue.length) {
          const file = queue[cursor++]
          await processOne(file)
        }
      }
    )
    await Promise.all(workers)
    setRunning(false)
    // Jump straight to the split view once the batch is done.
    setResultOpen(true)
  }

  const readyCount = files.filter((file) => file.state === "ready").length
  const completedCount = files.filter((file) => file.state === "completed").length
  const failedCount = files.filter((file) => file.state === "failed").length
  const selected = files.find((file) => file.id === selectedId) ?? null
  const selectedResult = selected?.results.at(-1) ?? null
  const completedFiles = files.filter((file) => file.state === "completed" && file.results.length > 0)

  if (resultOpen && selected && selectedResult) {
    return (
      <AppPageLayout scroll="fill">
        <ResultWorkspace
          key={selected.id + selectedResult.version}
          file={selected}
          result={selectedResult}
          completedFiles={completedFiles}
          onSelectFile={setSelectedId}
          onBack={() => setResultOpen(false)}
          onReprocess={() => reprocess(selected.id)}
        />
      </AppPageLayout>
    )
  }

  return (
    <AppPageLayout scroll="page">
      <div className="grid w-full gap-4 pb-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ── Screen A left: dropzone + queue ───────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-4">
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
              <Button size="sm" variant="outline" onClick={addSampleFiles}>
                Load sample files (mock)
              </Button>
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Limits are the approved initial settings, not verified backend
              enforcement.
            </p>
            <input
              ref={inputRef}
              type="file"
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
          />
        </div>

        {/* ── Screen A right: model + configuration ─────────────────────── */}
        <aside className="min-w-0">
          <div className="rounded-lg border bg-card p-4">
            <div>
              <p className="text-xs font-medium">Model</p>
              <div className="mt-2 flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                <span className="flex items-center gap-2 text-sm">
                  <Bot className="size-4 text-muted-foreground" />
                  dots.mOCR
                </span>
                <span className="rounded-sm border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  Fixed
                </span>
              </div>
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
                  onSelect={() => setMode("full")}
                  title="Full document"
                  description="Text layout: headings, tables, reading order"
                />
                <ModeOption
                  value="plain"
                  selected={mode === "plain"}
                  onSelect={() => setMode("plain")}
                  title="Plain text"
                  description="Text only, without layout structure"
                />
              </div>
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
                Mode behaviour is pending verification on the pinned model.
              </p>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium">Document language</p>
              <Select
                value={language}
                onValueChange={(value) => setLanguage(value as DocLanguage)}
              >
                <SelectTrigger className="mt-2 w-full" aria-label="Document language">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Saved with the document as metadata. It is not sent to the
                model.
              </p>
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
}: {
  files: OcrFile[]
  running: boolean
  completedCount: number
  failedCount: number
  onRemove: (id: string) => void
  onSelect: (id: string) => void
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
          {files.filter((file) => file.state === "failed" && file.error).length}{" "}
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
                <td className="px-4 py-2.5 text-xs">{file.pages}</td>
                <td className="px-4 py-2.5">
                  <StatusPill state={file.state} error={file.error} />
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  {file.state === "completed" ? (
                    <Button size="sm" className="mr-2" onClick={() => onSelect(file.id)}>
                      View result
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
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

function StatusPill({ state, error }: { state: FileState; error?: string }) {
  const map: Record<FileState, string> = {
    ready: "border-transparent bg-muted text-muted-foreground",
    processing: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
    completed: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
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
            : error
              ? "Rejected"
              : "Failed"}
    </span>
  )
}

function ModeOption({
  value,
  selected,
  onSelect,
  title,
  description,
}: {
  value: OcrMode
  selected: boolean
  onSelect: () => void
  title: string
  description: string
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-md border p-3 transition-colors",
        selected ? "border-ring bg-muted/40" : "hover:bg-muted/30"
      )}
    >
      <input
        type="radio"
        name="ocr-mode"
        value={value}
        checked={selected}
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
  onReprocess,
}: {
  file: OcrFile
  result: MockResult
  completedFiles: OcrFile[]
  onSelectFile: (id: string) => void
  onBack: () => void
  onReprocess: () => void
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
  const [reviewed, setReviewed] = React.useState(file.reviewed)
  const previewRef = React.useRef<HTMLDivElement>(null)

  const index = completedFiles.findIndex((entry) => entry.id === file.id)
  const prevFile = index > 0 ? completedFiles[index - 1] : undefined
  const nextFile = index >= 0 ? completedFiles[index + 1] : undefined

  const saveDocument = () => {
    setReviewed(true)
    toast.success("Document saved (mock) — corrections kept with the demo result.")
  }

  const exportAs = (kind: ExportFormat) => {
    // File name from the naming template (Settings › Document Preferences).
    const stem = applyNamingTemplate(namingTemplate, { name: file.name, date: new Date(), language: file.language })
    let content = ""
    let mime = "text/plain"
    if (kind === "json") {
      content = JSON.stringify({ file: file.name, result, corrected, demo: true }, null, 2)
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

  const copyTab = () => {
    const value = tabContent[tab]
    if (!value) return
    void navigator.clipboard
      .writeText(value)
      .then(() => toast.success("Copied to the clipboard"))
      .catch(() => toast.error("Couldn't copy to the clipboard"))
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
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-background"
      aria-label={`OCR result for ${file.name}`}
    >
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label="Back to the queue" title="Back to the queue" onClick={onBack}>
            <ArrowLeft className="size-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight" lang="und" title={file.name}>
              {file.name}
            </h1>
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CircleCheck className="size-3.5" />
                Completed
              </span>
              <span aria-hidden="true">·</span>
              <span>dots.mOCR · {file.mode === "full" ? "Full document" : "Plain text"}</span>
              <span aria-hidden="true">·</span>
              <span>
                {file.pages} page{file.pages === 1 ? "" : "s"} · {(result.durationMs / 1000).toFixed(1)} s
              </span>
              <span aria-hidden="true">·</span>
              <span>Version {result.version}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {completedFiles.length > 1 ? (
            <div className="mr-1 flex items-center gap-0.5 text-xs text-muted-foreground">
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
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium",
              reviewed
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            )}
          >
            Review: {reviewed ? "reviewed" : "pending"}
          </span>
          <ResultHistoryDialog file={file} />
          <Button variant="outline" size="sm" onClick={onReprocess} title="Run OCR again (mock) — adds a new version">
            Reprocess
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-label="Export options" />}>
              Export
              <ChevronDown className="size-3.5" />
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
          <Button size="sm" onClick={saveDocument}>
            Save document
          </Button>
        </div>
      </header>

      {/* ── Split panel ──────────────────────────────────────────────────── */}
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-2 lg:overflow-hidden">
        {/* Left: document preview */}
        <div
          ref={previewRef}
          className="flex min-h-[520px] flex-col border-b bg-muted/40 lg:min-h-0 lg:border-r lg:border-b-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2">
            <div className="flex items-center gap-1.5">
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
                Page {page} of {file.pages}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next page"
                disabled={page >= file.pages}
                onClick={() => setPage((value) => Math.min(file.pages, value + 1))}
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

          <div className="min-h-0 flex-1 overflow-auto p-6">
            <div
              className="mx-auto flex aspect-[1/1.414] flex-col rounded-sm border bg-background shadow-sm transition-[width,transform] duration-150"
              style={{
                width: fitWidth ? "100%" : `${(380 * zoom) / 100}px`,
                maxWidth: fitWidth ? undefined : "none",
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            >
              {file.isImage && file.objectUrl ? (
                // Real dropped image — client-side object URL only, never uploaded.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file.objectUrl} className="h-full w-full rounded-sm object-contain" alt={`Page ${page} of ${file.name}`} />
              ) : (
                <MockPagePlaceholder page={page} />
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
              <Copy className="size-4" />
            </Button>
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
              <label className="flex h-full min-h-72 flex-col gap-2">
                <span className="sr-only">Corrected result</span>
                <textarea
                  value={corrected}
                  onChange={(event) => {
                    setCorrected(event.currentTarget.value)
                    setReviewed(false)
                  }}
                  className="min-h-72 w-full flex-1 resize-none rounded-lg border bg-background p-3 font-sans text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                  lang="und"
                />
                <span className="text-xs text-muted-foreground">
                  Edits stay with this demo result — press “Save document” to mark it reviewed.
                </span>
              </label>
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

function MockPagePlaceholder({ page }: { page: number }) {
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
        Placeholder page — mock preview
      </p>
    </div>
  )
}

function ResultHistoryDialog({ file }: { file: OcrFile }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label="Result history" />
        }
      >
        Result history
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Result history</DialogTitle>
          <DialogDescription>
            Mock versions kept for {file.name}. Reprocessing adds a new version;
            the latest one is shown.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {file.results.map((entry) => (
            <li
              key={entry.version}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2">
                <FileText className="size-3.5 text-muted-foreground" />
                <span className="font-medium">Version {entry.version}</span>
                <span className="text-muted-foreground">
                  · {(entry.durationMs / 1000).toFixed(1)} s
                </span>
              </span>
              {entry.version === file.results.length ? (
                <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[10px]">
                  Current
                </span>
              ) : (
                <span className="text-[10px] text-muted-foreground">
                  {new Date(entry.createdAt).toLocaleTimeString()}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-muted-foreground">
          A failed job never replaces the displayed current result — versions
          are kept (mock behaviour).
        </p>
      </DialogContent>
    </Dialog>
  )
}
