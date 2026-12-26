import type { AdminInvoice, Invoice, Payment, PaymentMethod, PaymentMethodType, SubscribeInput, Subscription } from "@/lib/billing";
import type { ApiMode } from "@/lib/config/runtime";
import type {
  ActivityEvent,
  ApiKeyCreateResult,
  ApiKeySummary,
  AuditLogEntry,
  ChatMessage,
  ChatThread,
  DashboardMetrics,
  Document,
  ExtractedFieldValue,
  FileBrowserQuery,
  FileSystemItem,
  Folder,
  Id,
  OcrJob,
  OcrJobOptions,
  OcrResult,
  AccountProfile,
  ProfileUpdate,
  SecurityOverview,
  ReauthGrant,
  EmailChangeResult,
  PreferencesPatch,
  Paginated,
  PlatformOverview,
  PlatformRole,
  PlatformSystemStatus,
  PlatformUsage,
  PlatformWorkspace,
  Preferences,
  ReportData,
  ReportRange,
  RoleDefinition,
  Session,
  UploadInput,
  UsageEvent,
  UsageSummary,
  User,
  UserRole,
  Workspace,
} from "@/lib/types";

/**
 * Transport-agnostic service contracts (spec §12.2).
 *
 * Screens depend only on these interfaces. Today they are implemented by the
 * mock adapter; the future FastAPI implementation (`http-adapter.ts`) will
 * replace it without rewriting screens.
 */

export interface DocumentRepository {
  list(query: FileBrowserQuery): Promise<Paginated<FileSystemItem>>;
  get(id: Id): Promise<FileSystemItem>;
  getPath(folderId: Id | null): Promise<Folder[]>;
  /** Full folder list for pickers/trees (excludes trashed folders). */
  listAllFolders(): Promise<Folder[]>;
  createFolder(parentId: Id | null, name: string): Promise<Folder>;
  upload(input: UploadInput): Promise<Document>;
  rename(id: Id, name: string): Promise<void>;
  move(ids: Id[], targetFolderId: Id | null): Promise<void>;
  copy(id: Id, targetFolderId: Id | null): Promise<FileSystemItem>;
  trash(ids: Id[]): Promise<void>;
  restore(ids: Id[]): Promise<void>;
  /** A folder goes with everything inside it. */
  removePermanently(ids: Id[]): Promise<void>;
  /** Deletes everything in the trash for good. */
  emptyTrash(): Promise<void>;
  updateExtraction(
    id: Id,
    fields: Record<string, ExtractedFieldValue>,
    options?: { markReviewed?: boolean },
  ): Promise<Document>;
  /** Global search across all folders (explicitly labelled in the UI). */
  searchAll(term: string, limit?: number): Promise<Document[]>;
}

export interface OcrService {
  /**
   * Without `options` the server applies the caller's saved document
   * preferences (Settings › Document Preferences).
   */
  start(documentId: Id, options?: Partial<OcrJobOptions>): Promise<OcrJob>;
  getJob(jobId: Id): Promise<OcrJob>;
  listJobs(): Promise<OcrJob[]>;
  listJobsForDocument(documentId: Id): Promise<OcrJob[]>;
  retry(jobId: Id): Promise<OcrJob>;
  /** What a finished job read; 409 while it is still running. */
  getResult(jobId: Id): Promise<OcrResult>;
}

export interface AssistantService {
  listThreads(): Promise<ChatThread[]>;
  getThread(threadId: Id): Promise<{ thread: ChatThread; messages: ChatMessage[] }>;
  send(input: {
    threadId?: Id | null;
    documentId?: Id | null;
    text: string;
    /** Cancels the question; nothing is saved if no answer was written yet. */
    signal?: AbortSignal;
  }): Promise<{ threadId: Id; userMessage: ChatMessage; assistantMessage: ChatMessage }>;
  /** Runs the action a message proposed; the result is added to the thread. */
  runAction(messageId: Id): Promise<void>;
  cancelAction(messageId: Id): Promise<void>;
  /** Rates an answer; null takes the rating back. */
  rateMessage(messageId: Id, rating: "up" | "down" | null): Promise<void>;
}

export interface ApiKeyService {
  list(): Promise<ApiKeySummary[]>;
  create(label: string): Promise<ApiKeyCreateResult>;
  revoke(id: Id): Promise<void>;
  rotate(id: Id): Promise<ApiKeyCreateResult>;
}

export interface AuthService {
  getSession(): Promise<Session | null>;
  /** Demo workspace members (shown in filters/owner columns). */
  listUsers(): Promise<User[]>;
  login(input: { email: string; password: string }): Promise<Session>;
  signup(input: { name: string; email: string; password: string }): Promise<Session>;
  logout(): Promise<void>;
  /** Sends a 6-digit code to the address. `demoCode` only exists in the preview, where no email can be sent. */
  requestPasswordReset(email: string): Promise<{ demoCode?: string }>;
  /** Changes the password with that code and ends every session of the account. */
  resetPassword(input: { email: string; code: string; newPassword: string }): Promise<void>;
}

export interface WorkspaceService {
  /** Workspaces the signed-in user belongs to. */
  list(): Promise<Workspace[]>;
  /** The creator becomes its owner. Doesn't open it. */
  create(name: string): Promise<Workspace>;
  /** Opens a workspace for this user; 404 unless they belong to it. */
  switchTo(id: Id): Promise<void>;
}

export interface ReportsService {
  getReport(range: ReportRange): Promise<ReportData>;
  getDashboard(): Promise<DashboardMetrics>;
  getUsage(range?: ReportRange): Promise<UsageSummary>;
  /** Recent demo activity feed (dashboard + header notifications). */
  listActivity(limit?: number): Promise<ActivityEvent[]>;
  /** Recent simulated usage events (developer console table). */
  listUsageEvents(limit?: number): Promise<UsageEvent[]>;
}

export interface BillingService {
  /** Invoices of the open workspace, newest first. */
  listInvoices(): Promise<Invoice[]>;
  /** Plan and limits of the open workspace. */
  getSubscription(): Promise<Subscription>;
  /** Owners only, while the workspace has no paid plan. With a `redirectUrl`, the user pays on the provider's page. */
  subscribe(input: SubscribeInput): Promise<{ redirectUrl: string | null }>;
  /** Owners only; the default one first. */
  listPaymentMethods(): Promise<PaymentMethod[]>;
  /** Starts adding one. With a `redirectUrl`, the provider's page asks for the details. */
  addPaymentMethod(type: PaymentMethodType): Promise<{ redirectUrl: string | null }>;
  setDefaultPaymentMethod(id: Id): Promise<void>;
  /** Another one becomes the default when the default is removed. */
  removePaymentMethod(id: Id): Promise<void>;
}

/** The signed-in user's own preferences (401 when signed out). */
export interface PreferencesService {
  /** Defaults when nothing has been saved yet. */
  get(): Promise<Preferences>;
  /** Partial update; unrelated fields are kept. Invalid fields → 422, nothing saved. */
  update(patch: PreferencesPatch): Promise<Preferences>;
}

/**
 * Self-service account endpoints. Every call acts on the signed-in user
 * only — there is no user id parameter to tamper with. Calls marked
 * `reauth` need a fresh grant from `reauthenticate` (401 reauth_required).
 */
export interface AccountService {
  getProfile(): Promise<AccountProfile>;
  updateProfile(input: ProfileUpdate): Promise<AccountProfile>;
  /** PNG/JPEG/WebP, already resized by the client; the server re-validates. */
  setAvatar(dataUrl: string): Promise<AccountProfile>;
  removeAvatar(): Promise<AccountProfile>;
  reauthenticate(password: string): Promise<ReauthGrant>;
  /** reauth. The current address stays active until the new one is verified. */
  requestEmailChange(email: string, reauthToken: string): Promise<EmailChangeResult>;
  confirmEmailChange(code: string): Promise<AccountProfile>;
  cancelEmailChange(): Promise<AccountProfile>;
  getSecurity(): Promise<SecurityOverview>;
  /** reauth. 501 until the auth provider supports it. */
  changePassword(input: { currentPassword: string; newPassword: string }, reauthToken: string): Promise<void>;
  revokeSession(sessionId: Id): Promise<void>;
  /** reauth. */
  revokeOtherSessions(reauthToken: string): Promise<{ revoked: number }>;
  /** JSON export of the user's own data (no passwords, keys or other users' data). */
  exportData(): Promise<Record<string, unknown>>;
  /** reauth. Finished OCR jobs on documents the user owns. */
  clearOcrHistory(reauthToken: string): Promise<{ removed: number }>;
  /** reauth. Documents the user owns; other members' documents are untouched. */
  deleteOwnDocuments(reauthToken: string): Promise<{ removed: number }>;
  /** reauth + typed email confirmation. */
  deleteAccount(input: { confirmEmail: string }, reauthToken: string): Promise<void>;
}

export interface AdminService {
  /** Workspace users for User Management (full records incl. extras). */
  listUsers(): Promise<User[]>;
  /** ERPNext-style "New User" invite — no password is handled in demo. */
  inviteUser(input: { name: string; email: string; role: UserRole; position?: string }): Promise<User>;
  updateRole(userId: Id, role: UserRole): Promise<void>;
  setDisabled(userId: Id, disabled: boolean): Promise<void>;
  removeUser(userId: Id): Promise<void>;
  listRoles(): Promise<RoleDefinition[]>;
  updateRolePermissions(roleId: Id, permissions: RoleDefinition["permissions"]): Promise<RoleDefinition>;
  /** Audit trail (most recent first). */
  listAuditLogs(): Promise<AuditLogEntry[]>;
}

/**
 * Platform administration (admin portal). Every call requires a signed-in
 * platform administrator: 401 without a session, 403 for everyone else —
 * including workspace owners. The real FastAPI routes must enforce the same.
 */
export interface PlatformService {
  getOverview(): Promise<PlatformOverview>;
  listUsers(): Promise<User[]>;
  updateUser(userId: Id, input: { name: string; position?: string }): Promise<User>;
  setUserSuspended(userId: Id, suspended: boolean): Promise<void>;
  /** super_admin only; `null` removes platform access. */
  setPlatformRole(userId: Id, role: PlatformRole | null): Promise<void>;
  listWorkspaces(): Promise<PlatformWorkspace[]>;
  listSubscriptions(): Promise<Subscription[]>;
  /** Newest first. */
  listPayments(): Promise<Payment[]>;
  /** Newest first. */
  listInvoices(): Promise<AdminInvoice[]>;
  getUsage(days: number): Promise<PlatformUsage>;
  getSystemStatus(): Promise<PlatformSystemStatus>;
  listAuditLogs(): Promise<AuditLogEntry[]>;
}

/** Everything a screen may call, obtained through `getApi()`. */
export interface Api {
  mode: ApiMode;
  documents: DocumentRepository;
  ocr: OcrService;
  assistant: AssistantService;
  keys: ApiKeyService;
  auth: AuthService;
  workspaces: WorkspaceService;
  reports: ReportsService;
  billing: BillingService;
  preferences: PreferencesService;
  account: AccountService;
  admin: AdminService;
  platform: PlatformService;
}
