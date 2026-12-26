import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { isPaying } from "@/lib/billing";
import * as db from "@/lib/mock/db";
import { allWorkspaces, membersOf } from "@/lib/mock/workspaces";
import type { Document } from "@/lib/types";

/** The sample data must add up: every number on a screen comes from records that exist. */

const api = createMockApi();
const PASSWORD = "[REDACTED:API key param]";
const list = { parentId: null, sortBy: "name", sortDirection: "asc", page: 1, pageSize: 50 } as const;

beforeEach(async () => {
  window.localStorage.clear();
  db.resetDemoData();
  await api.auth.login({ email: "admin@smartocr.local", password: PASSWORD });
});

describe("sample records", () => {
  it("fills every module", async () => {
    const counts = {
      users: (await api.platform.listUsers()).length,
      workspaces: (await api.platform.listWorkspaces()).length,
      members: (await api.admin.listUsers()).length,
      documents: db.listDocuments().length,
      jobs: (await api.ocr.listJobs()).length,
      keys: (await api.keys.list()).length,
      activity: (await api.reports.listActivity(100)).length,
      audit: (await api.admin.listAuditLogs()).length,
      chats: (await api.assistant.listThreads()).length,
      subscriptions: (await api.platform.listSubscriptions()).length,
      payments: (await api.platform.listPayments()).length,
      invoices: (await api.platform.listInvoices()).length,
      ownInvoices: (await api.billing.listInvoices()).length,
    };
    for (const [module, count] of Object.entries(counts)) expect(count, module).toBeGreaterThanOrEqual(10);
  });

  it("has unique ids, and every record points at one that exists", () => {
    const users = new Set(db.getUsers().map((u) => u.id));
    expect(users.size).toBe(db.getUsers().length);
    expect(new Set(db.getUsers().map((u) => u.email)).size).toBe(users.size);
    const seen = new Set<string>();
    for (const { id: workspaceId } of allWorkspaces()) {
      const content = db.contentOf(workspaceId);
      const ids = (rows: { id: string }[]) => new Set(rows.map((row) => row.id));
      const [folders, documents, keys, threads] = [content.folders, content.documents, content.apiKeys, content.threads].map(ids);
      for (const row of [...content.documents, ...content.jobs, ...content.audit, ...content.usageEvents]) {
        expect(seen.has(row.id), row.id).toBe(false);
        seen.add(row.id);
      }
      for (const doc of content.documents) {
        expect(users.has(doc.ownerId), doc.id).toBe(true);
        expect(doc.parentId === null || folders.has(doc.parentId), doc.id).toBe(true);
      }
      expect(content.jobs.every((job) => documents.has(job.documentId))).toBe(true);
      expect(content.usageEvents.every((event) => keys.has(event.apiKeyId))).toBe(true);
      expect(content.messages.every((message) => threads.has(message.threadId))).toBe(true);
      expect(content.audit.every((entry) => users.has(entry.userId))).toBe(true);
    }
  });

  it("shows a document's latest job result, in order and never in the future", () => {
    const now = new Date().toISOString();
    for (const { id } of allWorkspaces()) {
      const { documents, jobs } = db.contentOf(id);
      for (const doc of documents) {
        const own = jobs.filter((j) => j.documentId === doc.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        expect(own.at(-1)?.status ?? "not_processed", doc.id).toBe(doc.ocrStatus);
        expect(own.every((j) => j.createdAt >= doc.createdAt && j.updatedAt <= now), doc.id).toBe(true);
      }
    }
  });

  it("gives every sample workspace an owner and only its own people", () => {
    for (const workspace of allWorkspaces()) {
      const members = membersOf(workspace);
      expect(members.some((u) => u.role === "owner"), workspace.name).toBe(true);
      const domains = new Set(members.map((u) => u.email.split("@")[1]));
      expect(domains.size, workspace.name).toBe(1);
    }
  });
});

describe("totals match the records", () => {
  it("overview and usage", async () => {
    const [overview, users, workspaces, usage] = await Promise.all([
      api.platform.getOverview(), api.platform.listUsers(), api.platform.listWorkspaces(), api.platform.getUsage(90),
    ]);
    expect(overview.users.total).toBe(users.length);
    expect(overview.workspaces).toBe(workspaces.length);
    const total = (key: "documents" | "ocrJobs" | "storageBytes") => workspaces.reduce((sum, w) => sum + w[key], 0);
    expect(total("documents")).toBe(overview.documents);
    expect(total("storageBytes")).toBe(overview.storageBytes);
    expect(total("ocrJobs")).toBe(overview.ocr.total);
    expect(usage.byUser.reduce((sum, u) => sum + u.ocrJobs, 0)).toBe(overview.ocr.total);
    expect(usage.totals.pages).toBe(overview.ocr.pages);
  });

  it("subscriptions, invoices and payments", async () => {
    const [subscriptions, invoices, payments, workspaces] = await Promise.all([
      api.platform.listSubscriptions(), api.platform.listInvoices(), api.platform.listPayments(), api.platform.listWorkspaces(),
    ]);
    expect(subscriptions).toHaveLength(workspaces.length);
    expect(new Set(invoices.map((i) => i.number)).size).toBe(invoices.length);
    const byNumber = new Map(invoices.map((i) => [i.number, i]));
    for (const payment of payments) expect(byNumber.get(payment.invoiceNumber!)?.amountCents).toBe(payment.amountCents);
    // Everyone who owes money or holds a paid plan has an invoice to show for it.
    for (const s of subscriptions.filter(isPaying)) expect(invoices.some((i) => i.workspaceId === s.workspaceId), s.workspaceName).toBe(true);
    const paidFor = new Set(payments.filter((p) => p.status !== "failed").map((p) => p.invoiceNumber));
    for (const invoice of invoices) {
      expect(paidFor.has(invoice.number), invoice.number).toBe(invoice.status === "paid" || invoice.status === "refunded");
    }
    for (const status of ["active", "trialing", "past_due", "canceled"]) {
      expect(subscriptions.some((s) => s.status === status), status).toBe(true);
    }
    // The customer sees the same invoices as the administrator.
    const own = await api.billing.listInvoices();
    expect(own).toEqual(invoices.filter((i) => i.workspaceId === db.getActiveWorkspaceId()));
  });
});

describe("working with the records", () => {
  it("searches, filters, sorts and pages documents", async () => {
    const receipts = { ...list, parentId: "f-receipts" };
    const all = await api.documents.list(receipts);
    const failed = await api.documents.list({ ...receipts, ocrStatus: "completed" });
    expect(failed.items.length).toBeGreaterThan(0);
    expect(failed.items.every((d) => (d as Document).ocrStatus === "completed")).toBe(true);
    const found = await api.documents.list({ ...receipts, search: "blossom" });
    expect(found.total).toBeGreaterThan(0);
    expect(found.total).toBeLessThan(all.total);
    const bySize = (await api.documents.list({ ...receipts, type: "image", sortBy: "sizeBytes", sortDirection: "desc" })).items.map(
      (d) => (d as Document).sizeBytes,
    );
    expect(bySize).toEqual([...bySize].sort((a, b) => b - a));
    const pages = await Promise.all([1, 2].map((page) => api.documents.list({ ...receipts, page, pageSize: 3 })));
    expect(pages[0].totalPages).toBe(Math.ceil(all.total / 3));
    expect(pages.flatMap((p) => p.items.map((d) => d.id))).toEqual(all.items.slice(0, 6).map((d) => d.id));
  });

  it("creates, renames, moves, trashes, restores and deletes, and the totals follow", async () => {
    const before = (await api.reports.getDashboard()).totalFiles;
    const doc = await api.documents.upload({ name: "new.pdf", mimeType: "application/pdf", sizeBytes: 10, parentId: null, source: "upload" });
    expect((await api.reports.getDashboard()).totalFiles).toBe(before + 1);
    await api.documents.rename(doc.id, "renamed.pdf");
    await api.documents.move([doc.id], "f-contracts");
    expect(await api.documents.get(doc.id)).toMatchObject({ name: "renamed.pdf", parentId: "f-contracts" });
    await api.documents.trash([doc.id]);
    expect((await api.reports.getDashboard()).totalFiles).toBe(before);
    await api.documents.restore([doc.id]);
    expect((await api.reports.getDashboard()).totalFiles).toBe(before + 1);
    await api.documents.trash([doc.id]);
    await api.documents.removePermanently([doc.id]);
    expect(db.getDocument(doc.id)).toBeUndefined();
  });

  it("deletes a trashed folder with its content, but not what was trashed before it", async () => {
    const file = (parentId: string) => ({ name: "x.pdf", mimeType: "application/pdf", sizeBytes: 10, parentId, source: "upload" as const });
    const box = await api.documents.createFolder(null, "Box");
    const inside = await api.documents.upload(file(box.id));
    const earlier = await api.documents.upload(file(box.id));
    await api.documents.trash([earlier.id]);
    await api.documents.trash([box.id]);
    await api.documents.removePermanently([box.id]);
    expect([db.getFolder(box.id), db.getDocument(inside.id)]).toEqual([undefined, undefined]);
    expect(db.getDocument(earlier.id)).toMatchObject({ parentId: null });
    await api.documents.emptyTrash();
    expect(db.listDocuments().concat(db.listFolders() as never[]).filter((item) => item.trashedAt)).toEqual([]);
  });

  it("adds, switches and deletes payment methods, for owners only", async () => {
    await api.auth.login({ email: "demo@smartocr.local", password: PASSWORD });
    const { billing } = api;
    for (const method of await billing.listPaymentMethods()) await billing.removePaymentMethod(method.id);
    await billing.addPaymentMethod("card");
    await billing.addPaymentMethod("khqr");
    await expect(billing.addPaymentMethod("khqr")).rejects.toMatchObject({ status: 409 });
    const [card, khqr] = await billing.listPaymentMethods();
    expect(card).toMatchObject({ type: "card", isDefault: true });
    await billing.setDefaultPaymentMethod(khqr.id);
    expect((await billing.listPaymentMethods())[0].id).toBe(khqr.id);
    await billing.removePaymentMethod(khqr.id);
    expect(await billing.listPaymentMethods()).toMatchObject([{ id: card.id, isDefault: true }]);
    await billing.removePaymentMethod(card.id);
    expect(await billing.listPaymentMethods()).toEqual([]);
    await api.auth.login({ email: "sokha@smartocr.local", password: PASSWORD });
    await expect(billing.listPaymentMethods()).rejects.toMatchObject({ status: 403 });
  });

  it("subscribes to a plan, and Billing and the administrator see it", async () => {
    await api.auth.login({ email: "demo@smartocr.local", password: PASSWORD });
    const before = await api.billing.listInvoices();
    await api.billing.subscribe({ planId: "plan-pro", interval: "annual", paymentMethod: { type: "paypal" } });
    expect(await api.billing.getSubscription()).toMatchObject({ planName: "Pro", status: "active", amountCents: 1900 });
    const [invoice, ...older] = await api.billing.listInvoices();
    expect(invoice).toMatchObject({ status: "paid", amountCents: 22_800, method: "PayPal" });
    expect(older).toEqual(before);
    expect((await api.billing.listPaymentMethods()).some((m) => m.type === "paypal")).toBe(true);
    await expect(
      api.billing.subscribe({ planId: "plan-team", interval: "monthly", paymentMethod: { type: "card" } }),
    ).rejects.toMatchObject({ status: 409 });
    await api.auth.login({ email: "admin@smartocr.local", password: PASSWORD });
    expect((await api.platform.listPayments()).filter((p) => p.invoiceNumber === invoice.number)).toMatchObject([{ status: "succeeded" }]);
    expect((await api.platform.listSubscriptions()).find((s) => s.workspaceId === "ws-demo")?.planName).toBe("Pro");
  });

  it("lets a sample customer sign in to their own workspace only", async () => {
    const session = await api.auth.login({ email: "sreymom.keo@angkor-freight.example", password: PASSWORD });
    expect(session.workspace?.name).toBe("Angkor Freight & Logistics");
    expect(await api.workspaces.list()).toHaveLength(1);
    expect((await api.billing.getSubscription()).planName).toBe("Team");
    const invited = await api.admin.inviteUser({ name: "Nary Pen", email: "nary@angkor-freight.example", role: "viewer" });
    expect((await api.admin.listUsers()).some((u) => u.id === invited.id)).toBe(true);
    await expect(api.platform.listPayments()).rejects.toMatchObject({ status: 403 });
  });
});
