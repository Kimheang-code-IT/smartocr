import { describe, expect, it, vi } from "vitest";

import { ADMIN_ENDPOINTS } from "@/lib/api/admin-contracts";
import { makeHttpApi } from "@/lib/api/adapters/http-adapter";
import type { Api } from "@/lib/api/contracts";
import { createHttpClient } from "@/lib/api/http-client";
import { fromWire, toWire } from "@/lib/api/wire";

const BASE = "https://api.example.test";

function apiWith(answer: unknown, onChange = vi.fn()) {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(answer), { status: 200 }));
  return { api: makeHttpApi(createHttpClient({ baseUrl: BASE, configError: null, fetch: fetchMock }), onChange), fetchMock, onChange };
}

/** Is this request one of the documented endpoints? Settings are read and written on one path. */
function documented(url: string, method: string): boolean {
  const path = new URL(url).pathname;
  return Object.values(ADMIN_ENDPOINTS).some(
    (spec) => spec.method === method && new RegExp(`^${spec.path.replace(/\{\w+\}/g, "[^/]+")}$`).test(path),
  );
}

const file = new File(["x"], "a.pdf", { type: "application/pdf" });
const query = { parentId: null, sortBy: "name", sortDirection: "asc", page: 1, pageSize: 25 } as const;
const range = { from: "2026-12-01", to: "2026-12-24" };

/** One call for every method of the API; the type fails to compile when one is missing. */
const CALLS: { [S in Exclude<keyof Api, "mode">]: { [M in keyof Api[S]]: (service: Api[S]) => Promise<unknown> } } = {
  documents: {
    list: (s) => s.list(query),
    get: (s) => s.get("d1"),
    getPath: (s) => s.getPath("f1"),
    listAllFolders: (s) => s.listAllFolders(),
    createFolder: (s) => s.createFolder(null, "New"),
    upload: (s) => s.upload({ name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1, parentId: "f1", source: "upload", file }),
    rename: (s) => s.rename("d1", "b.pdf"),
    move: (s) => s.move(["d1"], "f1"),
    copy: (s) => s.copy("d1", null),
    trash: (s) => s.trash(["d1"]),
    restore: (s) => s.restore(["d1"]),
    removePermanently: (s) => s.removePermanently(["d1"]),
    emptyTrash: (s) => s.emptyTrash(),
    updateExtraction: (s) => s.updateExtraction("d1", { invoiceNumber: "1" }),
    searchAll: (s) => s.searchAll("invoice"),
  },
  ocr: {
    start: (s) => s.start("d1", { preserveLayout: true }),
    getJob: (s) => s.getJob("j1"),
    listJobs: (s) => s.listJobs(),
    listJobsForDocument: (s) => s.listJobsForDocument("d1"),
    retry: (s) => s.retry("j1"),
    getResult: (s) => s.getResult("j1"),
  },
  assistant: {
    listThreads: (s) => s.listThreads(),
    getThread: (s) => s.getThread("t1"),
    send: (s) => s.send({ text: "Hi" }),
    runAction: (s) => s.runAction("m1"),
    cancelAction: (s) => s.cancelAction("m1"),
    rateMessage: (s) => s.rateMessage("m1", "up"),
  },
  keys: { list: (s) => s.list(), create: (s) => s.create("App"), revoke: (s) => s.revoke("k1"), rotate: (s) => s.rotate("k1") },
  auth: {
    getSession: (s) => s.getSession(),
    listUsers: (s) => s.listUsers(),
    login: (s) => s.login({ email: "a@example.test", password: "x" }),
    signup: (s) => s.signup({ name: "A", email: "a@example.test", password: "x" }),
    logout: (s) => s.logout(),
    requestPasswordReset: (s) => s.requestPasswordReset("a@example.test"),
    resetPassword: (s) => s.resetPassword({ email: "a@example.test", code: "123456", newPassword: "longenough" }),
  },
  workspaces: { list: (s) => s.list(), create: (s) => s.create("W"), switchTo: (s) => s.switchTo("w1") },
  reports: {
    getReport: (s) => s.getReport(range),
    getDashboard: (s) => s.getDashboard(),
    getUsage: (s) => s.getUsage(range),
    listActivity: (s) => s.listActivity(),
    listUsageEvents: (s) => s.listUsageEvents(),
  },
  billing: { listInvoices: (s) => s.listInvoices(), getSubscription: (s) => s.getSubscription(),
    subscribe: (s) => s.subscribe({ planId: "p1", interval: "monthly", paymentMethod: { type: "card" } }),
    listPaymentMethods: (s) => s.listPaymentMethods(),
    addPaymentMethod: (s) => s.addPaymentMethod("card"),
    setDefaultPaymentMethod: (s) => s.setDefaultPaymentMethod("pm1"),
    removePaymentMethod: (s) => s.removePaymentMethod("pm1"),
  },
  preferences: { get: (s) => s.get(), update: (s) => s.update({}) },
  account: {
    getProfile: (s) => s.getProfile(),
    updateProfile: (s) => s.updateProfile({ name: "A", displayName: null, phone: null, position: null, organization: null }),
    setAvatar: (s) => s.setAvatar("data:image/png;base64,"),
    removeAvatar: (s) => s.removeAvatar(),
    reauthenticate: (s) => s.reauthenticate("x"),
    requestEmailChange: (s) => s.requestEmailChange("b@example.test", "t"),
    confirmEmailChange: (s) => s.confirmEmailChange("123456"),
    cancelEmailChange: (s) => s.cancelEmailChange(),
    getSecurity: (s) => s.getSecurity(),
    changePassword: (s) => s.changePassword({ currentPassword: "x", newPassword: "y" }, "t"),
    revokeSession: (s) => s.revokeSession("s1"),
    revokeOtherSessions: (s) => s.revokeOtherSessions("t"),
    exportData: (s) => s.exportData(),
    clearOcrHistory: (s) => s.clearOcrHistory("t"),
    deleteOwnDocuments: (s) => s.deleteOwnDocuments("t"),
    deleteAccount: (s) => s.deleteAccount({ confirmEmail: "a@example.test" }, "t"),
  },
  admin: {
    listUsers: (s) => s.listUsers(),
    inviteUser: (s) => s.inviteUser({ name: "B", email: "b@example.test", role: "member" }),
    updateRole: (s) => s.updateRole("u1", "viewer"),
    setDisabled: (s) => s.setDisabled("u1", true),
    removeUser: (s) => s.removeUser("u1"),
    listRoles: (s) => s.listRoles(),
    updateRolePermissions: (s) => s.updateRolePermissions("r1", []),
    listAuditLogs: (s) => s.listAuditLogs(),
  },
  platform: {
    getOverview: (s) => s.getOverview(),
    listUsers: (s) => s.listUsers(),
    updateUser: (s) => s.updateUser("u1", { name: "B" }),
    setUserSuspended: (s) => s.setUserSuspended("u1", true),
    setPlatformRole: (s) => s.setPlatformRole("u1", "admin"),
    listWorkspaces: (s) => s.listWorkspaces(),
    listSubscriptions: (s) => s.listSubscriptions(),
    listPayments: (s) => s.listPayments(),
    listInvoices: (s) => s.listInvoices(),
    getUsage: (s) => s.getUsage(30),
    getSystemStatus: (s) => s.getSystemStatus(),
    listAuditLogs: (s) => s.listAuditLogs(),
  },
};

// Enough of every single-object answer for the mappers that read into it.
const ANSWER = {
  items: [],
  total: 0,
  page: 1,
  page_size: 25,
  id: "1",
  user: { id: "u1", name: "A", email: "a@example.test", active_workspace: null },
  memberships: [],
  two_factor: {},
  sessions: [],
  login_history: [],
};

describe("every API call", () => {
  const cases = Object.entries(CALLS).flatMap(([service, methods]) =>
    Object.entries(methods).map(([method, call]) => [`${service}.${method}`, service, call] as const),
  );
  it.each(cases)("%s goes to a documented endpoint", async (_name, service, call) => {
    const { api, fetchMock } = apiWith(ANSWER);
    await (call as (s: unknown) => Promise<unknown>)(api[service as keyof Api]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(documented(String(url), init?.method ?? "GET"), `${init?.method} ${String(url)}`).toBe(true);
  });
});

describe("http adapter details", () => {
  it("uploads the file itself as multipart, without a JSON content type", async () => {
    const { api, fetchMock, onChange } = apiWith({ id: "d1", kind: "file", name: "a.pdf", preview_url: null });
    await CALLS.documents.upload(api.documents);
    const init = fetchMock.mock.calls[0][1]!;
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
    expect((init.body as FormData).get("parent_id")).toBe("f1");
    expect(init.headers).not.toHaveProperty("Content-Type");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("maps documents, keeping field names exactly as extracted", async () => {
    const { api } = apiWith({
      items: [{ id: "d1", kind: "file", size_bytes: 5, ocr_status: "completed", extracted_fields: { tax_id: "7" }, preview_url: "https://f.test/x" }],
      page: 1,
      page_size: 25,
      total: 26,
    });
    const page = await api.documents.list(query);
    expect(page).toMatchObject({ totalPages: 2, pageSize: 25 });
    expect(page.items[0]).toMatchObject({ sizeBytes: 5, extractedFields: { tax_id: "7" }, previewFixtureUrl: "https://f.test/x" });
  });

  it("loads again while a shown job is still running", async () => {
    vi.useFakeTimers();
    try {
      const { api, onChange } = apiWith({ items: [{ id: "j1", status: "processing" }], total: 1 });
      await api.ocr.listJobs();
      await api.ocr.listJobs();
      expect(onChange).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
      expect(onChange).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("converts names both ways", () => {
    const app = { pageSize: 1, byDay: [{ avgProcessingMs: 2 }], fields: { dueDate: 1 } };
    const wire = { page_size: 1, by_day: [{ avg_processing_ms: 2 }], fields: { dueDate: 1 } };
    expect(toWire(app)).toEqual(wire);
    expect(fromWire(wire)).toEqual(app);
  });
});
