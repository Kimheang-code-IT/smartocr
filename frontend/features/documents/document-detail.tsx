"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  PlayIcon,
  ComputerTerminalIcon,
  Download01Icon,
  RoboticIcon,
  File02Icon,
} from "@hugeicons/core-free-icons";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { CATEGORY_LABEL, formatBytes, formatDateTime, formatDuration, OCR_STATUS_LABEL } from "@/lib/formatters";
import { useAssistant } from "@/components/assistant/assistant-context";
import { downloadDocument } from "@/features/documents/item-menu";
import { ExtractionFieldsView } from "@/features/documents/extraction-fields-view";
import { toCsv, downloadTextFile } from "@/lib/formatters";

/**
 * Document detail page (spec §5.4): breadcrumb `My Documents > Folder >
 * file.pdf`, preview, metadata, OCR status/job history, extracted fields
 * (raw vs corrected) and JSON/CSV exports.
 */
export function DocumentDetail({ documentId }: { documentId: string }) {
  const router = useRouter();
  const version = useDataVersion();
  const { openAssistant } = useAssistant();
  const itemQuery = useMockQuery(() => getApi().documents.get(documentId), [documentId, version]);
  const pathQuery = useMockQuery(() => getApi().documents.getPath(null), [version]);
  const jobsQuery = useMockQuery(
    () => (itemQuery.data && itemQuery.data.kind === "file" ? getApi().ocr.listJobsForDocument(documentId) : Promise.resolve([])),
    [documentId, version],
  );

  const doc = itemQuery.data && itemQuery.data.kind === "file" ? itemQuery.data : null;

  const runOcr = async () => {
    try {
      await getApi().ocr.start(documentId);
      toast.success(`OCR queued for "${doc?.name}"`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start OCR.");
    }
  };

  const exportJson = () => {
    if (!doc) return;
    const payload = {
      document: {
        id: doc.id,
        name: doc.name,
        category: doc.category,
        ocrStatus: doc.ocrStatus,
        extractedFields: doc.extractedFields ?? {},
        correctedFields: doc.correctedFields ?? {},
        extractedText: doc.extractedText,
      },
      demo: true,
      exportedAt: new Date().toISOString(),
    };
    downloadTextFile(`${doc.name.replace(/\.[^.]+$/, "")}-ocr-demo.json`, JSON.stringify(payload, null, 2), "application/json");
    toast.success("JSON export downloaded (demo)");
  };

  const exportCsv = () => {
    if (!doc) return;
    const rows: (string | number | null)[][] = [["field", "extracted", "corrected"]];
    for (const [key, value] of Object.entries(doc.extractedFields ?? {})) {
      rows.push([key, value === null || value === undefined ? "" : String(value), String(doc.correctedFields?.[key] ?? "")]);
    }
    downloadTextFile(`${doc.name.replace(/\.[^.]+$/, "")}-ocr-demo.csv`, toCsv(rows), "text/csv");
    toast.success("CSV export downloaded (demo)");
  };

  if (itemQuery.loading) return <LoadingState label="Loading document…" />;
  if (itemQuery.error) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorState
          message={itemQuery.error}
          action={
            <Button variant="outline" size="sm" render={<Link href={ROUTES.documents} />}>
              Back to My Documents
            </Button>
          }
        />
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorState
          message="Folders open in the Documents browser rather than a detail page."
          action={
            <Button variant="outline" size="sm" render={<Link href={ROUTES.documents} />}>
              Open Documents
            </Button>
          }
        />
      </div>
    );
  }

  const parentName = pathQuery.data?.find((f) => f.id === doc.parentId)?.name;
  const previewSrc = doc.localObjectUrl ?? doc.previewFixtureUrl;
  const isImage = /\.(png|jpe?g|webp|svg)$/i.test(doc.name) || doc.mimeType.startsWith("image/");
  const isPdf = doc.mimeType === "application/pdf" || /\.pdf$/i.test(doc.name);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Back"
          onClick={() => router.push(doc.parentId ? `${ROUTES.documents}?folderId=${doc.parentId}` : ROUTES.documents)}
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" />
        </Button>
        <nav className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link href={ROUTES.documents} className="rounded-md px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            My Documents
          </Link>
          {parentName ? (
            <>
              <span>/</span>
              <Link
                href={`${ROUTES.documents}?folderId=${doc.parentId}`}
                className="max-w-[200px] truncate rounded-md px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                lang="und"
              >
                {parentName}
              </Link>
            </>
          ) : null}
          <span>/</span>
          <span className="truncate font-medium text-foreground" lang="und" title={doc.name}>
            {doc.name}
          </span>
        </nav>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Preview column */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-center rounded-xl border bg-muted/30 p-3">
            {isPdf && previewSrc ? (
              <iframe src={previewSrc} title={`Preview of ${doc.name}`} className="h-[420px] w-full rounded-lg" />
            ) : isImage && previewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewSrc} alt={`Preview of ${doc.name}`} className="max-h-[420px] rounded-lg object-contain" />
            ) : doc.extractedText ? (
              <pre className="max-h-[420px] w-full overflow-auto whitespace-pre-wrap p-4 text-xs" lang="und">
                {doc.extractedText}
              </pre>
            ) : (
              <div className="flex flex-col items-center gap-2 p-10 text-center">
                <HugeiconsIcon icon={File02Icon} strokeWidth={2} className="size-8 text-muted-foreground" />
                <p className="text-sm font-medium">No inline preview available</p>
                <p className="text-xs text-muted-foreground">Use Download to open this file outside the demo.</p>
              </div>
            )}
          </div>

          <section>
            <h2 className="mb-2 text-sm font-medium">Extracted fields</h2>
            <ExtractionFieldsView rawFields={doc.extractedFields} correctedFields={doc.correctedFields} />
          </section>

          {doc.extractedText ? (
            <section>
              <h2 className="mb-2 text-sm font-medium">Extracted text</h2>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-muted/40 p-3 text-xs" lang="und">
                {doc.extractedText}
              </pre>
            </section>
          ) : null}
        </div>

        {/* Info column */}
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border p-4">
            <div className="flex items-start gap-2">
              <FileTypeIcon mimeType={doc.mimeType} name={doc.name} className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <h1 className="break-all text-sm font-medium leading-snug" lang="und">
                  {doc.name}
                </h1>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <DocumentStatusBadge status={doc.ocrStatus} />
                  <Badge variant="outline" className="font-normal">
                    {CATEGORY_LABEL[doc.category] ?? doc.category}
                  </Badge>
                </div>
              </div>
            </div>

            <Separator className="my-3" />

            <dl className="grid gap-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Size</dt>
                <dd>{formatBytes(doc.sizeBytes)}</dd>
              </div>
              {doc.pageCount ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Pages</dt>
                  <dd>{doc.pageCount}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Source</dt>
                <dd className="capitalize">{doc.source}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Created</dt>
                <dd>{formatDateTime(doc.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Modified</dt>
                <dd>{formatDateTime(doc.updatedAt)}</dd>
              </div>
              {doc.languages?.length ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Languages</dt>
                  <dd>{doc.languages.join(", ")}</dd>
                </div>
              ) : null}
            </dl>

            <Separator className="my-3" />

            <div className="grid gap-2">
              <Button size="sm" onClick={() => void runOcr()} disabled={["queued", "processing"].includes(doc.ocrStatus)}>
                <HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-4" />
                {doc.ocrStatus === "not_processed" ? "Run OCR" : "Re-run OCR"}
              </Button>
              <Button size="sm" variant="outline" render={<Link href={`${ROUTES.ocr}?documentId=${doc.id}`} />}>
                <HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} className="size-4" />
                Open in OCR Workspace
              </Button>
              <Button size="sm" variant="outline" onClick={() => openAssistant({ documentId: doc.id, documentName: doc.name })}>
                <HugeiconsIcon icon={RoboticIcon} strokeWidth={2} className="size-4" />
                Ask AI about this
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => void downloadDocument(doc)}>
                  <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-4" />
                  Download
                </Button>
                <Button size="sm" variant="outline" onClick={exportJson} disabled={!doc.extractedFields}>
                  Export JSON
                </Button>
              </div>
              <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!doc.extractedFields}>
                Export CSV
              </Button>
            </div>
          </div>

          <div className="rounded-xl border">
            <h2 className="border-b px-4 py-2.5 text-sm font-medium">OCR job history</h2>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Job</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Attempt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(jobsQuery.data ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="py-6 text-center text-xs text-muted-foreground">
                      No OCR jobs yet — run OCR to create one.
                    </TableCell>
                  </TableRow>
                ) : (
                  (jobsQuery.data ?? []).map((job) => (
                    <TableRow key={job.id}>
                      <TableCell>
                        <p className="font-mono text-[11px]">{job.id}</p>
                        <p className="text-[11px] text-muted-foreground">{formatDateTime(job.createdAt)}</p>
                        {job.errorMessage ? (
                          <p className="mt-0.5 max-w-[220px] text-[11px] text-red-600 dark:text-red-400">{job.errorMessage}</p>
                        ) : null}
                        {job.durationMs ? (
                          <p className="text-[11px] text-muted-foreground">Took {formatDuration(job.durationMs)}</p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <DocumentStatusBadge status={job.status} className="text-[10px]" />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{job.attempt}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <p className="text-xs text-muted-foreground">
            Status meaning: {Object.values(OCR_STATUS_LABEL).join(" · ")}. Statuses are managed by the processing service.
          </p>
        </div>
      </div>
    </div>
  );
}
