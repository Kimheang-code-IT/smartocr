import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { MESSAGE_CATALOGUES, translate, type MessageKey } from "@/lib/i18n";
import * as db from "@/lib/mock/db";

const api = createMockApi();
const ask = (text: string, documentId: string | null = null) =>
  api.assistant.send({ text, documentId }).then((r) => r.assistantMessage);
const statusOf = (call: Promise<unknown>) => call.then(() => 200, (e: { status?: number }) => e.status);
const folderNames = () => db.listFolders().map((f) => f.name);
const actionOf = async (message: { id: string; threadId: string }) =>
  (await api.assistant.getThread(message.threadId)).messages.find((m) => m.id === message.id)?.action;

beforeEach(async () => {
  window.localStorage.clear();
  db.setActiveWorkspace(db.DEFAULT_WORKSPACE_ID);
  db.resetDemoData();
  await api.auth.logout();
  await api.auth.login({ email: "demo@smartocr.local", password: "long-enough" });
});

describe("assistant actions", () => {
  it("creates a folder only after confirmation, and only once", async () => {
    const message = await ask('Create a folder called "Tax 2026"');
    expect(message.action).toMatchObject({ type: "create_folder", value: "Tax 2026", status: "proposed" });
    expect(folderNames()).not.toContain("Tax 2026");

    const first = api.assistant.runAction(message.id);
    expect(await statusOf(api.assistant.runAction(message.id))).toBe(409);
    await first;
    expect(folderNames().filter((n) => n === "Tax 2026")).toHaveLength(1);
    expect((await actionOf(message))?.status).toBe("done");
  });

  it("does nothing when cancelled", async () => {
    const message = await ask("create a folder named Nope");
    await api.assistant.cancelAction(message.id);
    expect(await statusOf(api.assistant.runAction(message.id))).toBe(409);
    expect(folderNames()).not.toContain("Nope");
  });

  it("reports a failed action instead of claiming success", async () => {
    const existing = db.listFolders().find((f) => !f.parentId && !f.trashedAt)!;
    const message = await ask(`Create a folder called ${existing.name}`);
    await api.assistant.runAction(message.id);
    expect((await actionOf(message))?.status).toBe("failed");
  });

  it("runs OCR on exactly the unprocessed documents it can read", async () => {
    const waiting = db.listDocuments().filter((d) => !d.trashedAt && d.ocrStatus === "not_processed" && /\.(pdf|png|jpe?g)$/i.test(d.name)).map((d) => d.id);
    expect(waiting.length).toBeGreaterThan(0);
    const message = await ask("Run OCR on unprocessed documents");
    expect(message.action?.targetIds).toEqual(waiting);
    await api.assistant.runAction(message.id);
    expect(waiting.map((id) => db.getDocument(id)?.ocrStatus)).toEqual(waiting.map(() => "queued"));
  });

  it("retries failed OCR", async () => {
    const failed = db.listDocuments().filter((d) => !d.trashedAt && d.ocrStatus === "failed");
    expect(failed.length).toBeGreaterThan(0);
    const message = await ask("Retry failed OCR");
    await api.assistant.runAction(message.id);
    expect(db.getDocument(failed[0].id)?.ocrStatus).toBe("queued");
  });

  it("renames the chosen document and keeps its extension", async () => {
    const doc = db.listDocuments().find((d) => !d.trashedAt && d.name.endsWith(".pdf"))!;
    const message = await ask("Rename this document to October invoice", doc.id);
    await api.assistant.runAction(message.id);
    expect(db.getDocument(doc.id)?.name).toBe("October invoice.pdf");
    expect((await ask("Rename it to X")).action).toBeUndefined();
  });

  it("answers questions without proposing anything", async () => {
    for (const text of ["How do I create a folder?", "Which documents failed OCR?", "Summarize this workspace", "hello"]) {
      const message = await ask(text);
      expect(message.action, text).toBeUndefined();
      expect(message.text.length).toBeGreaterThan(0);
    }
  });
});

describe("assistant answers", () => {
  it("lists documents as cards and suggests what to ask next", async () => {
    const failed = db.listDocuments().filter((d) => !d.trashedAt && d.ocrStatus === "failed").map((d) => d.id);
    const message = await ask("Which documents failed OCR?");
    const block = message.blocks?.[0];
    expect(block?.type === "documents" && block.documents.map((d) => d.id)).toEqual(failed);
    expect(message.suggestions).toContain("Retry failed OCR");
  });

  it("counts every document once in the summary, and doesn't suggest the same question", async () => {
    const total = db.listDocuments().filter((d) => !d.trashedAt).length;
    const block = (await ask("Summarize this workspace")).blocks?.[0];
    expect(block?.type === "statuses" && block.statuses.reduce((sum, item) => sum + item.count, 0)).toBe(total);
    expect((await ask("Which documents need review?")).suggestions).not.toContain("Which documents need review?");
  });

  it("shows a document's fields, and links to the folder it made", async () => {
    const doc = db.listDocuments().find((d) => !d.trashedAt && d.extractedFields)!;
    expect((await ask("Show the extracted fields", doc.id)).blocks?.map((b) => b.type)).toEqual(expect.arrayContaining(["documents", "fields"]));

    const message = await ask("Create a folder called Linked");
    await api.assistant.runAction(message.id);
    const { messages } = await api.assistant.getThread(message.threadId);
    expect(messages.at(-1)?.blocks).toEqual([{ type: "folder", id: db.listFolders().find((f) => f.name === "Linked")!.id, name: "Linked" }]);
  });

  it("says what it checked", async () => {
    const doc = db.listDocuments().find((d) => !d.trashedAt)!;
    expect((await ask("What is the total?", doc.id)).thinking?.steps[1]).toContain(doc.name);
    expect((await ask("Create a folder called X")).thinking?.steps).toHaveLength(3);
  });

  it("saves nothing when the question is cancelled", async () => {
    const before = (await api.assistant.listThreads()).length;
    const controller = new AbortController();
    const sent = statusOf(api.assistant.send({ text: "hello", signal: controller.signal }));
    controller.abort();
    expect(await sent).not.toBe(200);
    expect(await api.assistant.listThreads()).toHaveLength(before);
  });

  it("stores a rating and takes it back", async () => {
    const message = await ask("hello");
    const rating = async () => (await api.assistant.getThread(message.threadId)).messages.find((m) => m.id === message.id)?.rating;
    await api.assistant.rateMessage(message.id, "up");
    expect(await rating()).toBe("up");
    await api.assistant.rateMessage(message.id, null);
    expect(await rating()).toBeNull();
    expect(await statusOf(api.assistant.rateMessage("nope", "up"))).toBe(404);
  });
});

describe("assistant in Khmer", () => {
  const khmer = /[\u1780-\u17FF]/;

  it("answers every Khmer suggestion like its English one", async () => {
    const doc = db.listDocuments().find((d) => !d.trashedAt && d.extractedFields && d.name.endsWith(".pdf"))!;
    for (const key of Object.keys(MESSAGE_CATALOGUES.en).filter((k) => k.startsWith("assistant.ask.")) as MessageKey[]) {
      for (const id of [null, doc.id]) {
        const [english, reply] = [await ask(translate("en", key), id), await ask(translate("km", key), id)];
        expect(reply.text, key).toMatch(khmer);
        expect(reply.blocks?.map((b) => b.type), key).toEqual(english.blocks?.map((b) => b.type));
        expect(reply.action?.type, key).toBe(english.action?.type);
        expect(reply.action?.targetIds, key).toEqual(english.action?.targetIds);
        expect(reply.suggestions?.length, key).toBe(english.suggestions?.length);
      }
    }
  });

  it("creates a folder and renames a document from Khmer requests", async () => {
    const message = await ask("សូមបង្កើតថតថ្មីឈ្មោះ «ឯកសារពន្ធ 2026»");
    expect(message.action?.value).toBe("ឯកសារពន្ធ 2026");
    await api.assistant.runAction(message.id);
    expect(folderNames()).toContain("ឯកសារពន្ធ 2026");
    expect((await api.assistant.getThread(message.threadId)).messages.at(-1)?.text).toMatch(khmer);

    const doc = db.listDocuments().find((d) => !d.trashedAt && d.name.endsWith(".pdf"))!;
    // Both spellings of "change".
    expect((await ask("ប្តូរឈ្មោះឯកសារនេះទៅ វិក្កយបត្រតុលា", doc.id)).action?.value).toBe("វិក្កយបត្រតុលា.pdf");
    expect((await ask("ប្ដូរឈ្មោះឯកសារនេះទៅជា October invoice", doc.id)).action?.value).toBe("October invoice.pdf");
  });

  it("answers in the language of the request, not of a name in it", async () => {
    expect((await ask("Create a folder called វិក្កយបត្រ")).text).not.toMatch(khmer);
    expect((await ask("OCR សួស្តី")).text).toMatch(khmer);
  });
});

describe("assistant access", () => {
  it("needs a session", async () => {
    await api.auth.logout();
    expect(await statusOf(ask("hello"))).toBe(401);
  });
});
