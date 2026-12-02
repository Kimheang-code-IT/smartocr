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
  Paginated,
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
  removePermanently(ids: Id[]): Promise<void>;
  updateExtraction(
    id: Id,
    fields: Record<string, ExtractedFieldValue>,
    options?: { markReviewed?: boolean },
  ): Promise<Document>;
  /** Global search across all folders (explicitly labelled in the UI). */
  searchAll(term: string, limit?: number): Promise<Document[]>;
}

export interface OcrService {
  start(documentId: Id): Promise<OcrJob>;
  getJob(jobId: Id): Promise<OcrJob>;
  listJobs(): Promise<OcrJob[]>;
  listJobsForDocument(documentId: Id): Promise<OcrJob[]>;
  retry(jobId: Id): Promise<OcrJob>;
}

export interface AssistantService {
  listThreads(): Promise<ChatThread[]>;
  getThread(threadId: Id): Promise<{ thread: ChatThread; messages: ChatMessage[] }>;
  send(input: {
    threadId?: Id | null;
    documentId?: Id | null;
    text: string;
  }): Promise<{ threadId: Id; userMessage: ChatMessage; assistantMessage: ChatMessage }>;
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

export interface PreferencesService {
  get(): Promise<Preferences>;
  set(next: Preferences): Promise<Preferences>;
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
  /** Trashed folders + documents (Archive module). */
  listArchive(): Promise<(Folder | Document)[]>;
  /** Audit trail (most recent first). */
  listAuditLogs(): Promise<AuditLogEntry[]>;
}

/** Everything a screen may call, obtained through `getApi()`. */
export interface Api {
  mode: "mock";
  documents: DocumentRepository;
  ocr: OcrService;
  assistant: AssistantService;
  keys: ApiKeyService;
  auth: AuthService;
  reports: ReportsService;
  preferences: PreferencesService;
  admin: AdminService;
}
