import { DOCUMENT_EXTENSIONS, UPLOAD_LIMITS, MOCK_CONFIG } from "@/lib/config/env";
import {
  compareNames,
  canRunOcr, fileExtension,
  stableHash,
} from "@/lib/formatters";
import * as db from "@/lib/mock/db";
import { deviceLabel, readAccount, recordLogin, updateAccount } from "@/lib/mock/account-store";
import { OWNER_USER } from "@/lib/mock/fixtures";
import * as ws from "@/lib/mock/workspaces";
import {
  applyAccountOverlays,
  applyRetention,
  createMockAccountService,
  createMockPreferencesService,
  EMAIL_CODE_TTL_MS,
  loadPreferences,
  sixDigitCode,
} from "@/lib/api/adapters/mock-account";
import { createMockAssistant } from "@/lib/api/adapters/mock-assistant";
import { sampleResult } from "@/lib/mock/ocr-samples";
import { readEnabledModels, resolveJobOptions } from "@/lib/ocr-options";
import { normalizePreferences } from "@/lib/preferences-schema";
import {
  isPlatformAdmin,
  memberActionDenial,
  platformActionDenial,
  platformRoleLabel,
  type MemberAction,
  type PlatformAction,
} from "@/lib/permissions";
import type { Api, ApiKeyService, AdminService, AuthService, DocumentRepository, OcrService, PlatformService, ReportsService, WorkspaceService } from "@/lib/api/contracts";
import {
  MockApiError,
  type ActivityEvent,
  type ApiKeyCreateResult,
  type AuditLogEntry,
  type Document,
  type DocumentCategory,
  type ExtractedFieldValue,
  type FileSystemItem,
  type Folder,
  type Id,
  type OcrJob,
  type OcrJobOptions,
  type Paginated,
  type PlatformDailyJobs,
  type PlatformWorkspace,
  type ReportData,
  type RoleDefinition,
  type Session,
  type User,
  type UsageEvent,
} from "@/lib/types";

/**
 * The single mock API adapter (spec §12). Every screen calls services from
 * here — never fixtures directly, never page-level seed data. All delays are
 * fixed; failures are explicit, never random (unless the debug flag is set).
 */

function delay(ms: number = MOCK_CONFIG.latencyMs): Promise<void> {
  if (MOCK_CONFIG.simulateFailures && stableHash(`${Date.now()}`) % 20 === 0) {
    return Promise.reject(
      new MockApiError("conflict", "The service is temporarily unavailable. Try again.", 503),
    );
  }
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function requireDocument(id: Id): Document {
  const doc = db.getDocument(id);
  if (!doc) {
    throw new MockApiError("not_found", `Document "${id}" was not found.`, 404);
  }
  return doc;
}

function requireFolder(id: Id | null): Folder | null {
  if (id == null) return null;
  const folder = db.getFolder(id);
  if (!folder) {
    throw new MockApiError("not_found", `Folder "${id}" was not found.`, 404);
  }
  return folder;
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): Id {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replaceAll("-", "").slice(0, 10)
      : `${Date.now() % 1_000_000}`;
  return `${prefix}-${random}`;
}

function assertFolderNameAvailable(parentId: Id | null, name: string): void {
  const siblings = db.listFolders().filter((f) => f.parentId === parentId && !f.trashedAt);
  if (siblings.some((f) => compareNames(f.name, name) === 0)) {
    throw new MockApiError(
      "duplicate_name",
      `A folder named "${name}" already exists here. Choose a different name.`,
      409,
    );
  }
}

// ── Documents ──────────────────────────────────────────────────────────────

const documentRepository: DocumentRepository = {
  async list(query) {
    await delay();
    return db.queryFileSystem(query);
  },
  async get(id) {
    await delay();
    const item: FileSystemItem | undefined = db.getFolder(id) ?? db.getDocument(id);
    if (!item) {
      throw new MockApiError("not_found", `Item "${id}" was not found.`, 404);
    }
    return item;
  },
  async getPath(folderId) {
    await delay();
    return db.getFolderPath(folderId);
  },
  async listAllFolders() {
    await delay();
    return JSON.parse(JSON.stringify(db.listFolders().filter((f) => !f.trashedAt))) as Folder[];
  },
  async createFolder(parentId, name) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmed = name.trim();
    if (!trimmed) {
      throw new MockApiError("empty_name", "Folder name cannot be empty.");
    }
    requireFolder(parentId);
    if (parentId && db.getFolder(parentId)?.trashedAt) {
      throw new MockApiError("forbidden", "Cannot create a folder inside a trashed folder.", 403);
    }
    assertFolderNameAvailable(parentId, trimmed);
    const folder: Folder = {
      id: newId("f"),
      kind: "folder",
      parentId,
      name: trimmed,
      ownerId: auditActor().userId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      trashedAt: null,
    };
    db.insertFolder(folder);
    db.logActivity({ type: "folder_created", message: `Folder "${trimmed}" created` });
    return folder;
  },
  async upload(input) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const name = input.name.trim();
    if (!name) {
      throw new MockApiError("empty_name", "File name cannot be empty.");
    }
    const ext = fileExtension(name);
    if (!DOCUMENT_EXTENSIONS.includes(ext) && !UPLOAD_LIMITS.acceptedMime.includes(input.mimeType as never)) {
      throw new MockApiError(
        "unsupported_type",
        `"${ext || name}" is not supported. Accepted: ${DOCUMENT_EXTENSIONS.join(", ")}.`,
        415,
      );
    }
    if (input.sizeBytes > UPLOAD_LIMITS.maxFileBytes) {
      throw new MockApiError(
        "too_large",
        `${name} exceeds the ${Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024)} MB limit.`,
        413,
      );
    }
    requireFolder(input.parentId);
    // Demo rule (documented): an upload whose name contains "unreadable" will
    // fail extraction; everything else completes. No randomness involved.
    const outcome: Document["ocrOutcome"] = name.toLowerCase().includes("unreadable")
      ? "failed"
      : "completed";
    const doc: Document = {
      id: newId("doc"),
      kind: "file",
      parentId: input.parentId,
      name,
      mimeType: input.mimeType || `application/${ext}`,
      sizeBytes: input.sizeBytes,
      ownerId: auditActor().userId,
      source: input.source,
      category: "other",
      ocrStatus: "not_processed",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      trashedAt: null,
      previewFixtureUrl: input.previewFixtureUrl,
      localObjectUrl: input.objectUrl,
      ocrOutcome: outcome,
    };
    db.insertDocument(doc);
    db.logActivity({ type: "document_uploaded", message: `${name} uploaded`, documentId: doc.id });
    return doc;
  },
  async rename(id, name) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmed = name.trim();
    if (!trimmed) throw new MockApiError("empty_name", "Name cannot be empty.");
    const item = db.getFolder(id) ?? db.getDocument(id);
    if (!item) throw new MockApiError("not_found", "Item was not found.", 404);
    if (item.kind === "folder") {
      assertFolderNameAvailable(item.parentId, trimmed);
      item.name = trimmed;
      item.updatedAt = nowIso();
      db.notifyDataChanged();
    } else {
      db.mutateDocument(id, (doc) => {
        doc.name = trimmed;
      });
    }
  },
  async move(ids, targetFolderId) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const target = requireFolder(targetFolderId);
    if (target?.trashedAt) {
      throw new MockApiError("forbidden", "Cannot move items into the trash. Restore the target folder first.", 403);
    }
    for (const id of ids) {
      const folder = db.getFolder(id);
      if (folder && target && db.isFolderDescendant(folder.id, target.id)) {
        throw new MockApiError(
          "cycle",
          `Cannot move "${folder.name}" into itself or one of its subfolders.`,
          409,
        );
      }
      if (folder && target) {
        assertFolderNameAvailable(target.id, folder.name);
      }
    }
    for (const id of ids) {
      const folder = db.getFolder(id);
      if (folder) {
        folder.parentId = targetFolderId;
        folder.updatedAt = nowIso();
      } else if (db.getDocument(id)) {
        db.mutateDocument(id, (doc) => {
          doc.parentId = targetFolderId;
        });
      }
    }
    db.notifyDataChanged();
    db.logActivity({
      type: "document_trashed",
      message: `${ids.length} item(s) moved to ${target ? `"${target.name}"` : "My Documents"}`,
    });
  },
  async copy(id, targetFolderId) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    requireFolder(targetFolderId);
    const folder = db.getFolder(id);
    if (folder) {
      assertFolderNameAvailable(targetFolderId, folder.name);
      const clone: Folder = {
        ...JSON.parse(JSON.stringify(folder)),
        id: newId("f"),
        parentId: targetFolderId,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        trashedAt: null,
      };
      db.insertFolder(clone);
      db.logActivity({ type: "folder_created", message: `Copy of "${folder.name}" created` });
      return clone;
    }
    const source = requireDocument(id);
    const copyDoc: Document = {
      ...JSON.parse(JSON.stringify(source)),
      id: newId("doc"),
      parentId: targetFolderId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      trashedAt: null,
      ocrStatus: "not_processed",
      source: "demo",
    };
    let name = `${source.name.replace(/(\.[^.]+)$/, "")} (copy)${source.name.match(/(\.[^.]+)$/)?.[1] ?? ""}`;
    const existing = db.listDocuments().filter((d) => d.parentId === targetFolderId);
    let suffix = 2;
    while (existing.some((d) => d.name === name)) {
      name = name.replace(/ \(copy( \d+)?\)/, "") + ` (copy ${suffix})${source.name.match(/(\.[^.]+)$/)?.[1] ?? ""}`;
      suffix += 1;
    }
    copyDoc.name = name;
    db.insertDocument(copyDoc);
    db.logActivity({ type: "document_uploaded", message: `Copy of "${source.name}" created`, documentId: copyDoc.id });
    return copyDoc;
  },
  async trash(ids) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    for (const id of ids) {
      const folder = db.getFolder(id);
      if (folder) {
        folder.trashedAt = nowIso();
        folder.updatedAt = nowIso();
      } else if (db.getDocument(id)) {
        db.mutateDocument(id, (doc) => {
          doc.trashedAt = nowIso();
        });
        db.logActivity({
          type: "document_trashed",
          message: `${db.getDocument(id)?.name ?? "Item"} moved to trash`,
          documentId: id,
        });
      }
    }
    db.notifyDataChanged();
  },
  async restore(ids) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    for (const id of ids) {
      const folder = db.getFolder(id);
      if (folder) {
        // Restore to original folder if it exists and is not trashed; else root.
        const parent = folder.parentId ? db.getFolder(folder.parentId) : null;
        const parentOk = !parent?.trashedAt;
        folder.trashedAt = null;
        folder.updatedAt = nowIso();
        if (!parentOk) folder.parentId = null;
      } else if (db.getDocument(id)) {
        db.mutateDocument(id, (doc) => {
          doc.trashedAt = null;
          const parent = doc.parentId ? db.getFolder(doc.parentId) : null;
          if (parent?.trashedAt) doc.parentId = null;
        });
        db.logActivity({
          type: "document_restored",
          message: `${db.getDocument(id)?.name ?? "Item"} restored`,
          documentId: id,
        });
      }
    }
    db.notifyDataChanged();
  },
  async removePermanently(ids) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    // Guard: never permanently delete a folder that still contains items.
    for (const id of ids) {
      const folder = db.getFolder(id);
      if (folder) {
        const childFiles = db.listDocuments().filter((d) => d.parentId === folder.id);
        const childFolders = db.listFolders().filter((f) => f.parentId === folder.id);
        if (childFiles.length + childFolders.length > 0) {
          throw new MockApiError(
            "conflict",
            `"${folder.name}" still contains items. Empty it first.`,
            409,
          );
        }
      }
    }
    for (const id of ids) {
      if (db.getDocument(id)) db.removeDocument(id);
    }
    // Folders removed last so the child checks above stay valid.
    for (const id of ids) {
      if (db.getFolder(id)) db.removeFolder(id);
    }
    db.notifyDataChanged();
  },
  async updateExtraction(id, fields, options) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const doc = db.mutateDocument(id, (d) => {
      d.correctedFields = { ...(d.extractedFields ?? {}), ...fields };
      if (options?.markReviewed) {
        d.ocrStatus = "completed";
      }
    });
    if (!doc) throw new MockApiError("not_found", "Document was not found.", 404);
    db.logActivity({
      type: "extraction_saved",
      message: `Extraction corrections saved for ${doc.name}`,
      documentId: doc.id,
    });
    return JSON.parse(JSON.stringify(doc)) as Document;
  },
  async searchAll(term, limit = 20) {
    await delay();
    const needle = term.trim().toLowerCase();
    if (!needle) return [];
    return db
      .listDocuments()
      .filter((d) => !d.trashedAt)
      .filter((d) =>
        `${d.name} ${d.extractedText ?? ""} ${d.category}`.toLowerCase().includes(needle),
      )
      .slice(0, limit);
  },
};

// ── OCR service (deterministic simulated state machine) ────────────────────

/**
 * Outcome rules (all deterministic, documented for the thesis):
 * - Fixture documents carry `ocrOutcome`.
 * - Uploaded documents: name contains "unreadable" → failed, else completed.
 * - Retry of a fixture-failed document fails again on attempt 1 and succeeds
 *   (needs_review) from attempt 2, showing clear retry semantics.
 */
function resolveOutcome(doc: Document, attempt: number): { status: Document["ocrStatus"]; errorMessage?: string; errorCode?: string } {
  if (doc.ocrOutcome === "failed") {
    if (doc.source === "demo" && attempt >= 2) {
      // Retry after the first failure recovers with review needed.
      return { status: "needs_review" };
    }
    return {
      status: "failed",
      errorCode: "extraction_failed",
      errorMessage:
        "The scan is too unclear to read. Retry, or upload a clearer copy.",
    };
  }
  if (doc.ocrOutcome === "needs_review") return { status: "needs_review" };
  return { status: "completed" };
}

function scheduleJobProgress(jobId: Id, documentId: Id, attempt: number): void {
  const doc = db.getDocument(documentId);
  if (!doc) return;
  const outcome = resolveOutcome(doc, attempt);
  // The user may open another workspace before a step runs.
  const workspaceId = db.getActiveWorkspaceId();
  const later = (step: () => void, ms: number) => setTimeout(() => db.inWorkspace(workspaceId, step), ms);

  later(() => {
    const job = db.getJob(jobId);
    if (!job || job.status !== "queued") return; // Reset/removed meanwhile.
    db.mutateJob(jobId, (j) => {
      j.status = "processing";
      j.startedAt = nowIso();
    });
    db.mutateDocument(documentId, (d) => {
      d.ocrStatus = "processing";
    });
  }, MOCK_CONFIG.ocrQueuedMs);

  later(() => {
    const job = db.getJob(jobId);
    if (!job || !["queued", "processing"].includes(job.status)) return;
    db.mutateJob(jobId, (j) => {
      j.status = outcome.status;
      j.finishedAt = nowIso();
      j.durationMs = MOCK_CONFIG.ocrProcessingMs;
      j.errorCode = outcome.errorCode;
      j.errorMessage = outcome.errorMessage;
    });
    db.mutateDocument(documentId, (d) => {
      d.ocrStatus = outcome.status;
    });
    db.logActivity({
      type: outcome.status === "failed" ? "ocr_failed" : "ocr_completed",
      message:
        outcome.status === "failed"
          ? `OCR failed for ${doc.name}`
          : `OCR ${outcome.status === "completed" ? "completed" : "needs review"} for ${doc.name}`,
      documentId,
    });
  }, MOCK_CONFIG.ocrQueuedMs + MOCK_CONFIG.ocrProcessingMs);
}

/**
 * Options for a new job: explicit options win, then the signed-in user's
 * document preferences, limited to what the chosen model supports.
 */
function jobOptionsFor(overrides: Partial<OcrJobOptions> = {}): { options: OcrJobOptions; saveHistory: boolean } {
  const user = currentUser();
  const prefs = user ? loadPreferences(user.id) : normalizePreferences(undefined);
  return {
    options: resolveJobOptions(prefs.documents, overrides, readEnabledModels()),
    saveHistory: prefs.documents.saveHistory,
  };
}

function startJob(documentId: Id, attempt: number, overrides?: Partial<OcrJobOptions>): OcrJob {
  const { options, saveHistory } = jobOptionsFor(overrides);
  if (!saveHistory) {
    // "Save OCR history" off: keep only the newest run of this document.
    for (const old of db.listJobs().filter((j) => j.documentId === documentId)) {
      if (!(["queued", "processing"] as string[]).includes(old.status)) db.removeJob(old.id);
    }
  }
  const job: OcrJob = {
    id: newId("job"),
    documentId,
    status: "queued",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    attempt,
    options,
  };
  db.insertJob(job);
  db.mutateDocument(documentId, (d) => {
    d.ocrStatus = "queued";
  });
  db.logActivity({ type: "ocr_started", message: `OCR queued for ${db.getDocument(documentId)?.name ?? documentId}`, documentId });
  scheduleJobProgress(job.id, documentId, attempt);
  return JSON.parse(JSON.stringify(job)) as OcrJob;
}

const ocrService: OcrService = {
  async start(documentId, options) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const doc = requireDocument(documentId);
    if (doc.trashedAt) {
      throw new MockApiError("forbidden", "Restore this document from the trash before running OCR.", 403);
    }
    if (!canRunOcr(doc)) {
      throw new MockApiError("unsupported_type", "OCR reads PDF, PNG and JPEG files only.", 415);
    }
    const existing = db.getLatestJobForDocument(documentId);
    if (existing && ["queued", "processing"].includes(existing.status)) {
      throw new MockApiError(
        "conflict",
        "OCR is already queued or running for this document. Open the Extraction queue to follow it.",
        409,
      );
    }
    return startJob(documentId, 1, options);
  },
  async getJob(jobId) {
    await delay();
    const job = db.getJob(jobId);
    if (!job) throw new MockApiError("not_found", `Job "${jobId}" was not found.`, 404);
    return JSON.parse(JSON.stringify(job)) as OcrJob;
  },
  async listJobs() {
    await delay();
    return JSON.parse(JSON.stringify(db.listJobs())) as OcrJob[];
  },
  async listJobsForDocument(documentId) {
    await delay();
    return JSON.parse(
      JSON.stringify(
        db.listJobs()
          .filter((j) => j.documentId === documentId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      ),
    ) as OcrJob[];
  },
  async retry(jobId) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const job = db.getJob(jobId);
    if (!job) throw new MockApiError("not_found", `Job "${jobId}" was not found.`, 404);
    const doc = requireDocument(job.documentId);
    if (["queued", "processing"].includes(job.status)) {
      throw new MockApiError(
        "conflict",
        "This job is still queued or processing. Wait for it to finish before retrying.",
        409,
      );
    }
    if (job.status === "completed") {
      throw new MockApiError(
        "conflict",
        "This job already completed. Start a new OCR run instead of retrying a completed job.",
        409,
      );
    }
    // A retry repeats the failed run with the same options.
    return startJob(doc.id, job.attempt + 1, job.options);
  },
  async getResult(jobId) {
    await delay();
    const job = db.getJob(jobId);
    if (!job) throw new MockApiError("not_found", `Job "${jobId}" was not found.`, 404);
    if (job.status !== "completed" && job.status !== "needs_review") {
      throw new MockApiError("conflict", "This job has no result.", 409);
    }
    return sampleResult(requireDocument(job.documentId), {
      layout: job.options?.preserveLayout ?? false,
      durationMs: job.durationMs ?? 0,
    });
  },
};

// ── Assistant ──────────────────────────────────────────────────────────────

const assistantService = createMockAssistant({
  delay,
  newId,
  requireUser: requireStoredUser,
  documents: documentRepository,
  ocr: ocrService,
});

// ── API keys ───────────────────────────────────────────────────────────────

const keysService: ApiKeyService = {
  async list() {
    await delay();
    return JSON.parse(JSON.stringify(db.listApiKeys())) as ApiKeyCreateResult["summary"][];
  },
  async create(label) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmed = label.trim();
    if (!trimmed) throw new MockApiError("empty_name", "Key label cannot be empty.");
    if (trimmed.length > 64) {
      throw new MockApiError("validation", "Key label must be 64 characters or fewer.");
    }
    // Obviously nonfunctional demo token — never a production secret.
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().replaceAll("-", "")
        : `${Date.now()}`;
    const oneTimeSecret = `socr_${random.slice(0, 24)}`;
    const summary = {
      id: newId("key"),
      label: trimmed,
      prefix: oneTimeSecret.slice(0, 13),
      createdAt: nowIso(),
      lastUsedAt: null,
      status: "active" as const,
      scopes: ["ocr:extract", "jobs:read", "usage:read"],
    };
    db.insertApiKey(summary);
    db.logActivity({ type: "key_created", message: `API key "${trimmed}" created` });
    return { summary, oneTimeSecret };
  },
  async revoke(id) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    db.mutateApiKey(id, (k) => {
      k.status = "revoked";
    });
    const key = db.listApiKeys().find((k) => k.id === id);
    db.logActivity({ type: "key_revoked", message: `API key "${key?.label ?? id}" revoked` });
  },
  async rotate(id) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const original = db.listApiKeys().find((k) => k.id === id);
    if (!original) throw new MockApiError("not_found", "Key not found.", 404);
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().replaceAll("-", "")
        : `${Date.now()}`;
    const oneTimeSecret = `socr_${random.slice(0, 24)}`;
    const summary = {
      id: newId("key"),
      label: original.label,
      prefix: oneTimeSecret.slice(0, 13),
      createdAt: nowIso(),
      lastUsedAt: null,
      status: "active" as const,
      scopes: [...original.scopes],
    };
    db.mutateApiKey(id, (k) => {
      k.status = "revoked";
    });
    db.insertApiKey(summary);
    db.logActivity({ type: "key_created", message: `API key "${summary.label}" rotated` });
    return { summary, oneTimeSecret };
  },
};

// ── Auth ───────────────────────────────────────────────────────────────────

/** Wrong reset codes allowed before a new one is needed. */
const MAX_CODE_TRIES = 5;

const authUsers = () => db.getUsers();

/** Looks the stored session identity up in the user store (by id, then email). */
function resolveStoredUser(stored: Pick<User, "id" | "email">): User | undefined {
  return (
    db.getUserById(stored.id) ??
    authUsers().find((u) => u.email.toLowerCase() === stored.email.toLowerCase())
  );
}

/**
 * The stored session, validated: the user is re-read from the store (role,
 * suspension), and the session record must not have been revoked.
 */
function readValidSession(): { session: Session; user: User } | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(MOCK_CONFIG.sessionStorageKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.user?.email) return null;
    const user = resolveStoredUser(parsed.user);
    if (!user || user.disabled) return null;
    if (parsed.sessionId && !readAccount(user.id).sessions.some((s) => s.id === parsed.sessionId)) {
      return null; // revoked from another device (Settings › Account & Security)
    }
    return { session: parsed, user };
  } catch {
    return null;
  }
}

/** The signed-in user from the store (never from storage alone), with their role in the open workspace. */
function currentUser(): User | null {
  const user = readValidSession()?.user;
  return user ? ws.inActiveWorkspace(user) : null;
}

function clearStoredSession(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(MOCK_CONFIG.sessionStorageKey);
}

/** Starts a session record for the user and stores the browser session. */
function startSession(user: User): Session {
  const now = nowIso();
  const sessionId = newId("sess");
  updateAccount(user.id, (r) => {
    r.sessions = [...r.sessions, { id: sessionId, device: deviceLabel(), createdAt: now, lastActiveAt: now }].slice(-10);
  });
  recordLogin(user.id, { at: now, device: deviceLabel(), success: true });
  ws.openLastWorkspace(user);
  const session: Session = {
    user: ws.inActiveWorkspace(user),
    signInAt: now,
    demo: true,
    sessionId,
    workspace: ws.activeSummary(),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MOCK_CONFIG.sessionStorageKey, JSON.stringify(session));
  }
  applyRetention(user.id);
  return session;
}

/**
 * Guard for every platform-admin call: 401 without a session, 403 unless
 * the user holds a platform role. Workspace owners are NOT admins.
 */
function requirePlatformAdmin(): User {
  const user = currentUser();
  if (!user) throw new MockApiError("unauthorized", "Sign in to continue.", 401);
  if (!isPlatformAdmin(user)) {
    throw new MockApiError("forbidden", "You don't have access to platform administration.", 403);
  }
  return user;
}

const authService: AuthService = {
  async listUsers() {
    await delay();
    return JSON.parse(JSON.stringify(ws.activeMembers())) as User[];
  },
  async getSession() {
    await delay();
    // Never trust the role saved in localStorage: the user record (workspace
    // role, platform role, suspension) is re-read and revocation checked.
    const valid = readValidSession();
    if (!valid) {
      clearStoredSession();
      return null;
    }
    const { session, user } = valid;
    if (session.sessionId) {
      updateAccount(user.id, (r) => {
        const record = r.sessions.find((s) => s.id === session.sessionId);
        if (record) record.lastActiveAt = nowIso();
      });
    }
    ws.openLastWorkspace(user);
    return {
      ...session,
      user: JSON.parse(JSON.stringify(ws.inActiveWorkspace(user))) as User,
      workspace: ws.activeSummary(),
    };
  },
  async login({ email, password }) {
    await delay();
    if (!email.trim() || !email.includes("@")) {
      throw new MockApiError("invalid_credentials", "Enter a valid email address.");
    }
    if (password.length < 8) {
      throw new MockApiError("invalid_credentials", "Password must be at least 8 characters.");
    }
    const match = authUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!match) {
      throw new MockApiError(
        "invalid_credentials",
        "We couldn't find an account with this email. Check the address, or sign up.",
        401,
      );
    }
    if (match.disabled) {
      recordLogin(match.id, { at: nowIso(), device: deviceLabel(), success: false, reason: "Account suspended" });
      throw new MockApiError("forbidden", "This account is suspended. Contact your administrator.", 403);
    }
    return startSession(match);
  },
  async signup({ name, email, password }) {
    await delay();
    if (!name.trim()) throw new MockApiError("validation", "Name cannot be empty.");
    if (!email.trim() || !email.includes("@")) {
      throw new MockApiError("invalid_credentials", "Enter a valid email address.");
    }
    if (password.length < 8) {
      throw new MockApiError("invalid_credentials", "Password must be at least 8 characters.");
    }
    const address = email.trim().toLowerCase();
    if (authUsers().some((u) => u.email.toLowerCase() === address)) {
      throw new MockApiError("conflict", "An account with this email already exists. Sign in instead.", 409);
    }
    const user: User = {
      id: newId("u"),
      name: name.trim(),
      email: address,
      role: "owner",
      emailVerified: false,
      createdAt: nowIso(),
      lastLoginAt: null,
    };
    ws.markExternal(user.id);
    db.insertUser(user);
    // Everyone starts in an empty workspace of their own.
    ws.createWorkspace(user, newId("ws"), "Personal workspace");
    return startSession(user);
  },
  async logout() {
    await delay();
    const valid = readValidSession();
    if (valid?.session.sessionId) {
      updateAccount(valid.user.id, (r) => {
        r.sessions = r.sessions.filter((s) => s.id !== valid.session.sessionId);
      });
    }
    clearStoredSession();
  },
  async requestPasswordReset(email) {
    await delay();
    const user = authUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    // Like the preview's sign-in, this says so when there is no account. The real API must not.
    if (!user) {
      throw new MockApiError("not_found", "We couldn't find an account with this email. Check the address, or sign up.", 404);
    }
    const code = sixDigitCode();
    updateAccount(user.id, (r) => {
      r.passwordReset = { code, expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString(), wrongTries: 0 };
    });
    return { demoCode: code };
  },
  async resetPassword({ email, code, newPassword }) {
    await delay();
    if (newPassword.length < 8) throw new MockApiError("validation", "Password must be at least 8 characters.", 422);
    const user = authUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    const request = user && readAccount(user.id).passwordReset;
    if (!user || !request || request.wrongTries >= MAX_CODE_TRIES || Date.parse(request.expiresAt) < Date.now()) {
      throw new MockApiError("validation", "This code no longer works. Get a new one.", 422);
    }
    if (code.trim() !== request.code) {
      updateAccount(user.id, (r) => {
        if (r.passwordReset) r.passwordReset.wrongTries += 1;
      });
      throw new MockApiError("validation", "That code isn't right.", 422);
    }
    // The preview stores no passwords (any 8+ characters sign in), so there is nothing to save here.
    updateAccount(user.id, (r) => {
      delete r.passwordReset;
      r.sessions = [];
    });
    db.logAudit({
      userId: user.id, userName: user.name, action: "Update", doctype: "User",
      details: `${user.email} reset their password`, severity: "warning",
    });
  },
};

// ── Workspaces ─────────────────────────────────────────────────────────────

const workspaceService: WorkspaceService = {
  async list() {
    const user = requireStoredUser();
    await delay();
    return ws.workspacesFor(user);
  },
  async create(name) {
    const user = requireStoredUser();
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const workspace = ws.createWorkspace(user, newId("ws"), name);
    db.inWorkspace(workspace.id, () =>
      db.logAudit({
        userId: user.id,
        userName: user.name,
        action: "Create",
        doctype: "Workspace",
        details: `Created workspace "${workspace.name}"`,
        resource: workspace.name,
        severity: "info",
      }),
    );
    return workspace;
  },
  async switchTo(id) {
    const user = requireStoredUser();
    await delay();
    ws.switchWorkspace(user, id);
  },
};

/** The signed-in account itself, without a workspace role applied. */
function requireStoredUser(): User {
  const user = readValidSession()?.user;
  if (!user) throw new MockApiError("unauthorized", "Sign in to continue.", 401);
  return user;
}

// ── Reports / dashboard / usage ────────────────────────────────────────────

const reportsService: ReportsService = {
  async getReport(range) {
    await delay();
    const { from, to } = range;
    const jobs = db.listJobs().filter((j) => j.createdAt >= from && j.createdAt <= `${to}T23:59:59.999Z`);
    const docs = db.listDocuments().filter((d) => d.createdAt >= from && d.createdAt <= `${to}T23:59:59.999Z`);
    const byDay: ReportData["byDay"] = [];
    const fromD = new Date(from);
    const toD = new Date(`${to}T23:59:59.999Z`);
    for (let d = new Date(fromD); d <= toD; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = d.toISOString().slice(0, 10);
      const dayJobs = jobs.filter((j) => j.createdAt.startsWith(key));
      byDay.push({
        date: key,
        submitted: dayJobs.length,
        completed: dayJobs.filter((j) => j.status === "completed").length,
        failed: dayJobs.filter((j) => j.status === "failed").length,
      });
    }
    const completed = jobs.filter((j) => j.status === "completed");
    const durations = completed.map((j) => j.durationMs ?? 0).filter((n) => n > 0);
    const categories: DocumentCategory[] = ["invoice", "receipt", "form", "report", "other"];
    return {
      range,
      totals: {
        documents: docs.length,
        jobsSubmitted: jobs.length,
        jobsCompleted: completed.length,
        jobsFailed: jobs.filter((j) => j.status === "failed").length,
        needsReview: jobs.filter((j) => j.status === "needs_review").length,
        completionRate: jobs.length ? Math.round((completed.length / jobs.length) * 100) : 0,
        avgProcessingMs: durations.length
          ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
          : 0,
      },
      byDay,
      byCategory: categories.map((category) => ({
        category,
        documents: docs.filter((d) => d.category === category).length,
      })),
      processingTimeSampleMs: durations.length ? durations : [180_000, 230_000, 275_000, 310_000],
      caption: "Based on the documents and jobs in this workspace.",
    };
  },
  async getDashboard() {
    await delay();
    const docs = db.listDocuments().filter((d) => !d.trashedAt);
    const folders = db.listFolders().filter((f) => !f.trashedAt);
    const jobs = db.listJobs();
    const categories: DocumentCategory[] = ["invoice", "receipt", "form", "report", "other"];
    return {
      totalFiles: docs.length,
      totalFolders: folders.length,
      completedJobs: jobs.filter((j) => j.status === "completed").length,
      needsReview: docs.filter((d) => d.ocrStatus === "needs_review").length,
      failedJobs: jobs.filter((j) => j.status === "failed").length,
      processingNow: jobs.filter((j) => ["queued", "processing"].includes(j.status)).length,
      apiRequestsSample: db.listUsageEvents().length,
      categoryCounts: categories.map((category) => ({
        category,
        count: docs.filter((d) => d.category === category).length,
      })),
      accuracy: {
        label: "Not evaluated",
        detail:
          "OCR accuracy hasn't been measured yet.",
      },
    };
  },
  async getUsage(range) {
    await delay();
    const events = db.listUsageEvents().filter((e) =>
      range ? e.at >= range.from && e.at <= `${range.to}T23:59:59.999Z` : true,
    );
    const byDayMap = new Map<string, { requests: number; errors: number }>();
    for (const e of events) {
      const day = e.at.slice(0, 10);
      const entry = byDayMap.get(day) ?? { requests: 0, errors: 0 };
      entry.requests += 1;
      if (e.responseStatus >= 400) entry.errors += 1;
      byDayMap.set(day, entry);
    }
    const endpointMap = new Map<string, number>();
    for (const e of events) {
      endpointMap.set(e.endpoint, (endpointMap.get(e.endpoint) ?? 0) + 1);
    }
    return {
      totalRequests: events.length,
      okRequests: events.filter((e) => e.responseStatus < 400).length,
      errorRequests: events.filter((e) => e.responseStatus >= 400).length,
      quotaLimit: ws.activeLedger().subscription.apiRequestsPerMonth ?? 500,
      quotaUsed: db.listUsageEvents().filter((e) => e.at.startsWith(nowIso().slice(0, 7))).length,
      byDay: [...byDayMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({ date, ...v })),
      byEndpoint: [...endpointMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([endpoint, requests]) => ({ endpoint, requests })),
      caption: "API requests in this workspace.",
    };
  },
  async listActivity(limit = 12) {
    await delay();
    return JSON.parse(JSON.stringify(db.listActivity().slice(0, limit))) as ActivityEvent[];
  },
  async listUsageEvents(limit = 12) {
    await delay();
    const events = db.listUsageEvents()
      .slice()
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit);
    return JSON.parse(JSON.stringify(events)) as UsageEvent[];
  },
};

// ── Preferences ────────────────────────────────────────────────────────────

// Preferences + self-service account live in mock-account.ts. Note: get()
// never writes to the shared store — doing so bumped the data version, which
// made useMockQuery refetch forever ("Loading preferences…" never ended).
const accountDeps = {
  requireSession,
  currentSessionId: () => readValidSession()?.session.sessionId ?? null,
  endSession: clearStoredSession,
  delay,
};
const preferencesService = createMockPreferencesService(accountDeps);
const accountService = createMockAccountService(accountDeps);

// ── Administration (User Management / Roles / Archive / Audit) ─────────────

/** Current demo actor — the owner fixture acts as the admin in the mock. */
function auditActor(): { userId: Id; userName: string } {
  // The signed-in user when there is one (falls back to the demo owner for
  // background events such as seeded jobs).
  const user = currentUser() ?? db.getUsers().find((u) => u.id === OWNER_USER.id) ?? OWNER_USER;
  return { userId: user.id, userName: user.name };
}

/** 401 unless someone is signed in (re-resolved from the store). */
function requireSession(): User {
  const user = currentUser();
  if (!user) throw new MockApiError("unauthorized", "Sign in to continue.", 401);
  return user;
}

/** 403 unless the signed-in user owns the open workspace. */
function requireOwner(): void {
  const user = requireSession();
  if (ws.inActiveWorkspace(user).role !== "owner") {
    throw new MockApiError("forbidden", "Only workspace owners can manage billing.", 403);
  }
}

/**
 * Workspace membership changes: 401 without a session, 404 for an unknown
 * target, 403 with the shared rule's reason (lib/permissions) otherwise.
 */
function assertMemberAction(action: MemberAction, targetId?: Id): { actor: User; target: User } {
  const actor = requireSession();
  const members = ws.activeMembers();
  const target = targetId ? members.find((u) => u.id === targetId) : undefined;
  if (targetId && !target) throw new MockApiError("not_found", "User was not found.", 404);
  const denial = memberActionDenial(actor, target ?? null, action, members);
  if (denial) throw new MockApiError("forbidden", denial, 403);
  return { actor, target: target! };
}

const adminService: AdminService = {
  async listUsers() {
    requireSession();
    await delay();
    return JSON.parse(JSON.stringify(ws.activeMembers())) as User[];
  },
  async inviteUser({ name, email, role, position }) {
    assertMemberAction({ kind: "invite" });
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedName) throw new MockApiError("empty_name", "Name cannot be empty.");
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      throw new MockApiError("validation", "Enter a valid email address.");
    }
    if (ws.activeMembers().some((u) => u.email.toLowerCase() === trimmedEmail)) {
      throw new MockApiError(
        "duplicate_name",
        `A user with "${trimmedEmail}" already exists in this workspace.`,
        409,
      );
    }
    // Someone who already has an account joins with that account.
    const existing = db.getUsers().find((u) => u.email.toLowerCase() === trimmedEmail);
    const user: User = existing ? { ...existing, role } : {
      id: newId("u"),
      name: trimmedName,
      email: trimmedEmail,
      role,
      position: position?.trim() || undefined,
      disabled: false,
      lastLoginAt: null,
    };
    if (!existing) db.insertUser(user);
    ws.addMember(user.id, role, !existing);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Create",
      doctype: "User",
      details: `Invited ${user.name} (${user.email}) as ${role}`,
      resource: user.email,
      changes: [{ field: "Role", to: role }],
      severity: "info",
    });
    return JSON.parse(JSON.stringify(user)) as User;
  },
  async updateRole(userId, role) {
    const { target: user } = assertMemberAction({ kind: "change_role", next: role }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    if (!ws.updateMember(userId, { role })) {
      db.updateUser(userId, (u) => {
        u.role = role;
      });
    }
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Update",
      doctype: "User",
      details: `Changed role of ${user.name} (${user.email}) to ${role}`,
      resource: user.email,
      changes: [{ field: "Role", to: role }],
      severity: "warning",
    });
  },
  async setDisabled(userId, disabled) {
    const { target: user } = assertMemberAction({ kind: disabled ? "disable" : "enable" }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    if (!ws.updateMember(userId, { disabled })) {
      db.updateUser(userId, (u) => {
        u.disabled = disabled;
      });
    }
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: disabled ? "Disable" : "Enable",
      doctype: "User",
      details: `${disabled ? "Disabled" : "Enabled"} account ${user.name} (${user.email})`,
      resource: user.email,
      changes: [
        {
          field: "Status",
          from: disabled ? "Active" : "Disabled",
          to: disabled ? "Disabled" : "Active",
        },
      ],
      severity: "warning",
    });
  },
  async removeUser(userId) {
    const { target: user } = assertMemberAction({ kind: "remove" }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    if (!ws.removeMember(userId)) db.removeUser(userId);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Delete",
      doctype: "User",
      details: `Removed user ${user.name} (${user.email})`,
      resource: user.email,
      changes: [{ field: "Name" }, { field: "Email" }, { field: "Role" }],
      severity: "critical",
    });
  },
  async listRoles() {
    requireSession();
    await delay();
    return JSON.parse(JSON.stringify(db.listRoles())) as RoleDefinition[];
  },
  async updateRolePermissions(roleId, permissions) {
    // Role templates are platform-wide — platform administrators only.
    requirePlatformAdmin();
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const role = db.listRoles().find((r) => r.id === roleId);
    if (!role) throw new MockApiError("not_found", "Role was not found.", 404);
    if (role.system) {
      throw new MockApiError(
        "forbidden",
        "System roles (Owner, Member, Viewer) can't be changed.",
        403,
      );
    }
    const next: RoleDefinition = { ...role, permissions };
    db.replaceRole(roleId, next);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Update",
      doctype: "Role",
      details: `Updated permissions for role "${role.name}"`,
      resource: role.name,
      changes: [{ field: "Permissions" }],
      severity: "warning",
    });
    return JSON.parse(JSON.stringify(next)) as RoleDefinition;
  },
  async listAuditLogs() {
    requireSession();
    await delay();
    // Workspace members only see workspace events; platform-admin actions
    // (role grants, suspensions) stay in the admin portal's audit log.
    return JSON.parse(
      JSON.stringify(db.listAudit().filter((entry) => entry.scope !== "platform")),
    ) as AuditLogEntry[];
  },
};

// ── Adapter bootstrap: advance stale seeded jobs once per load ─────────────

// ── Platform administration (admin portal) ─────────────────────────────────
//
// Every method calls requirePlatformAdmin() first, so a regular user (incl.
// a workspace owner) gets 403 even when calling getApi().platform directly.
// Numbers cover every workspace opened since the page loaded.

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function liveDocuments(): Document[] {
  return db.listAll("documents").filter((d) => !d.trashedAt);
}

function jobsByDay(days: number): PlatformDailyJobs[] {
  const pagesByDoc = new Map(db.listAll("documents").map((d) => [d.id, d.pageCount ?? 1]));
  const allJobs = db.listAll("jobs");
  const today = new Date();
  const out: PlatformDailyJobs[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = day.toISOString().slice(0, 10);
    const jobs = allJobs.filter((j) => j.createdAt.startsWith(key));
    out.push({
      date: key,
      completed: jobs.filter((j) => j.status === "completed").length,
      failed: jobs.filter((j) => j.status === "failed").length,
      pages: jobs
        .filter((j) => j.status === "completed")
        .reduce((sum, j) => sum + (pagesByDoc.get(j.documentId) ?? 1), 0),
    });
  }
  return out;
}

/** Platform user actions: 401/403 from requirePlatformAdmin, 404, then the shared rule. */
function assertPlatformAction(action: PlatformAction, targetId: Id): { actor: User; target: User } {
  const actor = requirePlatformAdmin();
  const target = db.getUserById(targetId);
  if (!target) throw new MockApiError("not_found", "User was not found.", 404);
  const denial = platformActionDenial(actor, target, action, db.getUsers());
  if (denial) throw new MockApiError("forbidden", denial, 403);
  return { actor, target };
}

const platformService: PlatformService = {
  async getOverview() {
    requirePlatformAdmin();
    await delay();
    const users = db.getUsers();
    const docs = liveDocuments();
    const jobs = db.listAll("jobs");
    const pagesByDoc = new Map(db.listAll("documents").map((d) => [d.id, d.pageCount ?? 1]));
    return {
      users: {
        total: users.length,
        active: users.filter((u) => !u.disabled).length,
        suspended: users.filter((u) => u.disabled).length,
        admins: users.filter((u) => u.platformRole).length,
      },
      workspaces: ws.allWorkspaces().length,
      documents: docs.length,
      storageBytes: docs.reduce((sum, d) => sum + d.sizeBytes, 0),
      ocr: {
        total: jobs.length,
        completed: jobs.filter((j) => j.status === "completed").length,
        failed: jobs.filter((j) => j.status === "failed").length,
        inFlight: jobs.filter((j) => j.status === "queued" || j.status === "processing").length,
        pages: jobs
          .filter((j) => j.status === "completed")
          .reduce((sum, j) => sum + (pagesByDoc.get(j.documentId) ?? 1), 0),
      },
      apiRequests: db.listAll("usageEvents").length,
      jobsByDay: jobsByDay(14),
    };
  },
  async listUsers() {
    requirePlatformAdmin();
    await delay();
    return clone(db.getUsers());
  },
  async updateUser(userId, { name, position }) {
    const { actor, target: before } = assertPlatformAction({ kind: "edit" }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmed = name.trim();
    if (!trimmed) throw new MockApiError("empty_name", "Name cannot be empty.");
    if (trimmed.length > 80) throw new MockApiError("validation", "Name must be 80 characters or fewer.");
    const changes = [
      before.name !== trimmed ? { field: "Name", from: before.name, to: trimmed } : null,
      (before.position ?? "") !== (position?.trim() ?? "")
        ? { field: "Position", from: before.position ?? "—", to: position?.trim() || "—" }
        : null,
    ].filter((c): c is { field: string; from: string; to: string } => c !== null);
    const user = db.updateUser(userId, (u) => {
      u.name = trimmed;
      u.position = position?.trim() || undefined;
    })!;
    if (changes.length) {
      db.logAudit({
        userId: actor.id,
        userName: actor.name,
        action: "Update",
        doctype: "User",
        details: `Updated profile of ${user.email}`,
        resource: user.email,
        changes,
        severity: "info",
        scope: "platform",
      });
    }
    return clone(user);
  },
  async setUserSuspended(userId, suspended) {
    const { actor, target } = assertPlatformAction({ kind: suspended ? "suspend" : "reactivate" }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    db.updateUser(userId, (u) => {
      u.disabled = suspended;
    });
    db.logAudit({
      userId: actor.id,
      userName: actor.name,
      action: suspended ? "Disable" : "Enable",
      doctype: "User",
      details: `${suspended ? "Suspended" : "Reactivated"} ${target.email}`,
      resource: target.email,
      changes: [{ field: "Status", from: suspended ? "Active" : "Suspended", to: suspended ? "Suspended" : "Active" }],
      severity: suspended ? "warning" : "info",
      scope: "platform",
    });
  },
  async setPlatformRole(userId, role) {
    const { actor, target } = assertPlatformAction({ kind: "set_role", next: role }, userId);
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const label = platformRoleLabel;
    const from = label(target.platformRole);
    db.updateUser(userId, (u) => {
      u.platformRole = role;
    });
    db.logAudit({
      userId: actor.id,
      userName: actor.name,
      action: "Update",
      doctype: "Platform role",
      details: `Platform role of ${target.email}: ${from} → ${label(role)}`,
      resource: target.email,
      changes: [{ field: "Platform role", from, to: label(role) }],
      severity: "warning",
      scope: "platform",
    });
  },
  async listWorkspaces() {
    requirePlatformAdmin();
    await delay();
    const ledgers = ws.allLedgers();
    return ws.allWorkspaces().map((workspace, i): PlatformWorkspace => {
      const { subscription } = ledgers[i];
      const members = ws.membersOf(workspace);
      const content = db.contentOf(workspace.id);
      const docs = content.documents.filter((d) => !d.trashedAt);
      return {
        id: workspace.id,
        name: workspace.name,
        createdAt: workspace.createdAt,
        owners: members.filter((u) => u.role === "owner").map((u) => ({ id: u.id, name: u.name, email: u.email })),
        memberCount: members.filter((u) => !u.disabled).length,
        plan: subscription.status === "canceled" ? "Free" : subscription.planName,
        status: workspace.suspended ? "suspended" : "active",
        documents: docs.length,
        storageBytes: docs.reduce((sum, d) => sum + d.sizeBytes, 0),
        ocrJobs: content.jobs.length,
      };
    });
  },
  async listSubscriptions() {
    requirePlatformAdmin();
    await delay();
    return ws.allLedgers().map((ledger) => ledger.subscription);
  },
  async listPayments() {
    requirePlatformAdmin();
    await delay();
    return ws.allLedgers().flatMap((ledger) => ledger.payments).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listInvoices() {
    requirePlatformAdmin();
    await delay();
    return ws.allLedgers().flatMap((ledger) => ledger.invoices).sort((a, b) => b.date.localeCompare(a.date));
  },
  async getUsage(days) {
    requirePlatformAdmin();
    await delay();
    const span = Math.min(90, Math.max(1, Math.round(days)));
    const docs = liveDocuments();
    const jobs = db.listAll("jobs");
    const docOwner = new Map(db.listAll("documents").map((d) => [d.id, d]));
    const byUser = db.getUsers().map((u) => {
      const own = docs.filter((d) => d.ownerId === u.id);
      const ownJobs = jobs.filter((j) => docOwner.get(j.documentId)?.ownerId === u.id);
      return {
        userId: u.id,
        name: u.name,
        email: u.email,
        documents: own.length,
        storageBytes: own.reduce((sum, d) => sum + d.sizeBytes, 0),
        ocrJobs: ownJobs.length,
        pages: ownJobs
          .filter((j) => j.status === "completed")
          .reduce((sum, j) => sum + (docOwner.get(j.documentId)?.pageCount ?? 1), 0),
      };
    });
    const byDay = jobsByDay(span);
    return {
      byDay,
      byUser,
      totals: {
        ocrJobs: byDay.reduce((sum, d) => sum + d.completed + d.failed, 0),
        pages: byDay.reduce((sum, d) => sum + d.pages, 0),
        apiRequests: db.listAll("usageEvents").length,
        storageBytes: docs.reduce((sum, d) => sum + d.sizeBytes, 0),
      },
    };
  },
  async getSystemStatus() {
    requirePlatformAdmin();
    await delay();
    const jobs = db.listAll("jobs");
    const names = new Map(db.listAll("documents").map((d) => [d.id, d.name]));
    const events = db.listAll("usageEvents");
    return {
      jobs: {
        queued: jobs.filter((j) => j.status === "queued").length,
        processing: jobs.filter((j) => j.status === "processing").length,
        failed: jobs.filter((j) => j.status === "failed").length,
        completed: jobs.filter((j) => j.status === "completed").length,
      },
      recentFailures: jobs
        .filter((j) => j.status === "failed")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 10)
        .map((j) => ({
          jobId: j.id,
          documentName: names.get(j.documentId) ?? "Deleted document",
          at: j.updatedAt,
          error: j.errorMessage ?? j.errorCode ?? "Unknown error",
        })),
      apiErrors: events.filter((e) => e.responseStatus >= 400).length,
      apiRequests: events.length,
    };
  },
  async listAuditLogs() {
    requirePlatformAdmin();
    await delay();
    return clone(db.listAll("audit")).sort((a, b) => b.at.localeCompare(a.at));
  },
};

let bootstrapped = false;
function bootstrapStaleJobs(): void {
  if (bootstrapped || typeof window === "undefined") return;
  bootstrapped = true;
  // Saved profile edits / deleted accounts survive reloads and demo resets.
  applyAccountOverlays();
  db.onDemoReset(applyAccountOverlays);
  // Jobs that were running when the page closed carry on, in every workspace.
  for (const { id } of ws.allWorkspaces()) {
    db.inWorkspace(id, () => {
      for (const job of db.listJobs()) {
        if (job.status === "queued" || job.status === "processing") {
          scheduleJobProgress(job.id, job.documentId, job.attempt);
        }
      }
    });
  }
}

export function createMockApi(): Api {
  bootstrapStaleJobs();
  return {
    mode: "mock",
    documents: documentRepository,
    ocr: ocrService,
    assistant: assistantService,
    keys: keysService,
    auth: authService,
    workspaces: workspaceService,
    reports: reportsService,
    billing: {
      async listInvoices() {
        requireStoredUser();
        await delay();
        return ws.activeLedger().invoices;
      },
      async getSubscription() {
        requireStoredUser();
        await delay();
        return ws.activeLedger().subscription;
      },
      async subscribe(input) {
        requireOwner();
        await delay(MOCK_CONFIG.mutationLatencyMs);
        ws.subscribe(input);
        return { redirectUrl: null };
      },
      async listPaymentMethods() {
        requireOwner();
        await delay();
        return ws.paymentMethods();
      },
      async addPaymentMethod(type) {
        requireOwner();
        await delay(MOCK_CONFIG.mutationLatencyMs);
        ws.addPaymentMethod(type);
        return { redirectUrl: null };
      },
      async setDefaultPaymentMethod(id) {
        requireOwner();
        await delay(MOCK_CONFIG.mutationLatencyMs);
        ws.setDefaultPaymentMethod(id);
      },
      async removePaymentMethod(id) {
        requireOwner();
        await delay(MOCK_CONFIG.mutationLatencyMs);
        ws.removePaymentMethod(id);
      },
    },
    preferences: preferencesService,
    account: accountService,
    admin: adminService,
    platform: platformService,
  };
}

// Re-export helpers used by screens for reading the shared store version.
export { db as mockDb };
export type { ExtractedFieldValue, Paginated };
