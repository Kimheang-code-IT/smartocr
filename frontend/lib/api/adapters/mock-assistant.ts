import type { AssistantService, DocumentRepository, OcrService } from "@/lib/api/contracts";
import * as db from "@/lib/mock/db";
import {
  MockApiError,
  type AssistantAction,
  type ChatMessage,
  type ChatThread,
  type Document,
  type Id,
  type User,
} from "@/lib/types";

/**
 * Mock assistant: matches set phrases, no AI model.
 *
 * It answers questions from the open workspace, and can prepare an action
 * (create a folder, run or retry OCR, rename a document). An action is only
 * stored as a proposal; it runs when the user confirms it, through the same
 * services the screens use, so the same rules and checks apply. It never
 * deletes anything.
 */

type Deps = {
  delay: (ms?: number) => Promise<void>;
  newId: (prefix: string) => Id;
  requireUser: () => User;
  documents: DocumentRepository;
  ocr: OcrService;
};

type Reply = { text: string; action?: AssistantAction };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const nowIso = () => new Date().toISOString();
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const statusText = (doc: Document) => doc.ocrStatus.replaceAll("_", " ");
const liveDocuments = () => db.listDocuments().filter((d) => !d.trashedAt);

const HELP = [
  "**Ask about your workspace**",
  "- How many documents are there?",
  "- Which documents failed OCR, or need review?",
  "- Summarize this workspace",
  "",
  "**Ask about one document** (add it with +)",
  "- Its total, number, supplier, status or extracted fields",
  "",
  "**Ask me to do something** (I always check with you first)",
  "- Create a folder called Invoices",
  "- Run OCR on unprocessed documents",
  "- Retry failed OCR",
  "- Rename this document to …",
].join("\n");

// ── Actions ────────────────────────────────────────────────────────────────

const stripQuotes = (value: string) => value.trim().replace(/^["'“”‘’]+|["'“”‘’.!?]+$/g, "").trim();

function propose(text: string, action: Omit<AssistantAction, "status">): Reply {
  return { text, action: { ...action, status: "proposed" } };
}

function ocrAction(type: "run_ocr" | "retry_ocr", docs: Document[]): Reply {
  const verb = type === "run_ocr" ? "Run OCR on" : "Retry OCR on";
  return propose(`I can do that. Check the ${docs.length === 1 ? "document" : "list"} and confirm.`, {
    type,
    title: `${verb} ${plural(docs.length, "document")}`,
    items: docs.map((d) => d.name),
    targetIds: docs.map((d) => d.id),
  });
}

/** An action request in `text`, or null when it's a question. */
function planAction(text: string, doc: Document | undefined): Reply | null {
  if (/^\s*(how|what|why|which|when|who|can i|did|does|is|are)\b/i.test(text)) return null;

  if (/\b(create|make|add|new)\b.*\bfolder\b/i.test(text)) {
    const name = stripQuotes(text.match(/\bfolder\b\s*(?:(?:called|named|for)\b)?\s*:?\s*(.*)$/i)?.[1] ?? "");
    if (!name) return { text: "What should the folder be called? For example: **Create a folder called Invoices**." };
    return propose("I can do that. It will be created in My documents.", {
      type: "create_folder",
      title: "Create a folder",
      items: [name],
      targetIds: [],
      value: name,
    });
  }

  if (/\brename\b/i.test(text)) {
    if (!doc) return { text: "Add the document you want to rename with **+**, then ask me again." };
    let name = stripQuotes(text.match(/\brename\b.*?\bto\b\s*(.+)$/i)?.[1] ?? "");
    if (!name) return { text: "What's the new name? For example: **Rename this document to October invoice**." };
    const extension = doc.name.match(/\.[^.]+$/)?.[0] ?? "";
    if (extension && !name.toLowerCase().endsWith(extension.toLowerCase())) name += extension;
    return propose("I can do that.", {
      type: "rename_document",
      title: "Rename a document",
      items: [`${doc.name} → ${name}`],
      targetIds: [doc.id],
      value: name,
    });
  }

  if (/\b(retry|rerun|re-run)\b/i.test(text)) {
    const failed = (doc ? [doc] : liveDocuments()).filter((d) => d.ocrStatus === "failed");
    if (!failed.length) {
      return { text: doc ? `**${doc.name}** didn't fail OCR (status: ${statusText(doc)}).` : "No documents have failed OCR." };
    }
    return ocrAction("retry_ocr", failed);
  }

  if (/\b(run|start|process)\b.*\b(ocr|documents?|files?|this|it)\b/i.test(text)) {
    if (doc) {
      if (["queued", "processing"].includes(doc.ocrStatus)) return { text: `OCR is already running for **${doc.name}**.` };
      return ocrAction("run_ocr", [doc]);
    }
    const waiting = liveDocuments().filter((d) => d.ocrStatus === "not_processed");
    return waiting.length ? ocrAction("run_ocr", waiting) : { text: "Every document has already been through OCR." };
  }
  return null;
}

async function perform(action: AssistantAction, deps: Deps): Promise<string> {
  const name = action.value ?? "";
  switch (action.type) {
    case "create_folder":
      await deps.documents.createFolder(null, name);
      return `Done. The folder **${name}** is in My documents.`;
    case "rename_document":
      await deps.documents.rename(action.targetIds[0], name);
      return `Done. The document is now called **${name}**.`;
    case "run_ocr":
    case "retry_ocr": {
      const results = await Promise.allSettled(
        action.targetIds.map((id) => {
          const last = db.getLatestJobForDocument(id);
          return action.type === "retry_ocr" && last?.status === "failed" ? deps.ocr.retry(last.id) : deps.ocr.start(id);
        }),
      );
      const failures = results.flatMap((r, i) =>
        r.status === "rejected" ? [`- ${action.items[i]}: ${r.reason instanceof Error ? r.reason.message : "failed"}`] : [],
      );
      const started = results.length - failures.length;
      if (!started) throw new Error(`OCR couldn't start:\n${failures.join("\n")}`);
      return [
        `OCR started for ${plural(started, "document")}. Results appear in Documents when each one finishes.`,
        ...(failures.length ? ["\nThese couldn't start:", ...failures] : []),
      ].join("\n");
    }
  }
}

// ── Answers ────────────────────────────────────────────────────────────────

function describeDocument(doc: Document): string {
  const fields = Object.entries({ ...doc.extractedFields, ...doc.correctedFields }).filter(
    ([, value]) => value != null && typeof value !== "object",
  );
  const label = (key: string) => key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return [
    `**${doc.name}** · ${statusText(doc)}`,
    doc.extractedText ? `\n> ${doc.extractedText.split("\n").slice(0, 6).join("\n> ")}` : "",
    fields.length
      ? `\n**Extracted fields**\n${fields.map(([key, value]) => `- ${label(key)}: ${String(value)}`).join("\n")}`
      : "\nNo fields have been extracted yet.",
  ]
    .filter(Boolean)
    .join("\n");
}

function answerAboutDocument(prompt: string, doc: Document): string {
  const fields = { ...doc.extractedFields, ...doc.correctedFields };
  const pick = (re: RegExp) => {
    const key = Object.keys(fields).find((k) => re.test(k));
    return key ? fields[key] : undefined;
  };
  if (/\b(total|amount|sum|how much)\b/.test(prompt)) {
    const total = pick(/^(grand_)?total/) ?? pick(/total/) ?? pick(/amount/);
    return total != null
      ? `The total on **${doc.name}** is **${`${String(total)} ${String(fields["currency"] ?? "")}`.trim()}**.`
      : `I couldn't find a total on **${doc.name}**.`;
  }
  if (/\b(number|invoice no|reference)\b/.test(prompt)) {
    const number = pick(/number|_no\b/);
    return number != null
      ? `The document number on **${doc.name}** is **${String(number)}**.`
      : `I couldn't find a document number on **${doc.name}**.`;
  }
  if (/\b(supplier|merchant|vendor|from whom|who)\b/.test(prompt)) {
    const who = pick(/supplier|merchant/) ?? pick(/applicant/);
    return who != null ? `**${doc.name}** names **${String(who)}**.` : `I couldn't find a supplier or merchant on **${doc.name}**.`;
  }
  if (/\b(status|state|progress)\b/.test(prompt)) return `The OCR status of **${doc.name}** is **${statusText(doc)}**.`;
  if (/\b(summar\w*|what|show|list|fields?|extract\w*|content)\b/.test(prompt)) return describeDocument(doc);
  return `I can tell you the total, number, supplier, status or extracted fields of **${doc.name}**, run OCR on it, or rename it.`;
}

function listByStatus(status: Document["ocrStatus"], some: string, none: string): string {
  const docs = liveDocuments().filter((d) => d.ocrStatus === status);
  if (!docs.length) return none;
  return `${plural(docs.length, "document")} ${some}:\n${docs.map((d) => `- ${d.name}`).join("\n")}`;
}

function buildReply(text: string, documentId: Id | null): Reply {
  const doc = documentId ? db.getDocument(documentId) : undefined;
  if (documentId && !doc) return { text: "I can't find that document any more. It may have been deleted." };
  if (doc?.trashedAt) return { text: "That document is in the trash. Restore it first, or ask about another one." };

  const planned = planAction(text, doc);
  if (planned) return planned;

  const prompt = text.toLowerCase();
  if (/\b(help|what can you|capabilit\w*|how do)\b/.test(prompt)) return { text: HELP };
  if (doc) return { text: answerAboutDocument(prompt, doc) };

  if (/\bfailed\b/.test(prompt)) return { text: listByStatus("failed", "failed OCR", "No documents have failed OCR.") };
  if (/\breview\b/.test(prompt)) {
    return { text: listByStatus("needs_review", "to review", "No documents are waiting for review.") };
  }
  if (/\b(summar\w*|overview)\b/.test(prompt)) {
    const docs = liveDocuments();
    const counts = new Map<string, number>();
    for (const d of docs) counts.set(statusText(d), (counts.get(statusText(d)) ?? 0) + 1);
    return {
      text: docs.length
        ? `This workspace has **${plural(docs.length, "document")}**:\n${[...counts].map(([s, n]) => `- ${s}: ${n}`).join("\n")}`
        : "This workspace has no documents yet.",
    };
  }
  if (/\b(how many|count|total documents|files)\b/.test(prompt)) {
    const folders = db.listFolders().filter((f) => !f.trashedAt).length;
    return { text: `This workspace has **${plural(liveDocuments().length, "document")}** in **${plural(folders, "folder")}**. Trash isn't counted.` };
  }
  return { text: `I can't answer that yet. Here's what I can do:\n\n${HELP}` };
}

// ── Service ────────────────────────────────────────────────────────────────

export function createMockAssistant(deps: Deps): AssistantService {
  /** A proposal in the open workspace that nobody has answered yet. */
  const openProposal = (messageId: Id): { message: ChatMessage; action: AssistantAction } => {
    const message = db.contentOf(db.getActiveWorkspaceId()).messages.find((m) => m.id === messageId);
    if (!message?.action) throw new MockApiError("not_found", "That action was not found.", 404);
    if (message.action.status !== "proposed") {
      throw new MockApiError("conflict", "That action was already answered.", 409);
    }
    return { message, action: message.action };
  };

  return {
    async listThreads() {
      deps.requireUser();
      await deps.delay();
      return clone(db.listThreads()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async getThread(threadId) {
      deps.requireUser();
      await deps.delay();
      const thread = db.getThread(threadId);
      if (!thread) throw new MockApiError("not_found", "Conversation not found.", 404);
      return { thread: clone(thread), messages: clone(db.listMessages(threadId)) };
    },

    async send(input) {
      deps.requireUser();
      const text = input.text.trim();
      if (!text) throw new MockApiError("validation", "Message cannot be empty.");
      const documentId = input.documentId ?? null;
      const workspaceId = db.getActiveWorkspaceId();
      await deps.delay(650);

      let result: Awaited<ReturnType<AssistantService["send"]>> | undefined;
      // The user may have opened another workspace while waiting.
      db.inWorkspace(workspaceId, () => {
        let threadId = input.threadId ?? null;
        if (threadId && !db.getThread(threadId)) throw new MockApiError("not_found", "Conversation not found.", 404);
        if (!threadId) {
          const thread: ChatThread = {
            id: deps.newId("thread"),
            title: text.length > 42 ? `${text.slice(0, 42)}…` : text,
            createdAt: nowIso(),
            updatedAt: nowIso(),
            documentId,
          };
          db.insertThread(thread);
          threadId = thread.id;
        }
        db.mutateThread(threadId, (t) => {
          t.updatedAt = nowIso();
          t.documentId ??= documentId;
        });
        const base = { threadId, documentId, mock: true };
        const userMessage: ChatMessage = { ...base, id: deps.newId("msg"), role: "user", text, createdAt: nowIso() };
        const assistantMessage: ChatMessage = {
          ...base,
          ...buildReply(text, documentId),
          id: deps.newId("msg"),
          role: "assistant",
          createdAt: nowIso(),
        };
        db.insertMessage(userMessage);
        db.insertMessage(assistantMessage);
        result = clone({ threadId, userMessage, assistantMessage });
      });
      return result!;
    },

    async runAction(messageId) {
      deps.requireUser();
      const { message, action } = openProposal(messageId);
      const workspaceId = db.getActiveWorkspaceId();
      action.status = "running"; // before any await: a second click is refused
      db.notifyDataChanged();

      let text: string;
      let status: AssistantAction["status"] = "done";
      try {
        text = await perform(action, deps);
      } catch (error) {
        status = "failed";
        text = error instanceof Error ? error.message : "Something went wrong.";
      }
      db.inWorkspace(workspaceId, () => {
        action.status = status;
        db.insertMessage({
          id: deps.newId("msg"),
          threadId: message.threadId,
          role: "assistant",
          text,
          createdAt: nowIso(),
          documentId: message.documentId,
          mock: true,
        });
      });
    },

    async cancelAction(messageId) {
      deps.requireUser();
      openProposal(messageId).action.status = "cancelled";
      db.notifyDataChanged();
    },
  };
}
