"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { HugeiconsIcon } from "@hugeicons/react";
import { Download01Icon, ComputerTerminalIcon, PlayIcon, RoboticIcon, Alert02Icon, File02Icon } from "@hugeicons/core-free-icons";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { ErrorState } from "@/components/shared/states";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { CATEGORY_LABEL, formatBytes, formatDateTime, formatRelative } from "@/lib/formatters";
import { useAssistant } from "@/components/assistant/assistant-context";
import { downloadDocument } from "@/features/documents/item-menu";
import { ExtractionFieldsView } from "@/features/documents/extraction-fields-view";
import type { Document } from "@/lib/types";

/**
 * DocumentPreview sheet (spec §3.1/§5.4): browser-safe preview (PDF/image/
 * text), metadata, OCR status/job info and quick actions. Unsupported
 * previews show the file card + Download — never a broken viewer.
 */
export function DocumentPreviewSheet({
  documentId,
  onOpenChange,
}: {
  documentId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const version = useDataVersion();
  const { openAssistant } = useAssistant();
  const query = useMockQuery(
    () => (documentId ? getApi().documents.get(documentId) : Promise.resolve(null)),
    [documentId, version],
  );
  const open = !!documentId;

  const runOcr = async (doc: Document) => {
    try {
      await getApi().ocr.start(doc.id);
      toast.success(`OCR queued for "${doc.name}"`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start OCR.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col gap-0 overflow-y-auto p-0 sm:max-w-md md:w-[460px]">
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle className="flex min-w-0 items-center gap-2 text-sm">
            {query.data && query.data.kind === "file" ? (
              <>
                <FileTypeIcon mimeType={query.data.mimeType} name={query.data.name} className="size-4 shrink-0" />
                <span className="truncate" lang="und">
                  {query.data.name}
                </span>
              </>
            ) : (
              "Document preview"
            )}
          </SheetTitle>
          <SheetDescription className="sr-only">Document preview and metadata</SheetDescription>
        </SheetHeader>

        {query.loading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : query.error ? (
          <div className="p-4">
            <ErrorState message={query.error} />
          </div>
        ) : query.data && query.data.kind === "file" ? (
          <DocumentPreviewBody
            doc={query.data}
            onRunOcr={() => void runOcr(query.data as Document)}
          />
        ) : null}

        <div className="border-t p-3">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => documentId && openAssistant({ documentId, documentName: (query.data as Document)?.name })}
            >
              <HugeiconsIcon icon={RoboticIcon} strokeWidth={2} className="size-4" />
              Ask AI
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={
                query.data && query.data.kind === "file" ? (
                  <Link href={`${ROUTES.ocr}?documentId=${query.data.id}`} />
                ) : (
                  <span />
                )
              }
            >
              <HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} className="size-4" />
              OCR Workspace
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DocumentPreviewBody({ doc, onRunOcr }: { doc: Document; onRunOcr: () => void }) {
  const version = useDataVersion();
  const jobs = useMockQuery(() => getApi().ocr.listJobsForDocument(doc.id), [version, doc.id]);
  const latestJob = (jobs.data ?? [])[0];
  const previewSrc = doc.localObjectUrl ?? doc.previewFixtureUrl;
  const isImage = /\.(png|jpe?g|webp|svg)$/i.test(doc.name) || doc.mimeType.startsWith("image/");
  const isPdf = doc.mimeType === "application/pdf" || /\.pdf$/i.test(doc.name);

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      {/* Preview area */}
      <div className="flex items-center justify-center rounded-xl border bg-muted/30 p-2">
        {isPdf ? (
          previewSrc ? (
            <iframe
              src={previewSrc}
              title={`Preview of ${doc.name}`}
              className="h-72 w-full rounded-lg"
            />
          ) : null
        ) : isImage ? (
          previewSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewSrc} alt={`Preview of ${doc.name}`} className="max-h-72 rounded-lg object-contain" />
          ) : null
        ) : doc.extractedText ? (
          <pre className="max-h-72 w-full overflow-auto whitespace-pre-wrap p-3 text-xs" lang="und">
            {doc.extractedText}
          </pre>
        ) : (
          <div className="flex flex-col items-center gap-2 p-6 text-center">
            <HugeiconsIcon icon={File02Icon} strokeWidth={2} className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No inline preview available</p>
            <p className="text-xs text-muted-foreground">
              {doc.mimeType} files render as metadata + download in the demo.
            </p>
          </div>
        )}
      </div>

      {/* Status + job info */}
      <div className="flex flex-wrap items-center gap-2">
        <DocumentStatusBadge status={doc.ocrStatus} />
        <Badge variant="outline" className="font-normal">
          {CATEGORY_LABEL[doc.category] ?? doc.category}
        </Badge>
        {doc.source === "upload" ? <Badge variant="secondary" className="font-normal">Uploaded this session</Badge> : null}
      </div>
      {latestJob?.errorMessage ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="mt-0.5 size-3.5 shrink-0" />
          <div>
            <p className="font-medium">Last OCR attempt failed</p>
            <p>{latestJob.errorMessage}</p>
          </div>
        </div>
      ) : null}

      {/* Metadata */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Size</dt>
          <dd>{formatBytes(doc.sizeBytes)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Type</dt>
          <dd>{doc.mimeType}</dd>
        </div>
        {doc.pageCount ? (
          <div>
            <dt className="text-muted-foreground">Pages</dt>
            <dd>{doc.pageCount}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted-foreground">Created</dt>
          <dd>{formatDateTime(doc.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Modified</dt>
          <dd title={formatDateTime(doc.updatedAt)}>{formatRelative(doc.updatedAt)}</dd>
        </div>
        {doc.languages?.length ? (
          <div>
            <dt className="text-muted-foreground">Languages</dt>
            <dd>{doc.languages.join(", ")}</dd>
          </div>
        ) : null}
      </dl>

      <Separator />

      {/* Extracted fields */}
      <div>
        <h3 className="mb-2 text-sm font-medium">Extracted fields</h3>
        <ExtractionFieldsView rawFields={doc.extractedFields} correctedFields={doc.correctedFields} />
      </div>

      {doc.extractedText ? (
        <div>
          <h3 className="mb-2 text-sm font-medium">Extracted text</h3>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-muted/40 p-3 text-xs" lang="und">
            {doc.extractedText}
          </pre>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={onRunOcr} disabled={["queued", "processing"].includes(doc.ocrStatus)}>
          <HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-4" />
          {doc.ocrStatus === "not_processed" ? "Run OCR" : "Re-run OCR"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void downloadDocument(doc)}>
          <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-4" />
          Download
        </Button>
      </div>
    </div>
  );
}
