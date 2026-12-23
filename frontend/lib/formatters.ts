import { ROUTES, UPLOAD_LIMITS } from "@/lib/config/env";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences-schema";
import type { Document, FileSystemItem, Folder, OcrStatus, DocumentTypeFilter } from "@/lib/types";

/** Shared display formatting + status mapping utilities (spec §11). */

export const OCR_STATUS_LABEL: Record<OcrStatus, string> = {
  not_processed: "Not processed",
  queued: "Queued",
  processing: "Processing",
  needs_review: "Needs review",
  completed: "Completed",
  failed: "Failed",
};

export const CATEGORY_LABEL: Record<string, string> = {
  invoice: "Invoice",
  receipt: "Receipt",
  form: "Form",
  report: "Report",
  other: "Other",
};

// ── Region-aware dates (Settings › Language & Region) ─────────────────────

export type RegionFormat = Pick<Preferences["region"], "timezone" | "dateFormat" | "timeFormat" | "numberFormat">;

let region: RegionFormat = {
  timezone: DEFAULT_PREFERENCES.region.timezone,
  dateFormat: DEFAULT_PREFERENCES.region.dateFormat,
  timeFormat: DEFAULT_PREFERENCES.region.timeFormat,
  numberFormat: DEFAULT_PREFERENCES.region.numberFormat,
};

/** Set by the PreferencesProvider from the signed-in user's preferences. */
export function configureRegionFormat(next: RegionFormat): void {
  region = { ...next };
}

export function getRegionFormat(): RegionFormat {
  return region;
}

function dateParts(date: Date, zone: string, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: zone }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function formatDay(date: Date, r: RegionFormat): string {
  const p = dateParts(date, r.timezone, { day: "2-digit", month: "2-digit", year: "numeric" });
  switch (r.dateFormat) {
    case "dd/MM/yyyy":
      return `${p.day}/${p.month}/${p.year}`;
    case "MM/dd/yyyy":
      return `${p.month}/${p.day}/${p.year}`;
    case "yyyy-MM-dd":
      return `${p.year}-${p.month}-${p.day}`;
    default: {
      const short = dateParts(date, r.timezone, { month: "short" }).month;
      return `${p.day} ${short} ${p.year}`;
    }
  }
}

function formatClock(date: Date, r: RegionFormat): string {
  const twelve = r.timeFormat === "12h";
  const p = dateParts(date, r.timezone, { hour: "2-digit", minute: "2-digit", hour12: twelve });
  return twelve ? `${Number(p.hour)}:${p.minute} ${(p.dayPeriod ?? "").toUpperCase()}`.trim() : `${p.hour}:${p.minute}`;
}

function toDate(iso: string | Date): Date | null {
  const date = iso instanceof Date ? iso : new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date in the user's time zone and date format; "—" for invalid input. */
export function formatDate(iso: string): string {
  const date = toDate(iso);
  return date ? formatDay(date, region) : "—";
}

/** Time of day in the user's time zone, 12- or 24-hour. */
export function formatTime(iso: string): string {
  const date = toDate(iso);
  return date ? formatClock(date, region) : "—";
}

/** Date and time; pass `settings` to format with other values (Settings preview). */
export function formatDateTime(iso: string | Date, settings: RegionFormat = region): string {
  const date = toDate(iso);
  return date ? `${formatDay(date, settings)}, ${formatClock(date, settings)}` : "—";
}

/** Number with the user's grouping/decimal marks. */
export function formatCount(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(region.numberFormat, options).format(value);
}

/** Relative time in seconds/days; input must be a UTC ISO string. */
export function formatRelative(iso: string, nowMs = Date.now()): string {
  const diffMs = nowMs - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (Math.abs(minutes) < 1) return "just now";
  if (Math.abs(minutes) < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 31) return `${days} d ago`;
  return formatDate(iso);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

export function fileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : "";
}

/** Whether OCR can read this file type. */
export function canRunOcr(file: { name: string }): boolean {
  return (UPLOAD_LIMITS.acceptedExtensions as readonly string[]).includes(fileExtension(file.name));
}

/** Source file-type bucket for icons/filters (distinct from OCR category). */
export function fileTypeBucket(
  doc: Pick<Document, "mimeType" | "name">,
): Exclude<DocumentTypeFilter, "folder"> {
  const mime = doc.mimeType;
  if (/\.(xlsx|xlsm|xls|ods|tsv)$/i.test(doc.name)) return "spreadsheet";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime === "text/csv") return "spreadsheet";
  if (mime.startsWith("text/")) return "text";
  const ext = fileExtension(doc.name);
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "webp", "svg"].includes(ext)) return "image";
  if (ext === "csv") return "spreadsheet";
  return "text";
}

export function isFolder(item: FileSystemItem): item is Folder {
  return item.kind === "folder";
}

export function isDocument(item: FileSystemItem): item is Document {
  return item.kind === "file";
}

export function itemHref(item: FileSystemItem): string {
  if (isFolder(item)) {
    return `${ROUTES.documents}?folderId=${item.id}`;
  }
  return ROUTES.documentDetail(item.id);
}

/** Stable deterministic string hash for simulated outcome/duration decisions. */
export function stableHash(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** Locale-aware name comparison that keeps Khmer/Unicode names stable. */
export function compareNames(a: string, b: string): number {
  try {
    return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
  } catch {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell ?? "";
          const text = String(value);
          return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(","),
    )
    .join("\n");
}

export function downloadTextFile(
  filename: string,
  content: string,
  mime = "text/plain",
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
