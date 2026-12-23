import { getApi } from "@/lib/api/api-client";
import { remember } from "@/lib/api/cached-api";
import type { Document, OcrJob } from "@/lib/types";

export type JobRow = OcrJob & {
  /** Missing when the document was deleted for good. */
  document?: Document;
};

/** Every OCR job of the open workspace with its document, newest first. Shared by Home, Requests and OCR jobs. */
export const listJobRows = (): Promise<JobRow[]> => remember("jobRows", loadJobRows, 30_000);

async function loadJobRows(): Promise<JobRow[]> {
  const api = getApi();
  const jobs = await api.ocr.listJobs();
  const entries = await Promise.all(
    [...new Set(jobs.map((job) => job.documentId))].map(async (id) => {
      const item = await api.documents.get(id).catch(() => null);
      return [id, item?.kind === "file" ? item : undefined] as const;
    }),
  );
  const documents = new Map(entries);
  return jobs
    .map((job) => ({ ...job, document: documents.get(job.documentId) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
