import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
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

  it("runs OCR on exactly the unprocessed documents", async () => {
    const waiting = db.listDocuments().filter((d) => !d.trashedAt && d.ocrStatus === "not_processed").map((d) => d.id);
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

describe("assistant access", () => {
  it("needs a session", async () => {
    await api.auth.logout();
    expect(await statusOf(ask("hello"))).toBe(401);
  });
});
