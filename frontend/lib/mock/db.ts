import { createOtherWorkspaces, createSeedData, type SeedData } from "@/lib/mock/fixtures";
import { compareNames, fileTypeBucket, stableHash } from "@/lib/formatters";
import { bumpVersion, subscribeData } from "@/lib/api/data-version";
import { active, DEFAULT_WORKSPACE_ID, workspaceKey } from "@/lib/mock/active-workspace";
import { RUNTIME } from "@/lib/config/runtime";
import type {
  ActivityEvent,
  AuditLogEntry,
  ChatMessage,
  ChatThread,
  Document,
  DocumentTypeFilter,
  FileBrowserQuery,
  FileSystemItem,
  Folder,
  Id,
  OcrJob,
  Paginated,
  RoleDefinition,
  User,
} from "@/lib/types";

/**
 * Centralized normalized mock store (spec §12.3).
 *
 * ONE store for the whole app: Documents, OCR jobs, dashboard metrics,
 * reports, assistant context and usage all read from here, and every
 * mutation bumps a version so all subscribed screens refresh.
 * Saved in this browser (localStorage), so work survives a reload. File
 * contents are not saved, only their details.
 */

let data!: SeedData;

// ── Workspaces ─────────────────────────────────────────────────────────────
// `data` holds the open workspace. Accounts and role templates are shared;
// everything in CONTENT_KEYS belongs to one workspace and is parked while
// another one is open.

export { DEFAULT_WORKSPACE_ID, workspaceKey, subscribeData };

const CONTENT_KEYS = [
  "folders", "documents", "jobs", "apiKeys", "usageEvents", "threads", "messages", "activity", "audit",
] as const;
type Content = Pick<SeedData, (typeof CONTENT_KEYS)[number]>;

const emptyContent = (): Content => ({
  folders: [], documents: [], jobs: [], apiKeys: [], usageEvents: [], threads: [], messages: [], activity: [], audit: [],
});
const openContent = (): Content =>
  Object.fromEntries(CONTENT_KEYS.map((key) => [key, data[key]])) as unknown as Content;

const parked = new Map<Id, Content>();

function openWorkspace(id: Id): void {
  if (id === active.id) return;
  parked.set(active.id, openContent());
  Object.assign(data, parked.get(id) ?? emptyContent());
  parked.delete(id);
  active.id = id;
}

export function getActiveWorkspaceId(): Id {
  return active.id;
}

export function setActiveWorkspace(id: Id): void {
  if (id === active.id) return;
  openWorkspace(id);
  notifyDataChanged();
}

/** Runs synchronous work (background OCR steps) inside another workspace. */
export function inWorkspace(id: Id, work: () => void): void {
  const previous = active.id;
  openWorkspace(id);
  try {
    work();
  } finally {
    openWorkspace(previous);
  }
}

export function contentOf(id: Id): Content {
  return id === active.id ? openContent() : (parked.get(id) ?? emptyContent());
}

/** One content list across every workspace (platform administration). */
export function listAll<K extends keyof Content>(key: K): Content[K] {
  return [data, ...parked.values()].flatMap((content) => content[key] as unknown[]) as Content[K];
}

export function notifyDataChanged(): void {
  scheduleSave();
  bumpVersion();
}

// ── Persistence ────────────────────────────────────────────────────────────

/** Change the version when the sample data or its shape changes. */
const STORE_KEY = "smartocr.demo.store.v2";
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function saveNow(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    window.localStorage.setItem(
      STORE_KEY,
      // Object URLs die with the page, so they are never saved.
      JSON.stringify({ activeWorkspaceId: active.id, data, parked: [...parked] }, (key, value: unknown) =>
        key === "localObjectUrl" ? undefined : value,
      ),
    );
  } catch {
    // Storage full or blocked: the data still works until the page closes.
  }
}

const persist = typeof window !== "undefined" && RUNTIME.mode === "mock";

function scheduleSave(): void {
  if (!persist) return;
  saveTimer ??= setTimeout(saveNow, 150);
}

function loadSaved(): boolean {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null") as {
      activeWorkspaceId?: unknown;
      data?: SeedData;
      parked?: [Id, Content][];
    } | null;
    const keys = ["users", "roles", ...CONTENT_KEYS] as const;
    if (!saved?.data || typeof saved.activeWorkspaceId !== "string" || !Array.isArray(saved.parked)) return false;
    if (!keys.every((key) => Array.isArray(saved.data?.[key]))) return false;
    data = saved.data;
    active.id = saved.activeWorkspaceId;
    parked.clear();
    for (const [id, content] of saved.parked) parked.set(id, { ...emptyContent(), ...content });
    return true;
  } catch {
    return false; // unreadable: keep the sample data
  }
}

function loadSamples(): void {
  data = createSeedData();
  parked.clear();
  for (const [id, content] of createOtherWorkspaces()) parked.set(id, content);
}

if (!persist || !loadSaved()) loadSamples();

if (persist) {
  window.addEventListener("pagehide", () => {
    if (saveTimer) saveNow();
  });
  // Another tab saved: show its data, but keep this tab's workspace open.
  window.addEventListener("storage", (event) => {
    if (event.key !== STORE_KEY || !event.newValue) return;
    const open = active.id;
    if (!loadSaved()) return;
    openWorkspace(open);
    bumpVersion();
  });
}

const resetListeners = new Set<() => void>();

/** Lets the mock API re-apply per-user data (saved profiles) after a reset. */
export function onDemoReset(listener: () => void): void {
  resetListeners.add(listener);
}

export function resetDemoData(): void {
  const open = active.id;
  active.id = DEFAULT_WORKSPACE_ID;
  loadSamples();
  openWorkspace(open);
  for (const listener of resetListeners) listener();
  notifyDataChanged();
}

export function getUsers(): User[] {
  return data.users;
}

export function getUserById(id: Id): User | undefined {
  return data.users.find((u) => u.id === id);
}

// ── Folders ────────────────────────────────────────────────────────────────

export function listFolders(): Folder[] {
  return data.folders;
}

export function getFolder(id: Id): Folder | undefined {
  return data.folders.find((f) => f.id === id);
}

export function insertFolder(folder: Folder): void {
  data.folders.push(folder);
  notifyDataChanged();
}

export function removeFolder(id: Id): void {
  data.folders = data.folders.filter((f) => f.id !== id);
}

export function getFolderPath(folderId: Id | null): Folder[] {
  const path: Folder[] = [];
  let current = folderId ? getFolder(folderId) : undefined;
  // Guard against accidental cycles in seed data.
  while (current) {
    path.unshift(current);
    if (!current.parentId) break;
    const parent: Folder | undefined = getFolder(current.parentId);
    if (parent === current || path.includes(parent!)) break;
    current = parent;
  }
  return path;
}

/** True when `candidateId` is `folderId` itself or a descendant of it. */
export function isFolderDescendant(folderId: Id, candidateId: Id): boolean {
  if (folderId === candidateId) return true;
  let current = getFolder(candidateId);
  const seen = new Set<Id>();
  while (current?.parentId) {
    if (seen.has(current.id)) return false; // cycle guard
    seen.add(current.id);
    if (current.parentId === folderId) return true;
    current = getFolder(current.parentId);
  }
  return false;
}

// ── Documents ──────────────────────────────────────────────────────────────

export function listDocuments(): Document[] {
  return data.documents;
}

export function getDocument(id: Id): Document | undefined {
  return data.documents.find((d) => d.id === id);
}

export function insertDocument(doc: Document): void {
  data.documents.push(doc);
  notifyDataChanged();
}

export function mutateDocument(
  id: Id,
  mutate: (doc: Document) => void,
): Document | undefined {
  const doc = getDocument(id);
  if (!doc) return undefined;
  mutate(doc);
  doc.updatedAt = new Date().toISOString();
  notifyDataChanged();
  return doc;
}

export function removeDocument(id: Id): void {
  data.documents = data.documents.filter((d) => d.id !== id);
  data.jobs = data.jobs.filter((j) => j.documentId !== id);
  notifyDataChanged();
}

// ── Jobs ───────────────────────────────────────────────────────────────────

export function listJobs(): OcrJob[] {
  return data.jobs;
}

export function getJob(id: Id): OcrJob | undefined {
  return data.jobs.find((j) => j.id === id);
}

export function getLatestJobForDocument(documentId: Id): OcrJob | undefined {
  return (
    data.jobs
      .filter((j) => j.documentId === documentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? undefined
  );
}

export function insertJob(job: OcrJob): void {
  data.jobs.push(job);
  notifyDataChanged();
}

export function mutateJob(
  id: Id,
  mutate: (job: OcrJob) => void,
): OcrJob | undefined {
  const job = getJob(id);
  if (!job) return undefined;
  mutate(job);
  job.updatedAt = new Date().toISOString();
  notifyDataChanged();
  return job;
}

export function removeJob(id: Id): void {
  data.jobs = data.jobs.filter((j) => j.id !== id);
  notifyDataChanged();
}

// ── API keys / usage ───────────────────────────────────────────────────────

export function listApiKeys() {
  return data.apiKeys;
}

export function insertApiKey(key: SeedData["apiKeys"][number]): void {
  data.apiKeys.push(key);
  notifyDataChanged();
}

export function mutateApiKey(
  id: Id,
  mutate: (key: SeedData["apiKeys"][number]) => void,
): void {
  const key = data.apiKeys.find((k) => k.id === id);
  if (!key) return;
  mutate(key);
  notifyDataChanged();
}

export function listUsageEvents() {
  return data.usageEvents;
}

// ── Chat ───────────────────────────────────────────────────────────────────

export function listThreads(): ChatThread[] {
  return data.threads;
}

export function getThread(id: Id): ChatThread | undefined {
  return data.threads.find((t) => t.id === id);
}

export function insertThread(thread: ChatThread): void {
  data.threads.push(thread);
  notifyDataChanged();
}

export function mutateThread(
  id: Id,
  mutate: (thread: ChatThread) => void,
): void {
  const thread = getThread(id);
  if (!thread) return;
  mutate(thread);
  notifyDataChanged();
}

export function listMessages(threadId: Id): ChatMessage[] {
  return data.messages.filter((m) => m.threadId === threadId);
}

export function insertMessage(message: ChatMessage): void {
  data.messages.push(message);
  notifyDataChanged();
}

// ── Activity ───────────────────────────────────────────────────────────────

export function logActivity(event: Omit<ActivityEvent, "id" | "at">): void {
  data.activity.unshift({
    ...event,
    id: `act-${Date.now()}-${stableHash(event.message) % 10_000}`,
    at: new Date().toISOString(),
  });
  // Keep the demo feed bounded and deterministic.
  data.activity = data.activity.slice(0, 40);
  notifyDataChanged();
}

export function listActivity(): ActivityEvent[] {
  return data.activity;
}

// ── Administration (users / roles / audit / archive) ───────────────────────

/** Archive view lists trashed folders + documents regardless of location. */
export function listTrashedItems(): (Folder | Document)[] {
  return [
    ...data.folders.filter((f) => f.trashedAt),
    ...data.documents.filter((d) => d.trashedAt),
  ];
}

export function listRoles(): RoleDefinition[] {
  return data.roles;
}

export function replaceRole(id: Id, next: RoleDefinition): void {
  data.roles = data.roles.map((r) => (r.id === id ? next : r));
  notifyDataChanged();
}

export function listAudit(): AuditLogEntry[] {
  return data.audit;
}

export function logAudit(
  entry: Omit<AuditLogEntry, "id" | "at"> & { id?: Id; at?: string },
): void {
  data.audit.unshift({
    id: entry.id ?? `audit-${Date.now()}-${stableHash(entry.details) % 10_000}`,
    at: entry.at ?? new Date().toISOString(),
    ...entry,
  });
  // Keep the demo trail bounded like the activity feed.
  data.audit = data.audit.slice(0, 200);
  notifyDataChanged();
}

export function insertUser(user: User): void {
  data.users.push(user);
  notifyDataChanged();
}

export function updateUser(id: Id, mutate: (user: User) => void): User | undefined {
  const user = data.users.find((u) => u.id === id);
  if (!user) return undefined;
  mutate(user);
  notifyDataChanged();
  return user;
}

export function removeUser(id: Id): void {
  data.users = data.users.filter((u) => u.id !== id);
  notifyDataChanged();
}

// ── Preferences ────────────────────────────────────────────────────────────

// Personal preferences are stored per user by the mock account store
// (lib/mock/account-store.ts), not in this shared workspace store.

// ── Query helpers (single implementation shared by every screen) ───────────

function matchesType(
  item: FileSystemItem,
  type: DocumentTypeFilter | undefined,
): boolean {
  if (!type) return true;
  if (type === "folder") return item.kind === "folder";
  if (item.kind !== "file") return false;
  return fileTypeBucket(item) === type;
}

/** Shared browser query: filters + search + sort + pagination in one place. */
export function queryFileSystem(q: FileBrowserQuery): Paginated<FileSystemItem> {
  const all: FileSystemItem[] = [...data.folders, ...data.documents];

  const filtered = all.filter((item) => {
    if (q.includeTrashed) {
      // Trash view lists only explicitly trashed items (children of trashed
      // folders stay hidden to avoid confusing duplicates).
      if (!item.trashedAt) return false;
    } else {
      // Normal browser hides trashed items and children of trashed folders.
      if (item.trashedAt) return false;
      if (
        item.parentId != null &&
        data.folders.some(
          (f) => f.trashedAt && isFolderDescendant(f.id, item.parentId!),
        )
      ) {
        return false;
      }
    }

    if (item.parentId !== q.parentId) return false;
    if (!matchesType(item, q.type)) return false;
    if (q.ocrStatus && (item.kind !== "file" || item.ocrStatus !== q.ocrStatus)) {
      return false;
    }
    if (q.source && (item.kind !== "file" || item.source !== q.source)) {
      return false;
    }
    if (q.ownerId && item.ownerId !== q.ownerId) return false;
    if (
      q.category &&
      (item.kind !== "file" || item.category !== q.category)
    ) {
      return false;
    }
    if (q.modifiedFrom && item.updatedAt < q.modifiedFrom) return false;
    if (q.modifiedTo && item.updatedAt > `${q.modifiedTo}T23:59:59.999Z`) {
      return false;
    }
    if (q.search) {
      const needle = q.search.toLowerCase();
      const haystack =
        item.kind === "file"
          ? `${item.name} ${item.extractedText ?? ""} ${item.category}`
          : item.name;
      if (!haystack.toLowerCase().includes(needle)) return false;
    }
    return true;
  });

  const direction = q.sortDirection === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    // Folders always float to the top in name sorting, like a familiar drive.
    if (q.sortBy === "name" && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    let result: number;
    switch (q.sortBy) {
      case "updatedAt":
        result = a.updatedAt.localeCompare(b.updatedAt);
        break;
      case "sizeBytes": {
        const sizeA = a.kind === "file" ? a.sizeBytes : -1;
        const sizeB = b.kind === "file" ? b.sizeBytes : -1;
        result = sizeA - sizeB;
        break;
      }
      case "category": {
        const catA = a.kind === "file" ? a.category : "";
        const catB = b.kind === "file" ? b.category : "";
        result = compareNames(catA, catB);
        break;
      }
      default:
        result = compareNames(a.name, b.name);
    }
    return result * direction;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(Math.max(1, q.page), totalPages);
  const start = (page - 1) * q.pageSize;
  return {
    items: filtered.slice(start, start + q.pageSize),
    page,
    pageSize: q.pageSize,
    total,
    totalPages,
  };
}
