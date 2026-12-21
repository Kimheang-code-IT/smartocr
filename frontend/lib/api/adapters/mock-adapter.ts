import { UPLOAD_LIMITS, MOCK_CONFIG } from "@/lib/config/env";
import {
  compareNames,
  fileExtension,
  stableHash,
} from "@/lib/formatters";
import * as db from "@/lib/mock/db";
import { OWNER_USER } from "@/lib/mock/fixtures";
import type { Api, ApiKeyService, AdminService, AssistantService, AuthService, DocumentRepository, OcrService, PreferencesService, ReportsService } from "@/lib/api/contracts";
import {
  MockApiError,
  type ActivityEvent,
  type ApiKeyCreateResult,
  type AuditLogEntry,
  type ChatMessage,
  type ChatThread,
  type Document,
  type DocumentCategory,
  type ExtractedFieldValue,
  type FileSystemItem,
  type Folder,
  type Id,
  type OcrJob,
  type Paginated,
  type Preferences,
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
      new MockApiError("conflict", "Mock service temporarily unavailable (debug switch). Try again.", 503),
    );
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    await delay(80);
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
      ownerId: OWNER_USER.id,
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
    if (!UPLOAD_LIMITS.acceptedExtensions.includes(ext as never) &&
        !UPLOAD_LIMITS.acceptedMime.includes(input.mimeType as never)) {
      throw new MockApiError(
        "unsupported_type",
        `"${ext || name}" is not supported. Accepted: ${UPLOAD_LIMITS.acceptedExtensions.join(", ")}.`,
        415,
      );
    }
    if (input.sizeBytes > UPLOAD_LIMITS.maxFileBytes) {
      throw new MockApiError(
        "too_large",
        `${name} exceeds the ${Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024)} MB demo limit.`,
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
      ownerId: OWNER_USER.id,
      source: input.source,
      category: "other",
      ocrStatus: "not_processed",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      trashedAt: null,
      previewFixtureUrl: input.previewFixtureUrl ?? "/demo/sample-invoice.pdf",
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
        "This scan is unreadable, so extraction failed. Use Retry to attempt recovery.",
    };
  }
  if (doc.ocrOutcome === "needs_review") return { status: "needs_review" };
  return { status: "completed" };
}

function scheduleJobProgress(jobId: Id, documentId: Id, attempt: number): void {
  const doc = db.getDocument(documentId);
  if (!doc) return;
  const outcome = resolveOutcome(doc, attempt);

  setTimeout(() => {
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

  setTimeout(() => {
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

function startJob(documentId: Id, attempt: number): OcrJob {
  const job: OcrJob = {
    id: newId("job"),
    documentId,
    status: "queued",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    attempt,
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
  async start(documentId) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const doc = requireDocument(documentId);
    if (doc.trashedAt) {
      throw new MockApiError("forbidden", "Restore this document from the trash before running OCR.", 403);
    }
    const existing = db.getLatestJobForDocument(documentId);
    if (existing && ["queued", "processing"].includes(existing.status)) {
      throw new MockApiError(
        "conflict",
        "OCR is already queued or running for this document. Open the Extraction queue to follow it.",
        409,
      );
    }
    return startJob(documentId, 1);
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
    return startJob(doc.id, job.attempt + 1);
  },
};

// ── Assistant (deterministic fixture-backed demo replies) ──────────────────

function formatFieldLabel(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function describeDocument(doc: Document): string {
  const fields = doc.extractedFields ?? {};
  const lines = Object.entries(fields)
    .slice(0, 8)
    .map(([key, value]) => `- **${formatFieldLabel(key)}:** ${value === null || value === undefined ? "Not found" : String(value)}`);
  return [
    `**${doc.name}**`,
    doc.extractedText ? `\nExtracted text (demo fixture):\n> ${doc.extractedText.split("\n").slice(0, 6).join("\n> ")}` : "",
    lines.length ? "\n\nExtracted fields:\n" + lines.join("\n") : "",
    "\n\n_Demo assistant — generated from mock fixture data, not a live model._",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildMockReply(text: string, documentId: Id | null): string {
  const prompt = text.toLowerCase();
  const doc = documentId ? db.getDocument(documentId) : undefined;

  if (doc?.trashedAt) {
    return "This document is in the trash, so its demo content is not available. Restore it first, or ask about another document.";
  }
  if (!doc && documentId) {
    return "The selected document could not be found in the demo data (it may have been deleted). Context was cleared.";
  }

  if (doc) {
    const fields = doc.extractedFields ?? {};
    const pick = (re: RegExp) => {
      const key = Object.keys(fields).find((k) => re.test(k));
      return key ? fields[key] : undefined;
    };
    if (/\b(total|amount|sum|how much)\b/.test(prompt)) {
      const total = pick(/total/) ?? pick(/amount/);
      return total != null
        ? `The extracted **total** for **${doc.name}** is **${total} ${fields["currency"] ?? ""}**.`
        : `No total field was found for **${doc.name}**. The mock extraction shows "Not found" — the scan fixture is incomplete.`;
    }
    if (/\b(number|invoice no|reference)\b/.test(prompt)) {
      const number = pick(/number|_no\b/);
      return number
        ? `The document number for **${doc.name}** is **${number}**.`
        : `I could not find a document number field for **${doc.name}**.`;
    }
    if (/\b(supplier|merchant|vendor|from whom|who)\b/.test(prompt)) {
      const who = pick(/supplier|merchant/) ?? pick(/applicant/);
      return who
        ? `**${doc.name}** lists **${who}** as the ${fields["supplier"] ? "supplier" : "applicant"}.`
        : `No supplier/merchant field was extracted for **${doc.name}**.`;
    }
    if (/\b(status|state|progress)\b/.test(prompt)) {
      return `**${doc.name}** is currently **${doc.ocrStatus.replaceAll("_", " ")}** in the demo dataset.`;
    }
    if (/\b(summar|what|show|list|field|extract|content)\b/.test(prompt)) {
      return describeDocument(doc);
    }
    return `I have the demo fixture for **${doc.name}** (status: ${doc.ocrStatus.replaceAll("_", " ")}), but I can answer totals, document numbers, suppliers, status and field summaries. Try one of those.`;
  }

  // No document context: answer from the shared dataset.
  if (/\b(how many|count|total documents|files)\b/.test(prompt)) {
    const files = db.listDocuments().filter((d) => !d.trashedAt).length;
    const folders = db.listFolders().filter((f) => !f.trashedAt).length;
    return `The demo workspace currently has **${files} documents** across **${folders} folders** (trash excluded).`;
  }
  if (/\bfailed\b/.test(prompt)) {
    const failed = db.listDocuments().filter((d) => !d.trashedAt && d.ocrStatus === "failed");
    if (!failed.length) return "No documents are currently in a failed OCR state in the demo data.";
    return `${failed.length} document(s) failed OCR in the demo data:\n${failed.map((d) => `- ${d.name}`).join("\n")}\n\nOpen the Extraction queue to retry them. _Demo assistant (mock data)._`;
  }
  if (/\b(help|what can you|capabilit|how do)\b/.test(prompt)) {
    return [
      "**Demo assistant capabilities (mock):**",
      "- With a document selected: totals, document numbers, suppliers, OCR status, extracted-field summaries.",
      "- Without context: document/folder counts, failed documents, demo guidance.",
      "- Everything is derived from the shared mock repository — no live AI model is connected.",
    ].join("\n");
  }
  return "Demo assistant: this answer is not available without a connected AI model. The frontend ships with deterministic fixture-based replies only.";
}

const assistantService: AssistantService = {
  async listThreads() {
    await delay();
    return JSON.parse(JSON.stringify(db.listThreads())) as ChatThread[];
  },
  async getThread(threadId) {
    await delay();
    const thread = db.getThread(threadId);
    if (!thread) throw new MockApiError("not_found", "Conversation not found.", 404);
    return {
      thread: JSON.parse(JSON.stringify(thread)) as ChatThread,
      messages: JSON.parse(JSON.stringify(db.listMessages(threadId))) as ChatMessage[],
    };
  },
  async send(input) {
    await delay(650);
    const text = input.text.trim();
    if (!text) {
      throw new MockApiError("validation", "Message cannot be empty.");
    }
    const docId = input.documentId ?? null;
    let threadId = input.threadId ?? null;
    if (!threadId) {
      const thread: ChatThread = {
        id: newId("thread"),
        title: text.length > 42 ? `${text.slice(0, 42)}…` : text,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        documentId: docId,
      };
      db.insertThread(thread);
      threadId = thread.id;
    } else if (!db.getThread(threadId)) {
      throw new MockApiError("not_found", "Conversation not found.", 404);
    }
    db.mutateThread(threadId, (t) => {
      t.updatedAt = nowIso();
      if (docId && !t.documentId) t.documentId = docId;
    });
    const userMessage: ChatMessage = {
      id: newId("msg"),
      threadId: threadId!,
      role: "user",
      text,
      createdAt: nowIso(),
      documentId: docId,
      mock: true,
    };
    db.insertMessage(userMessage);

    const assistantMessage: ChatMessage = {
      id: newId("msg"),
      threadId: threadId!,
      role: "assistant",
      text: buildMockReply(text, docId),
      createdAt: nowIso(),
      documentId: docId,
      mock: true,
    };
    db.insertMessage(assistantMessage);
    return { threadId: threadId!, userMessage, assistantMessage };
  },
};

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
    const oneTimeSecret = `demo_sk_${random.slice(0, 24)}`;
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
    db.logActivity({ type: "key_created", message: `API key "${trimmed}" created (demo)` });
    return { summary, oneTimeSecret };
  },
  async revoke(id) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    db.mutateApiKey(id, (k) => {
      k.status = "revoked";
    });
    const key = db.listApiKeys().find((k) => k.id === id);
    db.logActivity({ type: "key_revoked", message: `API key "${key?.label ?? id}" revoked (demo)` });
  },
  async rotate(id) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const original = db.listApiKeys().find((k) => k.id === id);
    if (!original) throw new MockApiError("not_found", "Key not found.", 404);
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().replaceAll("-", "")
        : `${Date.now()}`;
    const oneTimeSecret = `demo_sk_${random.slice(0, 24)}`;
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
    db.logActivity({ type: "key_created", message: `API key "${summary.label}" rotated (demo)` });
    return { summary, oneTimeSecret };
  },
};

// ── Auth ───────────────────────────────────────────────────────────────────

const authUsers = () => db.getUsers();

const authService: AuthService = {
  async listUsers() {
    await delay(60);
    return JSON.parse(JSON.stringify(db.getUsers())) as User[];
  },
  async getSession() {
    await delay(80);
    const raw =
      typeof window !== "undefined" ? window.localStorage.getItem(MOCK_CONFIG.sessionStorageKey) : null;
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Session;
      return parsed?.user?.email ? parsed : null;
    } catch {
      return null;
    }
  },
  async login({ email, password }) {
    await delay(400);
    if (!email.trim() || !email.includes("@")) {
      throw new MockApiError("invalid_credentials", "Enter a valid email address.");
    }
    if (password.length < 8) {
      throw new MockApiError("invalid_credentials", "Password must be at least 8 characters (demo requirement).");
    }
    const match =
      authUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase()) ?? OWNER_USER;
    const session: Session = { user: match, signInAt: nowIso(), demo: true };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MOCK_CONFIG.sessionStorageKey, JSON.stringify(session));
    }
    return session;
  },
  async signup({ name, email, password }) {
    await delay(450);
    if (!name.trim()) throw new MockApiError("validation", "Name cannot be empty.");
    if (!email.trim() || !email.includes("@")) {
      throw new MockApiError("invalid_credentials", "Enter a valid email address.");
    }
    if (password.length < 8) {
      throw new MockApiError("invalid_credentials", "Password must be at least 8 characters (demo requirement).");
    }
    const existing = authUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    const user = existing ?? OWNER_USER;
    const session: Session = { user, signInAt: nowIso(), demo: true };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MOCK_CONFIG.sessionStorageKey, JSON.stringify(session));
    }
    return session;
  },
  async logout() {
    await delay(150);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(MOCK_CONFIG.sessionStorageKey);
    }
  },
};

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
      caption: "Illustrative sample data — generated from the shared mock repository, not measured production metrics.",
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
          "OCR accuracy has not been benchmarked in this demo. Any accuracy claim would require a labelled evaluation set — see the thesis methodology chapter.",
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
      quotaLimit: 500,
      quotaUsed: events.length,
      byDay: [...byDayMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({ date, ...v })),
      byEndpoint: [...endpointMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([endpoint, requests]) => ({ endpoint, requests })),
      caption: "Demo usage dataset — simulated requests for the developer console preview.",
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

const preferencesService: PreferencesService = {
  async get() {
    await delay(60);
    if (typeof window === "undefined") return db.getPreferences();
    try {
      const raw = window.localStorage.getItem(MOCK_CONFIG.preferencesStorageKey);
      if (raw) {
        return db.setPreferences({ ...db.getPreferences(), ...(JSON.parse(raw) as Preferences) });
      }
    } catch {
      // Corrupt demo preferences fall back to defaults.
    }
    return db.getPreferences();
  },
  async set(next) {
    await delay(120);
    const saved = db.setPreferences(next);
    try {
      window.localStorage.setItem(MOCK_CONFIG.preferencesStorageKey, JSON.stringify(saved));
    } catch {
      // Storage may be unavailable (private mode); demo continues in-memory.
    }
    return saved;
  },
};

// ── Administration (User Management / Roles / Archive / Audit) ─────────────

/** Current demo actor — the owner fixture acts as the admin in the mock. */
function auditActor(): { userId: Id; userName: string } {
  const user = db.getUsers().find((u) => u.id === OWNER_USER.id) ?? OWNER_USER;
  return { userId: user.id, userName: user.name };
}

const adminService: AdminService = {
  async listUsers() {
    await delay(80);
    return JSON.parse(JSON.stringify(db.getUsers())) as User[];
  },
  async inviteUser({ name, email, role, position }) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedName) throw new MockApiError("empty_name", "Name cannot be empty.");
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      throw new MockApiError("validation", "Enter a valid email address.");
    }
    if (db.getUsers().some((u) => u.email.toLowerCase() === trimmedEmail)) {
      throw new MockApiError(
        "duplicate_name",
        `A user with "${trimmedEmail}" already exists in this workspace.`,
        409,
      );
    }
    const user: User = {
      id: newId("u"),
      name: trimmedName,
      email: trimmedEmail,
      role,
      position: position?.trim() || undefined,
      disabled: false,
      lastLoginAt: null,
    };
    db.insertUser(user);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Create",
      doctype: "User",
      details: `Invited ${user.name} (${user.email}) as ${role}`,
      severity: "info",
    });
    return JSON.parse(JSON.stringify(user)) as User;
  },
  async updateRole(userId, role) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const user = db.updateUser(userId, (u) => {
      u.role = role;
    });
    if (!user) throw new MockApiError("not_found", "User was not found.", 404);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Update",
      doctype: "User",
      details: `Changed role of ${user.name} (${user.email}) to ${role}`,
      severity: "warning",
    });
  },
  async setDisabled(userId, disabled) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const user = db.updateUser(userId, (u) => {
      u.disabled = disabled;
    });
    if (!user) throw new MockApiError("not_found", "User was not found.", 404);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: disabled ? "Disable" : "Enable",
      doctype: "User",
      details: `${disabled ? "Disabled" : "Enabled"} account ${user.name} (${user.email})`,
      severity: "warning",
    });
  },
  async removeUser(userId) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const user = db.getUsers().find((u) => u.id === userId);
    if (!user) throw new MockApiError("not_found", "User was not found.", 404);
    if (user.role === "owner") {
      throw new MockApiError(
        "forbidden",
        "Owners cannot be removed in the demo — change their role first.",
        403,
      );
    }
    db.removeUser(userId);
    const actor = auditActor();
    db.logAudit({
      ...actor,
      action: "Delete",
      doctype: "User",
      details: `Removed user ${user.name} (${user.email})`,
      severity: "critical",
    });
  },
  async listRoles() {
    await delay(80);
    return JSON.parse(JSON.stringify(db.listRoles())) as RoleDefinition[];
  },
  async updateRolePermissions(roleId, permissions) {
    await delay(MOCK_CONFIG.mutationLatencyMs);
    const role = db.listRoles().find((r) => r.id === roleId);
    if (!role) throw new MockApiError("not_found", "Role was not found.", 404);
    if (role.system) {
      throw new MockApiError(
        "forbidden",
        "System roles (Owner, Member, Viewer) are read-only in the demo.",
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
      severity: "warning",
    });
    return JSON.parse(JSON.stringify(next)) as RoleDefinition;
  },
  async listArchive() {
    await delay(80);
    return JSON.parse(JSON.stringify(db.listTrashedItems())) as (Folder | Document)[];
  },
  async listAuditLogs() {
    await delay(80);
    return JSON.parse(JSON.stringify(db.listAudit())) as AuditLogEntry[];
  },
};

// ── Adapter bootstrap: advance stale seeded jobs once per load ─────────────

let bootstrapped = false;
function bootstrapStaleJobs(): void {
  if (bootstrapped || typeof window === "undefined") return;
  bootstrapped = true;
  for (const job of db.listJobs()) {
    if (job.status === "queued" || job.status === "processing") {
      scheduleJobProgress(job.id, job.documentId, job.attempt);
    }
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
    reports: reportsService,
    preferences: preferencesService,
    admin: adminService,
  };
}

// Re-export helpers used by screens for reading the shared store version.
export { db as mockDb };
export type { ExtractedFieldValue, Paginated };
