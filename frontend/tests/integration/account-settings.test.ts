import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import * as db from "@/lib/mock/db";
import { resetDemoData } from "@/lib/mock/db";

/**
 * Personal settings through the mock API — the behaviour the Proposed
 * /api/v1/me/* endpoints must keep (lib/api/admin-contracts.ts).
 *   demo@   u-demo-analyst   workspace owner (vida@ is the other owner)
 *   sokha@  u-team-mate      workspace member
 */

const PW = "password123";
const OWNER = "demo@smartocr.local";
const MEMBER = "sokha@smartocr.local";

const api = createMockApi();

async function failure(fn: () => Promise<unknown>): Promise<{ status: number; code?: string }> {
  try {
    await fn();
    return { status: 200 };
  } catch (error) {
    const e = error as { status?: number; code?: string };
    return { status: e.status ?? -1, code: e.code };
  }
}

async function signIn(email: string) {
  await api.auth.logout();
  return api.auth.login({ email, password: PW });
}

async function reauth() {
  return (await api.account.reauthenticate(PW)).token;
}

beforeEach(async () => {
  window.localStorage.clear();
  resetDemoData();
  await api.auth.logout();
});

describe("unauthenticated", () => {
  it("can't read or change preferences or account data", async () => {
    expect((await failure(() => api.preferences.get())).status).toBe(401);
    expect((await failure(() => api.preferences.update({ appearance: { theme: "dark" } }))).status).toBe(401);
    expect((await failure(() => api.account.getProfile())).status).toBe(401);
    expect((await failure(() => api.account.exportData())).status).toBe(401);
  });

  it("rejects unknown demo emails instead of signing in as someone else", async () => {
    expect((await failure(() => api.auth.login({ email: "nobody@example.com", password: PW }))).status).toBe(401);
  });
});

describe("preferences", () => {
  it("loads defaults without notifying (no refetch loop) and settles", async () => {
    await signIn(OWNER);
    let notified = 0;
    const stop = db.subscribeData(() => (notified += 1));
    const prefs = await api.preferences.get();
    stop();
    expect(prefs.version).toBe(2);
    expect(notified).toBe(0);
  });

  it("are stored per user and survive logout/login", async () => {
    await signIn(OWNER);
    await api.preferences.update({ appearance: { theme: "dark", density: "compact" } });

    await signIn(MEMBER);
    expect((await api.preferences.get()).appearance.theme).toBe("system");

    await signIn(OWNER);
    const back = await api.preferences.get();
    expect(back.appearance.theme).toBe("dark");
    expect(back.appearance.density).toBe("compact");
  });

  it("applies partial updates without touching other fields", async () => {
    await signIn(OWNER);
    await api.preferences.update({ region: { timezone: "Asia/Bangkok" } });
    await api.preferences.update({ documents: { exportFormat: "csv" } });
    const prefs = await api.preferences.get();
    expect(prefs.region.timezone).toBe("Asia/Bangkok");
    expect(prefs.documents.exportFormat).toBe("csv");
  });

  it("answers 422 and saves nothing when a field is invalid", async () => {
    await signIn(OWNER);
    const result = await failure(() =>
      api.preferences.update({ appearance: { density: "compact", theme: "purple" as never } }),
    );
    expect(result.status).toBe(422);
    expect((await api.preferences.get()).appearance.density).toBe("comfortable");
  });

  it("refuses to turn off mandatory security notifications", async () => {
    await signIn(OWNER);
    expect((await failure(() => api.preferences.update({ notifications: { security: { email: false } } }))).status).toBe(422);
    expect((await api.preferences.get()).notifications.security.email).toBe(true);
  });

  it("rejects a default folder that doesn't exist", async () => {
    await signIn(OWNER);
    expect((await failure(() => api.preferences.update({ documents: { defaultFolderId: "f-missing" } }))).status).toBe(422);
  });

  it("are applied to new OCR jobs", async () => {
    await signIn(OWNER);
    await api.preferences.update({
      documents: { ocrLanguage: "km", autoDetectLanguage: false, preprocess: false, autoRotate: false },
    });
    const doc = await api.documents.upload({
      name: "receipt.png",
      mimeType: "image/png",
      sizeBytes: 1024,
      parentId: null,
      source: "upload",
    });
    const job = await api.ocr.start(doc.id);
    expect(job.options).toMatchObject({ language: "km", autoDetectLanguage: false, preprocess: false, autoRotate: false });
  });
});

describe("profile", () => {
  it("validates and saves profile fields", async () => {
    await signIn(OWNER);
    const blank = { name: "", displayName: null, phone: null, position: null, organization: null };
    expect((await failure(() => api.account.updateProfile(blank))).status).toBe(422);
    const saved = await api.account.updateProfile({
      ...blank,
      name: "Demo Owner",
      displayName: "Demo",
      phone: "+855 12 345 678",
    });
    expect(saved.displayName).toBe("Demo");
    expect((await api.auth.getSession())?.user.displayName).toBe("Demo");
  });

  it("rejects non-image avatars", async () => {
    await signIn(OWNER);
    expect((await failure(() => api.account.setAvatar("data:text/html;base64,PGI+"))).status).toBe(422);
    const withAvatar = await api.account.setAvatar("data:image/png;base64,iVBORw0KGgo=");
    expect(withAvatar.avatarUrl).toMatch(/^data:image\/png/);
    expect((await api.account.removeAvatar()).avatarUrl).toBeNull();
  });

  it("changes email only after reauthentication and a verification code", async () => {
    await signIn(OWNER);
    expect((await failure(() => api.account.requestEmailChange("new@smartocr.local", "bad-token"))).code).toBe(
      "reauth_required",
    );
    expect((await failure(() => api.account.reauthenticate("short"))).status).toBe(401);

    const token = await reauth();
    expect((await failure(() => api.account.requestEmailChange(MEMBER, token))).status).toBe(409);

    const { pendingEmail, demoCode } = await api.account.requestEmailChange("new@smartocr.local", token);
    expect(pendingEmail).toBe("new@smartocr.local");
    expect((await api.account.getProfile()).email).toBe(OWNER);
    expect((await failure(() => api.account.confirmEmailChange("000000x"))).status).toBe(422);

    const confirmed = await api.account.confirmEmailChange(demoCode!);
    expect(confirmed.email).toBe("new@smartocr.local");
    expect(confirmed.pendingEmail).toBeNull();
  });
});

describe("security", () => {
  it("reports unsupported capabilities honestly", async () => {
    await signIn(OWNER);
    const security = await api.account.getSecurity();
    expect(security.passwordChange.available).toBe(false);
    expect(security.twoFactor.available).toBe(false);
    expect(security.sessions.some((s) => s.current)).toBe(true);
    expect(security.loginHistory.length).toBeGreaterThan(0);
    expect((await failure(async () => api.account.changePassword({ currentPassword: PW, newPassword: "x".repeat(14) }, await reauth()))).status).toBe(501);
  });

  it("revokes other sessions but not the current one, and revoked sessions stop working", async () => {
    await signIn(OWNER);
    const first = (await api.account.getSecurity()).sessions.find((s) => s.current)!;
    // A second sign-in creates another session; the first becomes "another device".
    await signIn(OWNER);
    const security = await api.account.getSecurity();
    const current = security.sessions.find((s) => s.current)!;
    expect(current.id).not.toBe(first.id);

    expect((await failure(() => api.account.revokeSession(current.id))).status).toBe(422);
    expect((await failure(() => api.account.revokeOtherSessions("bad"))).status).toBe(401);
    const { revoked } = await api.account.revokeOtherSessions(await reauth());
    expect(revoked).toBeGreaterThanOrEqual(0);
    expect((await api.account.getSecurity()).sessions.map((s) => s.id)).toEqual([current.id]);
    expect((await failure(() => api.account.revokeSession("s-unknown"))).status).toBe(404);
  });
});

describe("privacy and data", () => {
  it("exports only the user's own data and never secrets", async () => {
    await signIn(MEMBER);
    const data = await api.account.exportData();
    const docs = data.documents as { id: string }[];
    const own = db.listDocuments().filter((d) => d.ownerId === "u-team-mate");
    expect(docs.map((d) => d.id).sort()).toEqual(own.map((d) => d.id).sort());
    // The explanatory note mentions "secrets" by design; check the data itself.
    const text = JSON.stringify({ ...data, note: undefined });
    expect(text).not.toContain(PW);
    expect(text).not.toMatch(/"(password|secret|keyHash|apiKey)[^"]*":/i);
    // Another member's document is not included.
    expect(docs.some((d) => db.getDocument(d.id)?.ownerId !== "u-team-mate")).toBe(false);
  });

  it("deletes only the user's own documents, after reauthentication", async () => {
    await signIn(MEMBER);
    const ownerDocsBefore = db.listDocuments().filter((d) => d.ownerId === "u-demo-analyst").length;
    expect((await failure(() => api.account.deleteOwnDocuments("bad"))).code).toBe("reauth_required");
    const { removed } = await api.account.deleteOwnDocuments(await reauth());
    expect(removed).toBeGreaterThan(0);
    expect(db.listDocuments().filter((d) => d.ownerId === "u-team-mate")).toHaveLength(0);
    expect(db.listDocuments().filter((d) => d.ownerId === "u-demo-analyst")).toHaveLength(ownerDocsBefore);
  });

  it("clears only finished OCR history on the user's own documents", async () => {
    await signIn(MEMBER);
    const ownerJobsBefore = db
      .listJobs()
      .filter((j) => db.listDocuments().find((d) => d.id === j.documentId)?.ownerId === "u-demo-analyst").length;
    await api.account.clearOcrHistory(await reauth());
    const ownerJobsAfter = db
      .listJobs()
      .filter((j) => db.listDocuments().find((d) => d.id === j.documentId)?.ownerId === "u-demo-analyst").length;
    expect(ownerJobsAfter).toBe(ownerJobsBefore);
  });

  it("won't delete the workspace's last owner", async () => {
    await signIn(OWNER);
    // Leave demo@ as the only owner.
    await api.admin.updateRole("u-manager-vida", "member");
    const token = await reauth();
    expect((await failure(() => api.account.deleteAccount({ confirmEmail: "wrong@x.y" }, token))).status).toBe(422);
    expect((await failure(() => api.account.deleteAccount({ confirmEmail: OWNER }, token))).status).toBe(409);
  });

  it("deletes a member's account and signs them out", async () => {
    await signIn(MEMBER);
    await api.account.deleteAccount({ confirmEmail: MEMBER }, await reauth());
    expect(await api.auth.getSession()).toBeNull();
    expect((await failure(() => api.auth.login({ email: MEMBER, password: PW }))).status).toBe(401);
  });
});
