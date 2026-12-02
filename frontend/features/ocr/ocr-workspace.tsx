"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  PlayIcon,
  Download01Icon,
  RoboticIcon,
  Upload01Icon,
  ComputerTerminalIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES, UPLOAD_LIMITS } from "@/lib/config/env";
import { fileExtension, formatBytes, formatDateTime, toCsv, downloadTextFile } from "@/lib/formatters";
import { useAssistant } from "@/components/assistant/assistant-context";
import { ExtractionFieldEditor } from "@/features/ocr/extraction-field-editor";
import { ExtractionFieldsView } from "@/features/documents/extraction-fields-view";
import type { Document } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * OCR Workspace: two cards only.
 *
 * 1. Preview — upload lives here. A picked/dropped file is validated, stored
 *    in the demo repository and previewed live (image/PDF/text) immediately.
 * 2. Extraction — OCR status, editable fields, corrections and exports for
 *    the document currently in the Preview card.
 */
export function OcrWorkspace({ initialDocumentId }: { initialDocumentId?: string }) {
  const version = useDataVersion();
  const { openAssistant } = useAssistant();
  const [selectedId, setSelectedId] = React.useState<string | null>(initialDocumentId ?? null);
  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const docQuery = useMockQuery(
    () => (selectedId ? getApi().documents.get(selectedId) : Promise.resolve(null)),
    [selectedId, version],
  );
  const jobsQuery = useMockQuery(
    () => (selectedId ? getApi().ocr.listJobsForDocument(selectedId) : Promise.resolve([])),
    [selectedId, version],
  );
  const doc = docQuery.data && docQuery.data.kind === "file" ? docQuery.data : null;

  // Edited field values stay local until Save; re-seeded per document version
  // by adjusting state during render (no cascading effect).
  const [values, setValues] = React.useState<Record<string, string>>({});
  const seedKey = doc ? `${doc.id}:${doc.updatedAt}` : "";
  const [seededKey, setSeededKey] = React.useState(seedKey);
  if (seedKey !== seededKey) {
    setSeededKey(seedKey);
    if (doc) {
      const merged: Record<string, string> = {};
      const source = { ...(doc.extractedFields ?? {}), ...(doc.correctedFields ?? {}) };
      for (const [key, value] of Object.entries(source)) {
        merged[key] = value === null || value === undefined ? "" : String(value);
      }
      setValues(merged);
    } else {
      setValues({});
    }
  }

  /** Validates and uploads the first picked/dropped file, then queues OCR. */
  const handleFiles = async (files: FileList | File[]) => {
    const file = Array.from(files)[0];
    if (!file) return;

    const ext = fileExtension(file.name);
    if (!ext) {
      toast.error("Files without an extension are not accepted.");
      return;
    }
    if (!UPLOAD_LIMITS.acceptedExtensions.includes(ext as never)) {
      toast.error(`".${ext}" is not supported. Accepted: ${UPLOAD_LIMITS.acceptedExtensions.join(", ")}.`);
      return;
    }
    if (file.size > UPLOAD_LIMITS.maxFileBytes) {
      toast.error(
        `Exceeds the ${formatBytes(UPLOAD_LIMITS.maxFileBytes)} demo limit (${formatBytes(file.size)}).`,
      );
      return;
    }

    setUploading(true);
    try {
      const objectUrl = URL.createObjectURL(file);
      const uploaded = await getApi().documents.upload({
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        parentId: null,
        source: "upload",
        objectUrl,
      });
      await getApi().ocr.start(uploaded.id);
      setSelectedId(uploaded.id);
      toast.success(
        `${uploaded.name} uploaded — OCR queued. The result appears in the Extraction card.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const runOcr = async () => {
    if (!selectedId) return;
    try {
      await getApi().ocr.start(selectedId);
      toast.success("OCR queued — watch the status change as the demo job runs.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start OCR.");
    }
  };

  const saveCorrections = async () => {
    if (!doc) return;
    try {
      // Numeric validation happens before persisting (schema-validated).
      for (const [key, raw] of Object.entries(values)) {
        if (raw !== "" && (key === "subtotal" || key === "tax" || key === "total") && Number.isNaN(Number(raw))) {
          toast.error(`"${key}" must be a number.`);
          return;
        }
      }
      const fields: Record<string, ExtractedValue> = {};
      for (const [key, raw] of Object.entries(values)) {
        fields[key] = raw === "" ? null : raw;
      }
      await getApi().documents.updateExtraction(doc.id, fields, { markReviewed: true });
      toast.success("Corrections saved — raw extraction preserved for comparison.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed.");
    }
  };

  const exportJson = () => {
    if (!doc) return;
    const payload = {
      document: { id: doc.id, name: doc.name, category: doc.category },
      extractedFields: doc.extractedFields ?? {},
      correctedFields: values,
      demo: true,
    };
    downloadTextFile(`${doc.name.replace(/\.[^.]+$/, "")}-ocr-demo.json`, JSON.stringify(payload, null, 2), "application/json");
  };

  const exportCsv = () => {
    if (!doc) return;
    const rows: (string | number | null)[][] = [["field", "extracted", "corrected"]];
    for (const [key, value] of Object.entries(doc.extractedFields ?? {})) {
      rows.push([key, value === null || value === undefined ? "" : String(value), values[key] ?? ""]);
    }
    downloadTextFile(`${doc.name.replace(/\.[^.]+$/, "")}-ocr-demo.csv`, toCsv(rows), "text/csv");
  };

  const latestJob = (jobsQuery.data ?? [])[0];
  const busy = doc ? ["queued", "processing"].includes(doc.ocrStatus) : false;

  const openPicker = () => inputRef.current?.click();

  return (
    <AppPageLayout scroll="page">
      <div className="flex flex-col gap-4 pb-2">
        {/* Hidden input — triggered from the Preview card. */}
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={UPLOAD_LIMITS.acceptedExtensions.map((ext) => `.${ext}`).join(",")}
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files);
            event.target.value = "";
          }}
        />

        <div className="grid flex-1 gap-4 lg:grid-cols-2">
          {/* Card 1 — Preview (upload lives here) */}
          <Card
            className={cn(
              "flex min-h-[480px] flex-col py-3",
              dragActive && "border-primary ring-2 ring-ring/30",
            )}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              void handleFiles(event.dataTransfer.files);
            }}
          >
            <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 pb-2">
              <CardTitle className="flex min-w-0 items-center gap-2 text-sm">
                {doc ? (
                  <>
                    <FileTypeIcon mimeType={doc.mimeType} name={doc.name} className="size-4 shrink-0" />
                    <span className="min-w-0 truncate" lang="und" title={doc.name}>
                      {doc.name}
                    </span>
                  </>
                ) : (
                  "Preview"
                )}
              </CardTitle>
              <div className="flex shrink-0 items-center gap-2">
                {doc ? <DocumentStatusBadge status={doc.ocrStatus} /> : null}
                <Button
                  size="sm"
                  variant={doc ? "outline" : "default"}
                  onClick={openPicker}
                  disabled={uploading}
                >
                  <HugeiconsIcon icon={Upload01Icon} strokeWidth={2} className="size-4" />
                  {doc ? "Replace file" : "Upload"}
                </Button>
              </div>
            </CardHeader>
            <CardContent
              className="flex min-h-0 flex-1 flex-col px-3"
              onClick={doc ? undefined : openPicker}
              role={doc ? undefined : "button"}
              aria-label="Upload a document to preview"
            >
              {uploading ? (
                <LoadingState label="Uploading and queueing OCR…" />
              ) : docQuery.loading && selectedId ? (
                <LoadingState label="Loading document…" />
              ) : docQuery.error ? (
                <ErrorState message={docQuery.error} />
              ) : !doc ? (
                <EmptyState
                  className="min-h-0 flex-1 border-2 border-dashed"
                  icon={<HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} className="size-8" />}
                  title="Drop a document here"
                  description={`Drag & drop or click to upload (${UPLOAD_LIMITS.acceptedExtensions.join(", ")} · up to ${formatBytes(UPLOAD_LIMITS.maxFileBytes)}). The file previews live in this card.`}
                />
              ) : (
                <DocumentPreviewArea doc={doc} />
              )}
            </CardContent>
          </Card>

          {/* Card 2 — Extraction */}
          <Card className="flex min-h-[480px] flex-col py-3">
            <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 pb-2">
              <CardTitle className="text-sm">Extraction</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void runOcr()} disabled={!doc || busy}>
                  <HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-4" />
                  {busy ? "Processing…" : doc ? (doc.ocrStatus === "not_processed" ? "Run OCR" : "Re-run OCR") : "Run OCR"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col px-3">
              {!doc ? (
                <EmptyState
                  className="min-h-0 flex-1"
                  icon={<HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-8" />}
                  title="No document loaded"
                  description="Upload a file in the Preview card — extracted fields appear here."
                />
              ) : busy ? (
                <div className="flex flex-col gap-2 rounded-xl border border-dashed p-4 text-center">
                  <span className="mx-auto size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <p className="text-sm font-medium">Job running</p>
                  <p className="text-xs text-muted-foreground">
                    Status moves queued → processing → result. The extracted fields fill in automatically.
                  </p>
                  <Button size="sm" variant="ghost" render={<Link href={ROUTES.extraction} />}>
                    Open Processing History
                  </Button>
                </div>
              ) : doc.ocrStatus === "failed" ? (
                <div className="flex flex-col gap-2">
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                    <p className="font-medium">Extraction failed</p>
                    <p>{latestJob?.errorMessage ?? "The fixture scan is unreadable."}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => void runOcr()}>
                    <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-4" />
                    Retry OCR
                  </Button>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    <ExtractionFieldEditor doc={doc} values={values} onValuesChange={setValues} />
                  </div>
                  <Separator />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void saveCorrections()}>
                      Save corrections
                    </Button>
                    <Button size="sm" variant="outline" onClick={exportJson} disabled={!doc.extractedFields && Object.keys(values).length === 0}>
                      <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-4" />
                      JSON
                    </Button>
                    <Button size="sm" variant="outline" onClick={exportCsv} disabled={!doc.extractedFields && Object.keys(values).length === 0}>
                      <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-4" />
                      CSV
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => openAssistant({ documentId: doc.id, documentName: doc.name })}
                    >
                      <HugeiconsIcon icon={RoboticIcon} strokeWidth={2} className="size-4" />
                      Ask AI
                    </Button>
                  </div>
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none">Raw extraction (read-only comparison)</summary>
                    <ExtractionFieldsView rawFields={doc.extractedFields} className="mt-2" />
                  </details>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppPageLayout>
  );
}

function DocumentPreviewArea({ doc }: { doc: Document }) {
  const previewSrc = doc.localObjectUrl ?? doc.previewFixtureUrl;
  const isImage = /\.(png|jpe?g|webp|svg)$/i.test(doc.name) || doc.mimeType.startsWith("image/");
  const isPdf = doc.mimeType === "application/pdf" || /\.pdf$/i.test(doc.name);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border bg-muted/30 p-3">
        {isPdf && previewSrc ? (
          <iframe src={previewSrc} title={`Preview of ${doc.name}`} className="h-full min-h-[320px] w-full rounded-lg" />
        ) : isImage && previewSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewSrc} alt={`Preview of ${doc.name}`} className="max-h-[360px] rounded-lg object-contain" />
        ) : doc.extractedText ? (
          <pre className="max-h-[360px] w-full overflow-auto whitespace-pre-wrap p-4 text-xs" lang="und">
            {doc.extractedText}
          </pre>
        ) : (
          <p className="p-8 text-center text-sm text-muted-foreground">No inline preview for {doc.mimeType}.</p>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {formatBytes(doc.sizeBytes)} · created {formatDateTime(doc.createdAt)} · preview.
      </p>
    </div>
  );
}

type ExtractedValue = string | number | null;
