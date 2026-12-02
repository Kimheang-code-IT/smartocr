/**
 * SmartOCR typed domain model.
 *
 * Single source of truth for every business type shown in the UI.
 * All timestamps are UTC ISO strings; all IDs are stable strings.
 * Fixtures seed these records; screens must never declare their own copies.
 */

export type Id = string;
export type ItemKind = "folder" | "file";

export type OcrStatus =
  | "not_processed"
  | "queued"
  | "processing"
  | "needs_review"
  | "completed"
  | "failed";

export type FileSource = "upload" | "demo" | "api";

export type DocumentCategory =
  | "invoice"
  | "receipt"
  | "form"
  | "report"
  | "other";

export type UserRole = "owner" | "member" | "viewer";

export interface User {
  id: Id;
  name: string;
  email: string;
  role: UserRole;
  /** Admin module extras — absent on the minimal session user fixtures. */
  disabled?: boolean;
  lastLoginAt?: string | null;
  position?: string;
}

// ── Administration module (User Management / Roles / Audit) ────────────────

export type PermissionAction =
  | "view"
  | "create"
  | "edit"
  | "delete"
  | "submit"
  | "cancel"
  | "archive";

/** ERPNext-style permission matrix node: role × doctype × action. */
export interface PermissionNode {
  role: string;
  doctype: string;
  actions: PermissionAction[];
}

export interface RoleDefinition {
  id: Id;
  name: string;
  description: string;
  permissions: PermissionNode[];
  /** Demo roles beyond the standard set are marked as not yet editable. */
  system?: boolean;
}

export type AuditSeverity = "info" | "warning" | "critical";

export interface AuditLogEntry {
  id: Id;
  at: string;
  userId: Id;
  userName: string;
  action: string;
  doctype: string;
  details: string;
  severity: AuditSeverity;
}

export interface Session {
  user: User;
  signInAt: string;
  demo: true;
}

export interface Folder {
  id: Id;
  kind: "folder";
  parentId: Id | null;
  name: string;
  ownerId: Id;
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
}

export type ExtractedFieldValue = string | number | null;

export interface Document {
  id: Id;
  kind: "file";
  parentId: Id | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  ownerId: Id;
  source: FileSource;
  category: DocumentCategory;
  ocrStatus: OcrStatus;
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
  pageCount?: number;
  /** Static asset under /public/demo for stable, refresh-safe previews. */
  previewFixtureUrl?: string;
  extractedText?: string;
  /** Raw fixture extraction (never mutated by the user). */
  extractedFields?: Record<string, ExtractedFieldValue>;
  /** User-saved corrections; kept separate from raw extraction. */
  correctedFields?: Record<string, ExtractedFieldValue>;
  notes?: string;
  languages?: string[];
  /** Deterministic simulated outcome for a future OCR run (demo contract). */
  ocrOutcome?: "completed" | "needs_review" | "failed";
  /**
   * In-memory object URL for files uploaded in this session (preview only,
   * never persisted, revoked-ish by GC on refresh — spec §5.5).
   */
  localObjectUrl?: string;
}

export type FileSystemItem = Folder | Document;

export type OcrJob = {
  id: Id;
  documentId: Id;
  status: OcrStatus;
  createdAt: string;
  updatedAt: string;
  attempt: number;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  errorCode?: string;
  errorMessage?: string;
};

export type DocumentTypeFilter =
  | "folder"
  | "pdf"
  | "image"
  | "text"
  | "spreadsheet";

export type FileBrowserQuery = {
  parentId: Id | null;
  search?: string;
  type?: DocumentTypeFilter;
  ownerId?: Id;
  source?: FileSource;
  ocrStatus?: OcrStatus;
  category?: DocumentCategory;
  modifiedFrom?: string;
  modifiedTo?: string;
  sortBy: "name" | "updatedAt" | "sizeBytes" | "category";
  sortDirection: "asc" | "desc";
  page: number;
  pageSize: number;
  includeTrashed?: boolean;
};

export type Paginated<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type ApiKeySummary = {
  id: Id;
  label: string;
  /** Prefix only — the full secret is never returned again after creation. */
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  status: "active" | "revoked";
  scopes: string[];
};

export type ApiKeyCreateResult = {
  summary: ApiKeySummary;
  /** Fake demo token, shown exactly once in the creation dialog. */
  oneTimeSecret: string;
};

export type UsageEvent = {
  id: Id;
  at: string;
  endpoint: string;
  method: "POST" | "GET";
  responseStatus: 200 | 400 | 401 | 404 | 413 | 429;
  latencyMs: number;
  apiKeyId: Id;
};

export type UsageSummary = {
  totalRequests: number;
  okRequests: number;
  errorRequests: number;
  quotaLimit: number;
  quotaUsed: number;
  byDay: { date: string; requests: number; errors: number }[];
  byEndpoint: { endpoint: string; requests: number }[];
  caption: string;
};

export type ChatThread = {
  id: Id;
  title: string;
  createdAt: string;
  updatedAt: string;
  documentId: Id | null;
};

export type ChatMessage = {
  id: Id;
  threadId: Id;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  documentId: Id | null;
  /** Every assistant reply is generated from fixtures and labelled mock. */
  mock: boolean;
};

export type ActivityEvent = {
  id: Id;
  at: string;
  type:
    | "document_uploaded"
    | "folder_created"
    | "ocr_started"
    | "ocr_completed"
    | "ocr_failed"
    | "document_trashed"
    | "document_restored"
    | "extraction_saved"
    | "export_created"
    | "key_created"
    | "key_revoked";
  message: string;
  documentId?: Id;
};

export type Preferences = {
  defaultDocumentsView: "list" | "grid";
  emailNotifications: boolean;
  ocrAutoRunOnUpload: boolean;
  locale: "en" | "km";
  timezone: string;
  showSampleCaptions: boolean;
};

export type ReportRange = {
  from: string;
  to: string;
};

export type ReportData = {
  range: ReportRange;
  totals: {
    documents: number;
    jobsSubmitted: number;
    jobsCompleted: number;
    jobsFailed: number;
    needsReview: number;
    completionRate: number;
    avgProcessingMs: number;
  };
  byDay: { date: string; submitted: number; completed: number; failed: number }[];
  byCategory: { category: DocumentCategory; documents: number }[];
  /** Static fixture processing-time sample, always labelled illustrative. */
  processingTimeSampleMs: number[];
  caption: string;
};

export type DashboardMetrics = {
  totalFiles: number;
  totalFolders: number;
  completedJobs: number;
  needsReview: number;
  failedJobs: number;
  processingNow: number;
  apiRequestsSample: number;
  categoryCounts: { category: DocumentCategory; count: number }[];
  accuracy: { label: "Not evaluated"; detail: string };
};

export type MockApiErrorCode =
  | "not_found"
  | "validation"
  | "duplicate_name"
  | "cycle"
  | "unsupported_type"
  | "too_large"
  | "empty_name"
  | "conflict"
  | "unauthorized"
  | "forbidden"
  | "invalid_credentials"
  | "not_implemented";

export class MockApiError extends Error {
  readonly code: MockApiErrorCode;
  readonly status: number;
  readonly detail?: string;

  constructor(code: MockApiErrorCode, message: string, status = 400, detail?: string) {
    super(message);
    this.name = "MockApiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export type UploadInput = {
  name: string;
  mimeType: string;
  sizeBytes: number;
  parentId: Id | null;
  source: FileSource;
  previewFixtureUrl?: string;
  /** In-memory object URL for files selected in the browser (lost on refresh). */
  objectUrl?: string;
};
