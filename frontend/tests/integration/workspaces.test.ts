import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { MOCK_CONFIG } from "@/lib/config/env";
import { resetDemoData, setActiveWorkspace, DEFAULT_WORKSPACE_ID } from "@/lib/mock/db";

const OWNER = "demo@smartocr.local";
const MEMBER = "sokha@smartocr.local";
const SUPER = "admin@smartocr.local";
const api = createMockApi();

const signIn = async (email: string) => {
  await api.auth.logout();
  return api.auth.login({ email, password: "long-enough" });
};
const statusOf = (call: Promise<unknown>) => call.then(() => 200, (e: { status?: number }) => e.status);
const fileNames = async () =>
  (
    await api.documents.list({ parentId: null, page: 1, pageSize: 100, sortBy: "name", sortDirection: "asc" })
  ).items.map((item) => item.name);
const upload = (name: string) =>
  api.documents.upload({ name, mimeType: "application/pdf", sizeBytes: 10, parentId: null, source: "upload" });

beforeEach(() => {
  window.localStorage.clear();
  setActiveWorkspace(DEFAULT_WORKSPACE_ID);
  resetDemoData();
});

describe("workspaces", () => {
  it("needs a session", async () => {
    expect(await statusOf(api.workspaces.list())).toBe(401);
    expect(await statusOf(api.workspaces.create("X"))).toBe(401);
  });

  it("creates an empty workspace owned by its creator, and restores it on the next sign-in", async () => {
    expect((await signIn(MEMBER)).user.role).toBe("member");
    const created = await api.workspaces.create("  Accounting ");
    await api.workspaces.switchTo(created.id);

    const session = await api.auth.getSession();
    expect(session?.workspace).toEqual({ id: created.id, name: "Accounting" });
    expect(session?.user.role).toBe("owner");
    expect((await api.admin.listUsers()).map((u) => u.email)).toEqual([MEMBER]);
    expect(await fileNames()).toEqual([]);
    expect(await api.keys.list()).toEqual([]);

    expect((await signIn(MEMBER)).workspace?.name).toBe("Accounting");
    await api.workspaces.switchTo(DEFAULT_WORKSPACE_ID);
    expect((await api.auth.getSession())?.user.role).toBe("member");
  });

  it("keeps documents separate and unchanged when switching", async () => {
    await signIn(OWNER);
    const before = await fileNames();
    expect(before.length).toBeGreaterThan(0);
    const { id } = await api.workspaces.create("Second");
    await api.workspaces.switchTo(id);
    await upload("only-here.pdf");
    expect(await fileNames()).toEqual(["only-here.pdf"]);
    await api.workspaces.switchTo(DEFAULT_WORKSPACE_ID);
    expect(await fileNames()).toEqual(before);
  });

  it("finishes OCR in the workspace where it was started", async () => {
    await signIn(OWNER);
    const { id } = await api.workspaces.create("OCR");
    await api.workspaces.switchTo(id);
    const doc = await upload("scan.pdf");
    const job = await api.ocr.start(doc.id);
    await api.workspaces.switchTo(DEFAULT_WORKSPACE_ID);
    await new Promise((r) => setTimeout(r, MOCK_CONFIG.ocrQueuedMs + MOCK_CONFIG.ocrProcessingMs + 100));
    expect(await statusOf(api.ocr.getJob(job.id))).toBe(404);
    await api.workspaces.switchTo(id);
    expect((await api.ocr.getJob(job.id)).status).toBe("completed");
  }, 15_000);

  it("rejects bad names and workspaces the user doesn't belong to", async () => {
    await signIn(OWNER);
    expect(await statusOf(api.workspaces.create("  "))).toBe(400);
    expect(await statusOf(api.workspaces.create("x".repeat(61)))).toBe(400);
    const { id } = await api.workspaces.create("Private");
    expect(await statusOf(api.workspaces.create("private"))).toBe(409);

    await signIn(MEMBER);
    expect((await api.workspaces.list()).some((w) => w.id === id)).toBe(false);
    expect(await statusOf(api.workspaces.switchTo(id))).toBe(404);
  });

  it("changes roles and members only inside the created workspace", async () => {
    await signIn(MEMBER);
    const { id } = await api.workspaces.create("Mine");
    await api.workspaces.switchTo(id);
    const invited = await api.admin.inviteUser({ name: "Demo", email: OWNER, role: "viewer" });
    expect((await api.admin.listUsers()).find((u) => u.email === OWNER)?.role).toBe("viewer");
    await api.admin.setDisabled(invited.id, true);

    // The account keeps its owner role elsewhere, and can't open "Mine".
    const session = await signIn(OWNER);
    expect(session.user.role).toBe("owner");
    expect(await statusOf(api.workspaces.switchTo(id))).toBe(404);

    // Someone invited only to "Mine" doesn't see the sample workspaces.
    await signIn(MEMBER);
    await api.admin.inviteUser({ name: "New", email: "new@example.test", role: "member" });
    await signIn("new@example.test");
    expect((await api.workspaces.list()).map((w) => w.name)).toEqual(["Mine"]);
  });

  it("shows created workspaces to platform admins", async () => {
    await signIn(OWNER);
    const { id } = await api.workspaces.create("Visible");
    await signIn(SUPER);
    const row = (await api.platform.listWorkspaces()).find((w) => w.id === id);
    expect(row).toMatchObject({ name: "Visible", memberCount: 1, owners: [{ email: OWNER }] });
    expect((await api.platform.listAuditLogs()).some((e) => e.details.includes('"Visible"'))).toBe(true);
  });
});
