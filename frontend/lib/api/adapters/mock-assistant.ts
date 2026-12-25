import { MOCK_CONFIG } from "@/lib/config/env";
import { canRunOcr } from "@/lib/formatters";
import { khmerToRequest, languageOf, PHRASES, type Phrases } from "@/lib/api/adapters/assistant-phrases";
import type { AssistantService, DocumentRepository, OcrService } from "@/lib/api/contracts";
import * as db from "@/lib/mock/db";
import {
  MockApiError,
  type AssistantAction,
  type AssistantBlock,
  type ChatMessage,
  type ChatThread,
  type Document,
  type Id,
  type User,
} from "@/lib/types";

/**
 * Mock assistant: matches set phrases, no AI model. It answers in the language
 * of the question, English or Khmer (assistant-phrases.ts).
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

type Reply = Pick<ChatMessage, "text" | "action" | "blocks" | "suggestions">;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const nowIso = () => new Date().toISOString();
const documentsBlock = (docs: Document[]): AssistantBlock => ({
  type: "documents",
  documents: docs.map((d) => ({ id: d.id, name: d.name, mimeType: d.mimeType, status: d.ocrStatus })),
});
const documentQuestions = ({ ask }: Phrases) => [ask.fields, ask.total, ask.supplier];
const workspaceQuestions = ({ ask }: Phrases) => [ask.summary, ask.review, ask.failed];
const liveDocuments = () => db.listDocuments().filter((d) => !d.trashedAt);

// ── Actions ────────────────────────────────────────────────────────────────

const stripQuotes = (value: string) => value.trim().replace(/^["'“”‘’«]+|["'“”‘’».!?។]+$/g, "").trim();

function propose(text: string, action: Omit<AssistantAction, "status">): Reply {
  return { text, action: { ...action, status: "proposed" } };
}

function ocrAction(type: "run_ocr" | "retry_ocr", docs: Document[], say: Phrases): Reply {
  return propose(say.confirmOcr(docs.length), {
    type,
    title: say.actionTitle(type, docs.length),
    items: docs.map((d) => d.name),
    targetIds: docs.map((d) => d.id),
  });
}

/** An action request in `text`, or null when it's a question. */
function planAction(text: string, doc: Document | undefined, say: Phrases): Reply | null {
  if (/^\s*(how|what|why|which|when|who|can i|did|does|is|are)\b/i.test(text)) return null;

  if (/\b(create|make|add|new)\b.*\bfolder\b/i.test(text)) {
    const name = stripQuotes(text.match(/\bfolder\b\s*(?:(?:called|named|for)\b)?\s*:?\s*(.*)$/i)?.[1] ?? "");
    if (!name) return { text: say.folderName };
    return propose(say.confirmFolder, {
      type: "create_folder",
      title: say.actionTitle("create_folder", 1),
      items: [name],
      targetIds: [],
      value: name,
    });
  }

  if (/\brename\b/i.test(text)) {
    if (!doc) return { text: say.renameWhich };
    let name = stripQuotes(text.match(/\brename\b.*?\bto\b\s*(.+)$/i)?.[1] ?? "");
    if (!name) return { text: say.renameTo };
    const extension = doc.name.match(/\.[^.]+$/)?.[0] ?? "";
    if (extension && !name.toLowerCase().endsWith(extension.toLowerCase())) name += extension;
    return propose(say.confirmRename, {
      type: "rename_document",
      title: say.actionTitle("rename_document", 1),
      items: [`${doc.name} → ${name}`],
      targetIds: [doc.id],
      value: name,
    });
  }

  if (/\b(retry|rerun|re-run)\b/i.test(text)) {
    const failed = (doc ? [doc] : liveDocuments()).filter((d) => d.ocrStatus === "failed");
    if (!failed.length) {
      return { text: doc ? say.didNotFail(doc.name, say.status(doc.ocrStatus)) : say.noneFailed };
    }
    return ocrAction("retry_ocr", failed, say);
  }

  if (/\b(run|start|process)\b.*\b(ocr|documents?|files?|this|it)\b/i.test(text)) {
    if (doc) {
      if (["queued", "processing"].includes(doc.ocrStatus)) return { text: say.alreadyRunning(doc.name) };
      return canRunOcr(doc) ? ocrAction("run_ocr", [doc], say) : { text: say.cannotRead(doc.name) };
    }
    const waiting = liveDocuments().filter((d) => d.ocrStatus === "not_processed" && canRunOcr(d));
    return waiting.length ? ocrAction("run_ocr", waiting, say) : { text: say.allRead };
  }
  return null;
}

async function perform(action: AssistantAction, deps: Deps, say: Phrases): Promise<Reply> {
  const name = action.value ?? "";
  switch (action.type) {
    case "create_folder": {
      const folder = await deps.documents.createFolder(null, name);
      return { text: say.folderDone, blocks: [{ type: "folder", id: folder.id, name: folder.name }] };
    }
    case "rename_document": {
      await deps.documents.rename(action.targetIds[0], name);
      const doc = db.getDocument(action.targetIds[0]);
      return { text: say.renameDone, blocks: doc ? [documentsBlock([doc])] : [] };
    }
    case "run_ocr":
    case "retry_ocr": {
      const results = await Promise.allSettled(
        action.targetIds.map((id) => {
          const last = db.getLatestJobForDocument(id);
          return action.type === "retry_ocr" && last?.status === "failed" ? deps.ocr.retry(last.id) : deps.ocr.start(id);
        }),
      );
      const failures = results.flatMap((r, i) =>
        r.status === "rejected" ? [`- ${action.items[i]}: ${r.reason instanceof Error ? r.reason.message : say.wentWrong}`] : [],
      );
      const started = results.length - failures.length;
      if (!started) throw new Error(`${say.allFailed}\n${failures.join("\n")}`);
      const running = action.targetIds.filter((_, i) => results[i].status === "fulfilled").flatMap((id) => db.getDocument(id) ?? []);
      return {
        text: [
          say.ocrStarted(started),
          ...(failures.length ? [`\n${say.someFailed}`, ...failures] : []),
        ].join("\n"),
        blocks: [documentsBlock(running)],
      };
    }
  }
}

// ── Answers ────────────────────────────────────────────────────────────────

function describeDocument(doc: Document, say: Phrases): Reply {
  const fields = Object.entries({ ...doc.extractedFields, ...doc.correctedFields })
    // "text" is the whole corrected page, not a field.
    .filter(([key, value]) => key !== "text" && value != null && typeof value !== "object")
    .map(([key, value]) => ({ label: say.fieldLabel(key), value: String(value) }));
  return {
    text: fields.length ? say.fieldsFound(fields.length) : say.noFields,
    blocks: [
      documentsBlock([doc]),
      ...(fields.length ? [{ type: "fields" as const, fields }] : []),
      ...(doc.extractedText ? [{ type: "excerpt" as const, text: doc.extractedText.split("\n").slice(0, 6).join("\n") }] : []),
    ],
  };
}

function answerAboutDocument(prompt: string, doc: Document, say: Phrases): Reply {
  const fields = { ...doc.extractedFields, ...doc.correctedFields };
  const about = (text: string): Reply => ({ text, blocks: [documentsBlock([doc])] });
  const pick = (re: RegExp) => {
    const key = Object.keys(fields).find((k) => re.test(k));
    return key ? fields[key] : undefined;
  };
  if (/\b(total|amount|sum|how much)\b/.test(prompt)) {
    const total = pick(/^(grand_)?total/) ?? pick(/total/) ?? pick(/amount/);
    return about(
      total != null
        ? say.total(doc.name, `${String(total)} ${String(fields["currency"] ?? "")}`.trim())
        : say.noTotal(doc.name),
    );
  }
  if (/\b(number|invoice no|reference)\b/.test(prompt)) {
    const number = pick(/number|_no\b/);
    return about(
      number != null
        ? say.number(doc.name, String(number))
        : say.noNumber(doc.name),
    );
  }
  if (/\b(supplier|merchant|vendor|from whom|who)\b/.test(prompt)) {
    const who = pick(/supplier|merchant/) ?? pick(/applicant/);
    return about(
      who != null ? say.supplier(doc.name, String(who)) : say.noSupplier(doc.name),
    );
  }
  if (/\b(status|state|progress)\b/.test(prompt)) return about(say.statusOf(doc.name, say.status(doc.ocrStatus)));
  if (/\b(summar\w*|what|show|list|fields?|extract\w*|content)\b/.test(prompt)) return describeDocument(doc, say);
  return about(say.aboutDocument(doc.name));
}

function listByStatus(status: "failed" | "needs_review", say: Phrases): Reply {
  const docs = liveDocuments().filter((d) => d.ocrStatus === status);
  const failed = status === "failed";
  if (!docs.length) return { text: failed ? say.noneFailed : say.noneToReview, suggestions: workspaceQuestions(say) };
  return {
    text: failed ? say.failedList(docs.length) : say.reviewList(docs.length),
    blocks: [documentsBlock(docs)],
    suggestions: failed ? [say.ask.retry, say.ask.review] : [say.ask.failed, say.ask.summary],
  };
}

function buildReply(asked: string, documentId: Id | null): Reply {
  const language = languageOf(asked);
  const say = PHRASES[language];
  const doc = documentId ? db.getDocument(documentId) : undefined;
  if (documentId && !doc) return { text: say.documentGone };
  if (doc?.trashedAt) return { text: say.documentTrashed };

  const text = language === "km" ? khmerToRequest(asked, !!doc) : asked;
  const planned = planAction(text, doc, say);
  if (planned) return planned;

  const prompt = text.toLowerCase();
  if (/\b(help|what can you|capabilit\w*|how do)\b/.test(prompt)) {
    return { text: say.help, suggestions: doc ? documentQuestions(say) : workspaceQuestions(say) };
  }
  if (doc) return { ...answerAboutDocument(prompt, doc, say), suggestions: documentQuestions(say) };

  if (/\bfailed\b/.test(prompt)) return listByStatus("failed", say);
  if (/\breview\b/.test(prompt)) return listByStatus("needs_review", say);
  if (/\b(summar\w*|overview)\b/.test(prompt)) {
    const docs = liveDocuments();
    if (!docs.length) return { text: say.empty };
    const statuses = (["completed", "needs_review", "processing", "queued", "failed", "not_processed"] as const)
      .map((status) => ({ status, count: docs.filter((d) => d.ocrStatus === status).length }))
      .filter((item) => item.count > 0);
    const has = (status: Document["ocrStatus"]) => statuses.some((item) => item.status === status);
    return {
      text: say.summary(docs.length),
      blocks: [{ type: "statuses", statuses }],
      suggestions: [
        ...(has("needs_review") ? [say.ask.review] : []),
        ...(has("failed") ? [say.ask.failed] : []),
        ...(docs.some((d) => d.ocrStatus === "not_processed" && canRunOcr(d)) ? [say.ask.run] : []),
      ],
    };
  }
  if (/\b(how many|count|total documents|files)\b/.test(prompt)) {
    const folders = db.listFolders().filter((f) => !f.trashedAt).length;
    return { text: say.counts(liveDocuments().length, folders), suggestions: workspaceQuestions(say) };
  }
  return { text: `${say.unknown}\n\n${say.help}`, suggestions: workspaceQuestions(say) };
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
      const started = Date.now();
      await deps.delay(MOCK_CONFIG.assistantMs);
      if (input.signal?.aborted) throw new MockApiError("conflict", "The question was cancelled.");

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
        const reply = buildReply(text, documentId);
        const { steps } = PHRASES[languageOf(text)];
        const doc = documentId ? db.getDocument(documentId) : undefined;
        const thinking = {
          steps: [
            steps.question,
            doc ? steps.document(doc.name) : steps.workspace(liveDocuments().length),
            reply.action ? steps.action : steps.answer,
          ],
          durationMs: Date.now() - started,
        };
        const base = { threadId, documentId, mock: true };
        const userMessage: ChatMessage = { ...base, id: deps.newId("msg"), role: "user", text, createdAt: nowIso() };
        const assistantMessage: ChatMessage = {
          ...base,
          ...reply,
          thinking,
          suggestions: reply.suggestions?.filter((item) => item.toLowerCase() !== text.toLowerCase()),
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

      const say = PHRASES[languageOf(message.text)];
      let reply: Reply;
      let status: AssistantAction["status"] = "done";
      try {
        reply = await perform(action, deps, say);
      } catch (error) {
        status = "failed";
        reply = { text: error instanceof Error ? error.message : say.wentWrong };
      }
      db.inWorkspace(workspaceId, () => {
        action.status = status;
        db.insertMessage({
          id: deps.newId("msg"),
          threadId: message.threadId,
          role: "assistant",
          ...reply,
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

    async rateMessage(messageId, rating) {
      deps.requireUser();
      const message = db.contentOf(db.getActiveWorkspaceId()).messages.find((m) => m.id === messageId);
      if (message?.role !== "assistant") throw new MockApiError("not_found", "That answer was not found.", 404);
      message.rating = rating;
      db.notifyDataChanged();
    },
  };
}
