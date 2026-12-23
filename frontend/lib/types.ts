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

/**
 * Platform-level role (SmartOCR staff), separate from the workspace role:
 * workspace owners do NOT get platform access. super_admin can also grant
 * or revoke platform roles; admin can use the portal but not change roles.
 */
export type PlatformRole = "super_admin" | "admin";

export interface User {
  id: Id;
  name: string;
  email: string;
  role: UserRole;
  /** Absent/null for everyone except platform administrators. */
  platformRole?: PlatformRole | null;
  /** Admin module extras — absent on the minimal session user fixtures. */
  disabled?: boolean;
  lastLoginAt?: string | null;
  position?: string;
  /** Profile extras (Settings › Profile). */
  displayName?: string | null;
  phone?: string | null;
  organization?: string | null;
  avatarUrl?: string | null;
  createdAt?: string | null;
  emailVerified?: boolean;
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

/** One changed field of an audit entry (values omitted when sensitive). */
export interface AuditChange {
  field: string;
  from?: string | null;
  to?: string | null;
}

export interface AuditLogEntry {
  id: Id;
  at: string;
  userId: Id;
  userName: string;
  action: string;
  doctype: string;
  details: string;
  severity: AuditSeverity;
  /** Name of the changed record, e.g. a file name or user email. */
  resource?: string;
  /** Field-level changes; the UI falls back to `details` when absent. */
  changes?: AuditChange[];
  /**
   * `platform` = admin-portal actions (only visible in /admin/audit-logs);
   * absent/`workspace` = workspace events (visible to workspace members).
   */
  scope?: "workspace" | "platform";
}

export interface Session {
  user: User;
  signInAt: string;
  /** true = mock/demo sign-in, never a real account. */
  demo: boolean;
  /** Mock mode: id of the session record (for revocation). */
  sessionId?: string;
  /** The open workspace; `user.role` is the role there. */
  workspace?: { id: Id; name: string };
}

/** A workspace the signed-in user belongs to. */
export interface Workspace {
  id: Id;
  name: string;
  role: UserRole;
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
  /** Options the job ran with (the user's document preferences by default). */
  options?: OcrJobOptions;
};

/** What one finished OCR job read. Empty text = that view isn't available. */
export type OcrResult = {
  text: string;
  markdown: string;
  /** Extracted fields as formatted JSON. */
  json: string;
  /** Markdown pipe tables. */
  tables: string;
  /** Engine output before clean-up. */
  raw: string;
  pageCount: number | null;
  durationMs: number;
};

export type OcrJobOptions = {
  language: "auto" | "km" | "en";
  autoDetectLanguage: boolean;
  /** "" = the workspace's primary model. */
  modelId: string;
  outputFormat: "text" | "markdown" | "json";
  preprocess: boolean;
  autoRotate: boolean;
  preserveLayout: boolean;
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
  /** True when no AI model wrote it. */
  mock: boolean;
  /** Something the assistant offers to do; runs only after the user confirms. */
  action?: AssistantAction;
  /** What the answer found, shown as cards under the text. */
  blocks?: AssistantBlock[];
  /** What was checked before answering, and how long it took. */
  thinking?: { steps: string[]; durationMs: number };
  /** Questions to ask next. */
  suggestions?: string[];
  /** The user's own rating of the answer. */
  rating?: "up" | "down" | null;
};

export type AssistantBlock =
  | { type: "documents"; documents: { id: Id; name: string; mimeType: string; status: OcrStatus }[] }
  | { type: "statuses"; statuses: { status: OcrStatus; count: number }[] }
  | { type: "fields"; fields: { label: string; value: string }[] }
  | { type: "excerpt"; text: string }
  | { type: "folder"; id: Id; name: string };

export type AssistantAction = {
  type: "create_folder" | "rename_document" | "run_ocr" | "retry_ocr";
  title: string;
  /** What it affects, as shown to the user. */
  items: string[];
  targetIds: Id[];
  /** New folder or document name. */
  value?: string;
  status: "proposed" | "running" | "done" | "cancelled" | "failed";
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

// Personal preferences: shape, defaults and validation live in one module.
export type { Preferences, PreferencesPatch } from "@/lib/preferences-schema";

// ── Account (self-service settings) ────────────────────────────────────────────────────

/** The signed-in user's own profile (never another user's). */
export type AccountProfile = {
  id: Id;
  name: string;
  displayName: string | null;
  email: string;
  emailVerified: boolean;
  /** New address waiting for verification; the old one stays active until then. */
  pendingEmail: string | null;
  phone: string | null;
  position: string | null;
  organization: string | null;
  /** Small data URL (mock) or short-lived signed URL (backend). */
  avatarUrl: string | null;
  createdAt: string | null;
};

export type ProfileUpdate = {
  name: string;
  displayName: string | null;
  phone: string | null;
  position: string | null;
  organization: string | null;
};

/** A feature the current auth provider may not support yet. */
export type AccountCapability = { available: boolean; reason: string | null };

export type AccountSession = {
  id: Id;
  device: string;
  createdAt: string;
  lastActiveAt: string;
  current: boolean;
};

export type LoginEvent = {
  id: Id;
  at: string;
  device: string;
  success: boolean;
  reason?: string;
};

export type SecurityOverview = {
  emailVerified: boolean;
  pendingEmail: string | null;
  passwordChange: AccountCapability;
  twoFactor: AccountCapability & { enabled: boolean };
  providers: { id: string; name: string; connected: boolean; available: boolean }[];
  sessions: AccountSession[];
  loginHistory: LoginEvent[];
};

/** Proof of a recent password check, required for sensitive changes. */
export type ReauthGrant = { token: string; expiresAt: string };

export type EmailChangeResult = {
  pendingEmail: string;
  /** Mock mode only: the code that would have been emailed. */
  demoCode?: string;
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

// ── Platform administration (admin portal) ──────────────────────────────────────

export type PlatformDailyJobs = { date: string; completed: number; failed: number; pages: number };

export type PlatformOverview = {
  users: { total: number; active: number; suspended: number; admins: number };
  workspaces: number;
  documents: number;
  storageBytes: number;
  ocr: { total: number; completed: number; failed: number; inFlight: number; pages: number };
  apiRequests: number;
  jobsByDay: PlatformDailyJobs[];
};

export type PlatformWorkspace = {
  id: Id;
  name: string;
  owners: { id: Id; name: string; email: string }[];
  memberCount: number;
  plan: string;
  status: "active" | "suspended";
  documents: number;
  storageBytes: number;
  ocrJobs: number;
  createdAt: string;
};

export type PlatformUserUsage = {
  userId: Id;
  name: string;
  email: string;
  documents: number;
  storageBytes: number;
  ocrJobs: number;
  pages: number;
};

export type PlatformUsage = {
  byDay: PlatformDailyJobs[];
  byUser: PlatformUserUsage[];
  totals: { ocrJobs: number; pages: number; apiRequests: number; storageBytes: number };
};

export type PlatformSystemStatus = {
  jobs: { queued: number; processing: number; failed: number; completed: number };
  recentFailures: { jobId: Id; documentName: string; at: string; error: string }[];
  apiErrors: number;
  apiRequests: number;
  /** Health of each service, when the API reports it. */
  services?: { key: string; status: "operational" | "degraded" | "down" | "unknown"; detail: string | null }[];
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
  | "reauth_required"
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
  /** The file itself, sent to the API. */
  file?: File;
  /** In-memory object URL for files selected in the browser (lost on refresh). */
  objectUrl?: string;
};
