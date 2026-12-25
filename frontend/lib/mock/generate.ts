import { stableHash } from "@/lib/formatters";
import type { SeedData } from "@/lib/mock/fixtures";
import { DAY_MS, SAMPLE_TODAY } from "@/lib/mock/sample-time";
import type {
  ActivityEvent, ApiKeySummary, AuditLogEntry, ChatMessage, ChatThread, Document, DocumentCategory,
  ExtractedFieldValue, Folder, Id, OcrJob, OcrStatus, UsageEvent, User,
} from "@/lib/types";

/**
 * Builds one workspace's sample records. Jobs, activity, audit entries and API
 * usage are derived from the documents and keys, so every count on a
 * dashboard adds up. The same input always gives the same records.
 */

export type WorkspaceContent = Omit<SeedData, "users" | "roles">;

type KeySpec = { label: string; scopes: string[]; created: number; revoked?: number; perDay?: number };
export type ContentSpec = {
  id: Id;
  /** Company the invoices are addressed to. */
  name: string;
  people: User[];
  documents: number;
  /** Documents were added over this many days. */
  days: number;
  keys: KeySpec[];
  chats?: number;
  /** Existing folders to file documents in, by category; otherwise new ones are made. */
  folders?: Partial<Record<DocumentCategory, (Id | null)[]>>;
};

const SUPPLIERS = [
  "Mekong Office Supply", "Angkor Paper and Print", "Tonle Sap Couriers", "Riverside Catering", "Bayon IT Services",
  "Golden Lotus Travel", "Sunrise Electrical", "Craft Packaging House", "City Utilities", "Blue Kite Insurance",
];
const MERCHANTS = [
  "Blossom Cafe", "City Taxi Co-op", "Lucky Stationery", "Green Basket Market", "Riverside Fuel", "Lotus Pharmacy",
  "Night Market Grill", "Corner Hardware",
];
const FORMS = ["Leave request", "Expense claim", "Supplier registration", "Membership application", "Delivery confirmation"];
const CONTRACTS = ["Service agreement", "Office lease", "Non-disclosure agreement", "Employment contract", "Maintenance contract"];
const APPLICANTS = ["Dara Chan", "Sokha Meng", "Lina Heng", "Vuthy Chea", "Maria Santos", "Kunthea Ly"];
const REPORTS = ["monthly-summary", "stock-count", "expense-overview", "customer-feedback", "field-visit-notes"];
const FAILURES = [
  ["extraction_failed", "The scan is too unclear to read. Retry, or upload a clearer copy."],
  ["timeout", "OCR took too long and was stopped. Try again."],
  ["password_protected", "This PDF is password-protected. Remove the password and upload it again."],
] as const;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const CATEGORIES: DocumentCategory[] = [
  "invoice", "receipt", "invoice", "form", "receipt", "invoice", "report", "other", "receipt", "invoice", "form", "other",
];
const FOLDER_NAMES: Record<DocumentCategory, string> = {
  invoice: "Invoices", receipt: "Receipts", form: "Forms", report: "Reports", other: "Contracts",
};
const ENDPOINTS = [
  ["/api/v1/ocr/extract", "POST"], ["/api/v1/ocr/jobs/{id}", "GET"], ["/api/v1/ocr/jobs/{id}/result", "GET"], ["/api/v1/usage", "GET"],
] as const;

/** Repeatable pseudo-random numbers in [0, 1). */
function randomFrom(seed: string): () => number {
  let state = stableHash(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);

type Draft = {
  name: string; mimeType: string; pages?: number; languages: string[]; text: string;
  fields: Record<string, ExtractedFieldValue>;
};

function draftOf(category: DocumentCategory, n: number, at: number, customer: string, random: () => number): Draft {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const money = (low: number, high: number) => Math.round((low + random() * (high - low)) * 100) / 100;
  const languages = random() < 0.35 ? ["km", "en"] : ["en"];
  const khmer = languages[0] === "km";
  switch (category) {
    case "invoice": {
      const supplier = pick(SUPPLIERS);
      const issued = at - (1 + Math.floor(random() * 6)) * DAY_MS;
      const subtotal = money(35, 1900);
      const tax = Math.round(subtotal * 10) / 100;
      const total = Math.round((subtotal + tax) * 100) / 100;
      const number = `INV-2026-${String(100 + n * 7)}`;
      return {
        name: `invoice_${slug(supplier)}_${number.slice(-3)}.pdf`,
        mimeType: "application/pdf",
        pages: 1 + Math.floor(random() * 4),
        languages,
        text: `${khmer ? "វិក្កយបត្រ\n" : ""}${supplier.toUpperCase()}\nInvoice ${number}\nIssued ${day(issued)} · Due ${day(issued + 30 * DAY_MS)}\nBill to: ${customer}\nSubtotal ... ${subtotal.toFixed(2)}\nVAT 10% ... ${tax.toFixed(2)}\nTotal ... ${total.toFixed(2)} USD`,
        fields: {
          invoice_number: number, supplier, customer, issue_date: day(issued), due_date: day(issued + 30 * DAY_MS),
          currency: "USD", subtotal, tax, total,
        },
      };
    }
    case "receipt": {
      const merchant = pick(MERCHANTS);
      const total = money(3, 95);
      const paid = pick(["cash", "card", "KHQR"]);
      const png = random() < 0.3;
      return {
        name: `receipt_${slug(merchant)}_${day(at).slice(5)}-${n}.${png ? "png" : "jpg"}`,
        mimeType: png ? "image/png" : "image/jpeg",
        pages: 1,
        languages,
        text: `${merchant.toUpperCase()}\n${khmer ? "បង្កាន់ដៃ" : "Receipt"} · ${day(at)}\nTotal ${total.toFixed(2)} USD\nPaid by ${paid}`,
        fields: { merchant, transaction_date: day(at), currency: "USD", total, payment_method: paid },
      };
    }
    case "form": {
      const form = pick(FORMS);
      const applicant = pick(APPLICANTS);
      return {
        name: `${slug(form)}_${slug(applicant)}_${n}.pdf`,
        mimeType: "application/pdf",
        pages: 1 + Math.floor(random() * 3),
        languages,
        text: `${form.toUpperCase()}\nName: ${applicant}\nSubmitted ${day(at)}\nSigned: yes`,
        fields: { form_type: slug(form).replaceAll("-", "_"), applicant_name: applicant, submission_date: day(at) },
      };
    }
    case "report": {
      const report = pick(REPORTS);
      const month = MONTHS[new Date(at).getUTCMonth()];
      const notes = report === "field-visit-notes" || report === "customer-feedback";
      return {
        name: `${report}_${month}-${n}.${notes ? "txt" : "csv"}`,
        mimeType: notes ? "text/plain" : "text/csv",
        languages: ["en"],
        text: notes
          ? `${report.replaceAll("-", " ")}\nVisits planned: ${3 + (n % 5)}\nFollow-up: send the corrected copies by ${day(at + 7 * DAY_MS)}`
          : `week,items,flagged\n1,${12 + n},${n % 4}\n2,${15 + n},${n % 3}\n3,${9 + n},0`,
        fields: {},
      };
    }
    case "other": {
      const contract = pick(CONTRACTS);
      const party = pick(SUPPLIERS);
      return {
        name: `${slug(contract)}_${slug(party)}_${n}.pdf`,
        mimeType: "application/pdf",
        pages: 3 + Math.floor(random() * 12),
        languages,
        text: `${contract.toUpperCase()}\nBetween ${customer} and ${party}\nEffective ${day(at)}\nTerm: 12 months`,
        fields: { document_type: "contract", title: contract, party, effective_date: day(at), language: languages[0] },
      };
    }
  }
}

function statusOf(roll: number): OcrStatus {
  return roll < 0.7 ? "completed" : roll < 0.79 ? "needs_review" : roll < 0.88 ? "failed" : "not_processed";
}

export function buildContent(spec: ContentSpec): WorkspaceContent {
  const random = randomFrom(spec.id);
  const active = spec.people.filter((user) => !user.disabled);
  const editors = (active.length ? active : spec.people).filter((user) => user.role !== "viewer");
  const owner = editors.find((user) => user.role === "owner") ?? editors[0];
  const start = SAMPLE_TODAY - spec.days * DAY_MS;

  const folders: Folder[] = [];
  const home = (category: DocumentCategory, n: number): Id | null => {
    const known = spec.folders?.[category];
    if (known) return known[n % known.length];
    const id = `f-${spec.id}-${category}`;
    if (!folders.some((folder) => folder.id === id)) {
      const createdAt = iso(start - DAY_MS + folders.length * 300_000);
      folders.push({ id, kind: "folder", parentId: null, name: FOLDER_NAMES[category], ownerId: owner.id, createdAt, updatedAt: createdAt, trashedAt: null });
    }
    return id;
  };
  const folderName = (id: Id | null) =>
    id === null ? "All documents" : (folders.find((folder) => folder.id === id)?.name ?? null);

  const documents: Document[] = [];
  const jobs: OcrJob[] = [];
  const activity: ActivityEvent[] = [];
  const audit: AuditLogEntry[] = [];

  const log = (at: string, user: User, entry: Pick<AuditLogEntry, "action" | "doctype" | "details" | "severity"> & Partial<AuditLogEntry>) =>
    audit.push({ id: `audit-${spec.id}-${audit.length + 1}`, at, userId: user.id, userName: user.name, ...entry });
  const act = (at: string, type: ActivityEvent["type"], message: string, documentId?: Id) =>
    activity.push({ id: `act-${spec.id}-${activity.length + 1}`, at, type, message, documentId });

  for (let n = 1; n <= spec.documents; n++) {
    const category = CATEGORIES[(n - 1) % CATEGORIES.length];
    // Spread over the whole period, in working hours (Phnom Penh is UTC+7).
    const created = start + Math.floor(((n - random()) / spec.documents) * spec.days) * DAY_MS + (90 + Math.floor(random() * 500)) * 60_000;
    const draft = draftOf(category, n, created, spec.name, random);
    const user = editors[Math.floor(random() * editors.length)];
    const status = category === "report" ? "not_processed" : statusOf(random());
    const id = `doc-${spec.id}-${n}`;
    const parentId = home(category, n);
    const fromApi = spec.keys.length > 0 && category !== "report" && random() < 0.25;
    const read = status === "completed" || status === "needs_review";
    const size = draft.mimeType.startsWith("image/")
      ? 380_000 + random() * 2_400_000
      : draft.mimeType === "application/pdf"
        ? 60_000 + (draft.pages ?? 1) * (45_000 + random() * 160_000)
        : 2_000 + random() * 24_000;

    const fields = { ...draft.fields };
    if (status === "needs_review") fields[category === "invoice" || category === "receipt" ? "total" : Object.keys(fields)[1]] = null;

    const doc: Document = {
      id, kind: "file", parentId, name: draft.name, mimeType: draft.mimeType, sizeBytes: Math.round(size), ownerId: user.id,
      source: fromApi ? "api" : "upload", category, ocrStatus: status, createdAt: iso(created), updatedAt: iso(created), trashedAt: null,
      languages: draft.languages,
      ocrOutcome: status === "needs_review" || status === "failed" ? status : "completed",
      ...(draft.pages ? { pageCount: draft.pages } : {}),
      ...(draft.mimeType === "application/pdf"
        ? { previewFixtureUrl: "/demo/sample-invoice.pdf" }
        : draft.mimeType.startsWith("image/")
          ? { previewFixtureUrl: status === "failed" ? "/demo/unreadable-scan.png" : "/demo/sample-receipt.png" }
          : {}),
      ...(read || category === "report" ? { extractedText: draft.text } : {}),
      ...(read ? { extractedFields: fields } : {}),
    };
    documents.push(doc);
    const place = folderName(parentId);
    act(doc.createdAt, "document_uploaded", place ? `${doc.name} uploaded to ${place}` : `${doc.name} uploaded`, id);
    log(doc.createdAt, user, {
      action: "Create", doctype: "Document", resource: doc.name, severity: "info",
      details: `${doc.name} uploaded${fromApi ? " through the API" : ""}`,
    });
    if (status === "not_processed") continue;

    // Some documents were read twice: the first run failed.
    const runs: OcrStatus[] = status !== "failed" && random() < 0.12 ? ["failed", status] : [status];
    let queued = created + (20 + Math.floor(random() * 200)) * 1000;
    runs.forEach((result, run) => {
      const duration = 2_400 + Math.round((doc.pageCount ?? 1) * (2_800 + random() * 5_200));
      const started = queued + 1_000 + Math.floor(random() * 9_000);
      const finished = started + duration;
      const failure = FAILURES[draft.mimeType === "application/pdf" ? Math.floor(random() * 3) : Math.floor(random() * 2)];
      jobs.push({
        id: `job-${spec.id}-${jobs.length + 1}`, documentId: id, status: result, attempt: run + 1,
        createdAt: iso(queued), startedAt: iso(started), finishedAt: iso(finished), updatedAt: iso(finished), durationMs: duration,
        ...(result === "failed" ? { errorCode: failure[0], errorMessage: failure[1] } : {}),
        options: {
          language: draft.languages[0] === "km" ? "km" : "auto", autoDetectLanguage: draft.languages[0] !== "km", modelId: "",
          outputFormat: "text", preprocess: true, autoRotate: true, preserveLayout: category === "invoice" || category === "form",
        },
      });
      if (result === "failed") {
        act(iso(finished), "ocr_failed", `OCR failed for ${doc.name}`, id);
        log(iso(finished), user, {
          action: "Fail", doctype: "OCR Job", details: `OCR failed for ${doc.name}`, resource: doc.name, severity: "critical",
          changes: [{ field: "Status", from: "Processing", to: "Failed" }],
        });
      } else {
        act(iso(finished), "ocr_completed", `OCR ${result === "completed" ? "completed" : "needs review"} for ${doc.name}`, id);
      }
      doc.updatedAt = iso(finished);
      queued = finished + (3 + Math.floor(random() * 25)) * 60_000;
    });

    if (status === "completed" && random() < 0.2) {
      const saved = iso(queued + 5 * 60_000);
      doc.correctedFields = { ...fields };
      doc.updatedAt = saved;
      act(saved, "extraction_saved", `Extraction corrections saved for ${doc.name}`, id);
      log(saved, user, {
        action: "Review", doctype: "Document", details: `Extraction corrections saved for ${doc.name}`, resource: doc.name,
        severity: "info", changes: Object.keys(fields).slice(0, 2).map((field) => ({ field: field.replaceAll("_", " ") })),
      });
    }
  }

  // Two old files in the trash, when there are enough to spare.
  if (spec.documents >= 20) {
    for (const doc of documents.filter((d) => d.ocrStatus === "completed").slice(0, 2)) {
      doc.trashedAt = iso(SAMPLE_TODAY - 3 * DAY_MS + 200 * 60_000);
      doc.updatedAt = doc.trashedAt;
      act(doc.trashedAt, "document_trashed", `${doc.name} moved to trash`, doc.id);
      log(doc.trashedAt, owner, {
        action: "Delete", doctype: "Document", details: `${doc.name} moved to trash`, resource: doc.name, severity: "warning",
      });
    }
  }

  // ── API keys and the requests made with them ──
  const apiKeys: ApiKeySummary[] = [];
  const usageEvents: UsageEvent[] = [];
  spec.keys.forEach((key, k) => {
    const id = `key-${spec.id}-${k + 1}`;
    const createdAt = iso(SAMPLE_TODAY - key.created * DAY_MS + (120 + k * 31) * 60_000);
    let lastUsedAt: string | null = null;
    for (let ago = Math.min(key.created - 1, 45); ago > (key.revoked ?? 0); ago--) {
      for (let r = Math.floor(random() * ((key.perDay ?? 0) + 1)); r > 0; r--) {
        const [endpoint, method] = ENDPOINTS[Math.floor(random() * ENDPOINTS.length)];
        const roll = random();
        const at = iso(SAMPLE_TODAY - ago * DAY_MS + (100 + Math.floor(random() * 900)) * 60_000);
        if (!lastUsedAt || at > lastUsedAt) lastUsedAt = at;
        usageEvents.push({
          id: `usage-${spec.id}-${usageEvents.length + 1}`, at, endpoint, method, apiKeyId: id,
          responseStatus: roll < 0.88 ? 200 : roll < 0.92 ? 400 : roll < 0.95 ? 404 : roll < 0.98 ? 429 : 413,
          latencyMs: Math.round(method === "POST" ? 420 + random() * 1_600 : 60 + random() * 260),
        });
      }
    }
    apiKeys.push({
      id, label: key.label, prefix: `socr_${(stableHash(id) >>> 0).toString(36).slice(0, 3)}`, createdAt, lastUsedAt,
      status: key.revoked === undefined ? "active" : "revoked", scopes: key.scopes,
    });
    act(createdAt, "key_created", `API key "${key.label}" created`);
    log(createdAt, owner, { action: "Create", doctype: "API Key", details: `API key "${key.label}" created`, resource: key.label, severity: "warning" });
    if (key.revoked !== undefined) {
      const revokedAt = iso(SAMPLE_TODAY - key.revoked * DAY_MS + 1_010 * 60_000);
      act(revokedAt, "key_revoked", `API key "${key.label}" revoked`);
      log(revokedAt, owner, {
        action: "Revoke", doctype: "API Key", details: `API key "${key.label}" revoked`, resource: key.label, severity: "critical",
        changes: [{ field: "Status", from: "Active", to: "Revoked" }],
      });
    }
  });

  // ── Assistant conversations, answered from the documents' own fields ──
  const threads: ChatThread[] = [];
  const messages: ChatMessage[] = [];
  const asked = documents.filter((d) => !d.trashedAt && d.ocrStatus === "completed" && (d.category === "invoice" || d.category === "receipt"));
  asked.slice(-(spec.chats ?? 0) || asked.length).forEach((doc, i) => {
    const f = doc.extractedFields!;
    const [title, question, answer] =
      doc.category === "receipt"
        ? [`Receipt from ${f.merchant}`, "How was this receipt paid?", `**${doc.name}** was paid by **${f.payment_method}**: ${f.total} USD on ${f.transaction_date}.`]
        : i % 2
          ? [`Due date of ${f.invoice_number}`, "When is this invoice due?", `Invoice **${f.invoice_number}** from ${f.supplier} is due on **${f.due_date}**.`]
          : [`Total of ${f.invoice_number}`, "What is the total on this invoice?", `The total on **${doc.name}** is **${f.total} USD** (subtotal ${f.subtotal} + VAT ${f.tax}).`];
    const threadId = `thread-${spec.id}-${i + 1}`;
    const at = Date.parse(doc.updatedAt) + 15 * 60_000;
    threads.push({ id: threadId, title, createdAt: iso(at), updatedAt: iso(at + 40_000), documentId: doc.id });
    messages.push(
      { id: `${threadId}-1`, threadId, role: "user", text: question, createdAt: iso(at), documentId: doc.id, mock: true },
      { id: `${threadId}-2`, threadId, role: "assistant", text: answer, createdAt: iso(at + 40_000), documentId: doc.id, mock: true,
        blocks: [{ type: "documents", documents: [{ id: doc.id, name: doc.name, mimeType: doc.mimeType, status: doc.ocrStatus }] }] },
    );
  });

  return {
    folders, documents, jobs, apiKeys, usageEvents, threads, messages,
    activity: activity.sort(newest).slice(0, 40),
    audit: audit.sort(newest).slice(0, 50),
  };
}
