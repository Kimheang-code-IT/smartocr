import type {
  ActivityEvent,
  ApiKeySummary,
  AuditLogEntry,
  ChatMessage,
  ChatThread,
  Document,
  Folder,
  OcrJob,
  RoleDefinition,
  UsageEvent,
  User,
} from "@/lib/types";
import { buildContent, type ContentSpec, type WorkspaceContent } from "@/lib/mock/generate";
import { HOME_WORKSPACE, ORGANIZATIONS, SAMPLE_PEOPLE, TEAM_WORKSPACES } from "@/lib/mock/organizations";
import { sampleShift } from "@/lib/mock/sample-time";

/**
 * Deterministic demo fixtures (spec §12.3).
 *
 * All IDs are stable, timestamps keep their distance to each other, and records
 * reference each other (document ↔ job ↔ activity ↔ chat context). The mock
 * database copies this seed on reset so "Reset demo data" is repeatable.
 * Nothing in here is measured evidence — it is labelled demo data in the UI.
 */

export const OWNER_USER: User = {
  id: "u-demo-analyst",
  name: "Alex Chen",
  email: "demo@smartocr.local",
  role: "owner",
  emailVerified: true,
  lastLoginAt: "2026-11-20T07:50:00.000Z",
  createdAt: "2025-11-15T02:00:00.000Z",
};

export const TEAMMATE_USER: User = {
  id: "u-team-mate",
  name: "Sokha Chen",
  email: "sokha@smartocr.local",
  role: "member",
  emailVerified: true,
  lastLoginAt: "2026-11-20T08:20:00.000Z",
  createdAt: "2026-02-03T03:00:00.000Z",
};

/**
 * Demo platform administrator (SmartOCR staff). Sign in with this email to
 * open the admin portal; every other demo account is a regular user —
 * including the workspace owners.
 */
export const PLATFORM_ADMIN_USER: User = {
  id: "u-platform-admin",
  name: "Platform Admin",
  email: "admin@smartocr.local",
  role: "member",
  platformRole: "super_admin",
  position: "Platform administrator",
  lastLoginAt: "2026-11-20T08:30:00.000Z",
  emailVerified: true,
  createdAt: "2025-10-20T01:00:00.000Z",
};

export const SEED_USERS: User[] = [
  OWNER_USER,
  TEAMMATE_USER,
  PLATFORM_ADMIN_USER,
  {
    id: "u-manager-vida",
    name: "Vida Pich",
    email: "vida@smartocr.local",
    role: "owner",
    position: "Operations Manager",
    lastLoginAt: "2026-11-20T09:05:00.000Z",
  },
  {
    id: "u-analyst-dara",
    name: "Chan Dara",
    email: "dara@smartocr.local",
    role: "member",
    position: "Data Analyst",
    lastLoginAt: "2026-11-19T14:40:00.000Z",
  },
  {
    id: "u-finance-ratana",
    name: "Lim Ratana",
    email: "ratana@smartocr.local",
    role: "member",
    position: "Finance Officer",
    lastLoginAt: "2026-11-18T08:15:00.000Z",
  },
  {
    id: "u-auditor-sophy",
    name: "Nhep Sophy",
    email: "sophy@smartocr.local",
    role: "viewer",
    position: "External Auditor",
    lastLoginAt: "2026-11-15T11:02:00.000Z",
  },
  {
    id: "u-intern-nita",
    name: "Pich Nita",
    email: "nita@smartocr.local",
    role: "viewer",
    position: "Intern (archived account)",
    disabled: true,
    lastLoginAt: "2026-10-30T16:48:00.000Z",
  },
];

// ── Roles & permissions (ERPNext-style matrix) ─────────────────────────────

export const SEED_ROLES: RoleDefinition[] = [
  {
    id: "role-owner",
    name: "Owner",
    description: "Full administrative control over the workspace.",
    permissions: [
      { role: "Owner", doctype: "Document", actions: ["view", "create", "edit", "delete", "archive"] },
      { role: "Owner", doctype: "Folder", actions: ["view", "create", "edit", "delete", "archive"] },
      { role: "Owner", doctype: "OCR Job", actions: ["view", "create", "edit", "delete"] },
      { role: "Owner", doctype: "API Key", actions: ["view", "create", "edit", "delete"] },
      { role: "Owner", doctype: "User", actions: ["view", "create", "edit", "delete"] },
      { role: "Owner", doctype: "Role", actions: ["view", "create", "edit", "delete"] },
      { role: "Owner", doctype: "Audit Log", actions: ["view"] },
    ],
    system: true,
  },
  {
    id: "role-member",
    name: "Member",
    description: "Works with documents and OCR jobs; no workspace administration.",
    permissions: [
      { role: "Member", doctype: "Document", actions: ["view", "create", "edit"] },
      { role: "Member", doctype: "Folder", actions: ["view", "create", "edit"] },
      { role: "Member", doctype: "OCR Job", actions: ["view", "create", "edit"] },
      { role: "Member", doctype: "API Key", actions: ["view"] },
      { role: "Member", doctype: "User", actions: ["view"] },
    ],
    system: true,
  },
  {
    id: "role-viewer",
    name: "Viewer",
    description: "Read-only access for reviewers and auditors.",
    permissions: [
      { role: "Viewer", doctype: "Document", actions: ["view"] },
      { role: "Viewer", doctype: "Folder", actions: ["view"] },
      { role: "Viewer", doctype: "OCR Job", actions: ["view"] },
      { role: "Viewer", doctype: "API Key", actions: [] },
      { role: "Viewer", doctype: "User", actions: [] },
    ],
    system: true,
  },
  {
    id: "role-finance",
    name: "Finance",
    description: "Processes invoices and receipts; cannot delete records.",
    permissions: [
      { role: "Finance", doctype: "Document", actions: ["view", "create", "edit", "submit"] },
      { role: "Finance", doctype: "Folder", actions: ["view"] },
      { role: "Finance", doctype: "OCR Job", actions: ["view", "create"] },
    ],
  },
];

// ── Audit trail (seeded + appended by admin mutations) ─────────────────────

export const SEED_AUDIT: AuditLogEntry[] = [
  {
    id: "audit-001",
    at: "2026-11-20T08:31:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Create",
    doctype: "Document",
    details: "receipt_hotel-deposit.pdf uploaded to Receipts",
    resource: "receipt_hotel-deposit.pdf",
    changes: [{ field: "Folder", to: "Receipts" }],
    severity: "info",
  },
  {
    id: "audit-002",
    at: "2026-11-19T15:13:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Start",
    doctype: "OCR Job",
    details: "OCR started for survey_response_03.svg",
    resource: "survey_response_03.svg",
    changes: [{ field: "Status", from: "Queued", to: "Processing" }],
    severity: "info",
  },
  {
    id: "audit-003",
    at: "2026-11-17T09:20:00.000Z",
    userId: "u-manager-vida",
    userName: "Vida Pich",
    action: "Update",
    doctype: "Role",
    details: "Granted submit permission to Finance on Document",
    resource: "Finance",
    changes: [{ field: "Submit on Document", from: "Off", to: "On" }],
    severity: "warning",
  },
  {
    id: "audit-004",
    at: "2026-11-16T11:48:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Fail",
    doctype: "OCR Job",
    details: "OCR failed for unreadable_scan_handwritten-form.png",
    resource: "unreadable_scan_handwritten-form.png",
    changes: [{ field: "Status", from: "Processing", to: "Failed" }],
    severity: "critical",
  },
  {
    id: "audit-005",
    at: "2026-11-14T13:30:00.000Z",
    userId: "u-manager-vida",
    userName: "Vida Pich",
    action: "Create",
    doctype: "User",
    details: "Invited Lim Ratana (ratana@smartocr.local) as Member",
    resource: "ratana@smartocr.local",
    changes: [{ field: "Role", to: "Member" }],
    severity: "info",
  },
  {
    id: "audit-006",
    at: "2026-11-12T10:39:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Review",
    doctype: "Document",
    details: "Extraction corrections saved for invoice_acme-hosting_november.pdf",
    resource: "invoice_acme-hosting_november.pdf",
    changes: [
      { field: "Invoice number" },
      { field: "Total" },
      { field: "Due date" },
      { field: "Vendor" },
    ],
    severity: "info",
  },
  {
    id: "audit-007",
    at: "2026-11-10T14:05:00.000Z",
    userId: "u-manager-vida",
    userName: "Vida Pich",
    action: "Archive",
    doctype: "Document",
    details: "3 expired 2025 receipts moved to the archive",
    resource: "3 receipts from 2025",
    changes: [{ field: "Location", from: "Receipts", to: "Archive" }],
    severity: "warning",
  },
  {
    id: "audit-008",
    at: "2026-11-05T16:22:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Disable",
    doctype: "User",
    details: "Disabled account Pich Nita (nita@smartocr.local) after the internship ended",
    resource: "nita@smartocr.local",
    changes: [{ field: "Status", from: "Active", to: "Disabled" }],
    severity: "warning",
  },
  {
    id: "audit-009",
    at: "2026-11-01T09:02:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Create",
    doctype: "API Key",
    details: "API key \"Reporting client\" created",
    resource: "Reporting client",
    changes: [{ field: "Name" }, { field: "Scopes" }, { field: "Expires at" }],
    severity: "warning",
  },
  {
    id: "audit-010",
    at: "2026-10-28T17:21:00.000Z",
    userId: "u-demo-analyst",
    userName: "Alex Chen",
    action: "Revoke",
    doctype: "API Key",
    details: "API key \"Mobile app (old)\" revoked",
    resource: "Mobile app (old)",
    changes: [{ field: "Status", from: "Active", to: "Revoked" }],
    severity: "critical",
  },
];

export const SEED_FOLDERS: Folder[] = [
  {
    id: "f-invoices",
    kind: "folder",
    parentId: null,
    name: "Invoices",
    ownerId: OWNER_USER.id,
    createdAt: "2026-10-12T08:00:00.000Z",
    updatedAt: "2026-11-14T10:12:00.000Z",
    trashedAt: null,
  },
  {
    id: "f-invoices-2026",
    kind: "folder",
    parentId: "f-invoices",
    name: "2026",
    ownerId: OWNER_USER.id,
    createdAt: "2026-10-20T08:00:00.000Z",
    updatedAt: "2026-11-12T15:40:00.000Z",
    trashedAt: null,
  },
  {
    id: "f-receipts",
    kind: "folder",
    parentId: null,
    name: "Receipts",
    ownerId: OWNER_USER.id,
    createdAt: "2026-10-12T08:05:00.000Z",
    updatedAt: "2026-11-16T09:02:00.000Z",
    trashedAt: null,
  },
  {
    id: "f-forms",
    kind: "folder",
    parentId: null,
    name: "Forms",
    ownerId: OWNER_USER.id,
    createdAt: "2026-10-12T08:10:00.000Z",
    updatedAt: "2026-11-15T13:30:00.000Z",
    trashedAt: null,
  },
  {
    id: "f-reports",
    kind: "folder",
    parentId: null,
    name: "Reports",
    ownerId: TEAMMATE_USER.id,
    createdAt: "2026-10-15T11:00:00.000Z",
    updatedAt: "2026-11-10T08:45:00.000Z",
    trashedAt: null,
  },
  {
    id: "f-archive",
    kind: "folder",
    parentId: null,
    name: "Archive",
    ownerId: OWNER_USER.id,
    createdAt: "2026-10-15T11:00:00.000Z",
    updatedAt: "2026-10-15T11:00:00.000Z",
    trashedAt: null,
  },
];

export const SEED_DOCUMENTS: Document[] = [
  // ── Invoices ──────────────────────────────────────────────────────────────
  {
    id: "doc-inv-001",
    kind: "file",
    parentId: "f-invoices",
    name: "invoice_mekong-office-supply_2026-10.pdf",
    mimeType: "application/pdf",
    sizeBytes: 182_400,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "invoice",
    ocrStatus: "completed",
    createdAt: "2026-11-05T09:10:00.000Z",
    updatedAt: "2026-11-06T09:24:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    extractedText:
      "MEKONG OFFICE SUPPLY CO.\nInvoice INV-2026-014\nIssued 2026-10-04 · Due 2026-11-03\n" +
      "Copy paper A4 20 boxes ....... 120.00\nToner cartridge .................. 86.00\nStapler set ........................... 40.00\nSubtotal ... 246.00\nVAT 10% ... 24.60\nTotal ... 270.60 USD",
    extractedFields: {
      invoice_number: "INV-2026-014",
      supplier: "Mekong Office Supply Co.",
      customer: "SmartOCR Project Team",
      issue_date: "2026-10-04",
      due_date: "2026-11-03",
      currency: "USD",
      subtotal: 246.0,
      tax: 24.6,
      total: 270.6,
    },
    ocrOutcome: "completed",
  },
  {
    id: "doc-inv-002",
    kind: "file",
    parentId: "f-invoices",
    name: "invoice_វិក្កយបត្រ_០១.pdf",
    mimeType: "application/pdf",
    sizeBytes: 96_800,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "invoice",
    ocrStatus: "completed",
    createdAt: "2026-11-09T14:02:00.000Z",
    updatedAt: "2026-11-09T14:20:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["km", "en"],
    extractedText:
      "វិក្កយបត្រ\nInvoice number: INV-2026-021\nSupplier: Phnom Penh Print Shop\nSubtotal ... 118.50\nVAT ... 8.30\nTotal ... 126.80 USD",
    extractedFields: {
      invoice_number: "INV-2026-021",
      supplier: "Phnom Penh Print Shop",
      customer: null,
      issue_date: "2026-11-08",
      due_date: "2026-11-22",
      currency: "USD",
      subtotal: 118.5,
      tax: 8.3,
      total: 126.8,
    },
    ocrOutcome: "completed",
  },
  {
    id: "doc-inv-003",
    kind: "file",
    parentId: "f-invoices",
    name: "invoice_acme-hosting_november.pdf",
    mimeType: "application/pdf",
    sizeBytes: 88_100,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "invoice",
    ocrStatus: "needs_review",
    createdAt: "2026-11-12T10:30:00.000Z",
    updatedAt: "2026-11-13T08:15:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    extractedText:
      "ACME CLOUD HOSTING\nInvoice INV-2026-027\nMonthly hosting, November 2026\nSubtotal ... 59.00\nVAT 10% ... 5.90\nTotal amount field was unreadable in the scan",
    extractedFields: {
      invoice_number: "INV-2026-027",
      supplier: "Acme Cloud Hosting",
      customer: "SmartOCR Project Team",
      issue_date: "2026-11-01",
      due_date: "2026-11-15",
      currency: "USD",
      subtotal: 59.0,
      tax: 5.9,
      // Deliberately missing so the UI shows the documented "Not found" state.
      total: null,
    },
    ocrOutcome: "needs_review",
  },
  {
    id: "doc-inv-004",
    kind: "file",
    parentId: "f-invoices",
    name: "invoice_scan_unreadable.pdf",
    mimeType: "application/pdf",
    sizeBytes: 210_300,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "invoice",
    ocrStatus: "failed",
    createdAt: "2026-11-11T16:45:00.000Z",
    updatedAt: "2026-11-11T16:52:00.000Z",
    trashedAt: null,
    pageCount: 2,
    previewFixtureUrl: "/demo/unreadable-scan.png",
    languages: ["en"],
    ocrOutcome: "failed",
  },
  {
    id: "doc-inv-2026-001",
    kind: "file",
    parentId: "f-invoices-2026",
    name: "invoice_q1-utilities_2026.pdf",
    mimeType: "application/pdf",
    sizeBytes: 74_600,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "invoice",
    ocrStatus: "completed",
    createdAt: "2026-10-22T09:00:00.000Z",
    updatedAt: "2026-10-22T09:11:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    extractedText:
      "UTILITY BILL Q1 2026\nAccount 88-1204\nElectricity 41.20\nWater 12.80\nTotal ... 54.00 USD",
    extractedFields: {
      invoice_number: "UTIL-Q1-2026",
      supplier: "City Utilities",
      customer: "SmartOCR Project Team",
      issue_date: "2026-10-20",
      due_date: "2026-11-10",
      currency: "USD",
      subtotal: 54.0,
      tax: 0,
      total: 54.0,
    },
    ocrOutcome: "completed",
  },

  // ── Receipts ──────────────────────────────────────────────────────────────
  {
    id: "doc-rcp-001",
    kind: "file",
    parentId: "f-receipts",
    name: "receipt_blossom-cafe_team-lunch.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 840_000,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "receipt",
    ocrStatus: "completed",
    createdAt: "2026-11-02T12:40:00.000Z",
    updatedAt: "2026-11-02T12:52:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-receipt.png",
    languages: ["en"],
    extractedText:
      "BLOSSOM CAFÉ\nTable 4 · 2026-11-02\nTeam lunch 34.50 USD\nPaid with cash",
    extractedFields: {
      merchant: "Blossom Café",
      transaction_date: "2026-11-02",
      currency: "USD",
      total: 34.5,
      payment_method: "cash",
    },
    ocrOutcome: "completed",
  },
  {
    id: "doc-rcp-002",
    kind: "file",
    parentId: "f-receipts",
    name: "receipt_city-taxi_airport-run.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 690_000,
    ownerId: TEAMMATE_USER.id,
    source: "demo",
    category: "receipt",
    ocrStatus: "completed",
    createdAt: "2026-11-08T18:10:00.000Z",
    updatedAt: "2026-11-08T18:21:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-receipt.png",
    languages: ["km", "en"],
    extractedText:
      "CITY TAXI CO-OP\nTrip: Airport → Riverside\n2026-11-08 · 16.00 USD\nPayment: card",
    extractedFields: {
      merchant: "City Taxi Co-op",
      transaction_date: "2026-11-08",
      currency: "USD",
      total: 16.0,
      payment_method: "card",
    },
    ocrOutcome: "completed",
  },
  {
    id: "doc-rcp-003",
    kind: "file",
    parentId: "f-receipts",
    name: "receipt_stationery-run.png",
    mimeType: "image/png",
    sizeBytes: 512_000,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "receipt",
    ocrStatus: "not_processed",
    createdAt: "2026-11-17T10:05:00.000Z",
    updatedAt: "2026-11-17T10:05:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-receipt.png",
    languages: ["en"],
    ocrOutcome: "completed",
  },
  {
    id: "doc-rcp-004",
    kind: "file",
    parentId: "f-receipts",
    name: "receipt_hotel-deposit.pdf",
    mimeType: "application/pdf",
    sizeBytes: 143_200,
    ownerId: TEAMMATE_USER.id,
    source: "demo",
    category: "receipt",
    ocrStatus: "queued",
    createdAt: "2026-11-20T08:31:00.000Z",
    updatedAt: "2026-11-20T08:31:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    ocrOutcome: "completed",
  },

  // ── Forms ─────────────────────────────────────────────────────────────────
  {
    id: "doc-form-001",
    kind: "file",
    parentId: "f-forms",
    name: "registration_form_student_v3.pdf",
    mimeType: "application/pdf",
    sizeBytes: 220_900,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "form",
    ocrStatus: "completed",
    createdAt: "2026-11-03T09:55:00.000Z",
    updatedAt: "2026-11-04T11:02:00.000Z",
    trashedAt: null,
    pageCount: 2,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    extractedText:
      "STUDENT REGISTRATION FORM v3\nApplicant: Chan Dara\nProgram: Computer Science\nSubmitted 2026-11-03",
    extractedFields: {
      form_type: "student_registration",
      applicant_name: "Chan Dara",
      program: "Computer Science",
      submission_date: "2026-11-03",
    },
    ocrOutcome: "completed",
  },
  {
    id: "doc-form-002",
    kind: "file",
    parentId: "f-forms",
    name: "survey_response_03.svg",
    mimeType: "image/svg+xml",
    sizeBytes: 24_300,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "form",
    ocrStatus: "processing",
    createdAt: "2026-11-19T15:12:00.000Z",
    updatedAt: "2026-11-19T15:12:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/sample-form.svg",
    languages: ["en"],
    ocrOutcome: "needs_review",
  },
  {
    id: "doc-form-003",
    kind: "file",
    parentId: "f-forms",
    name: "unreadable_scan_handwritten-form.png",
    mimeType: "image/png",
    sizeBytes: 1_240_000,
    ownerId: TEAMMATE_USER.id,
    source: "demo",
    category: "form",
    ocrStatus: "failed",
    createdAt: "2026-11-16T11:41:00.000Z",
    updatedAt: "2026-11-16T11:48:00.000Z",
    trashedAt: null,
    pageCount: 1,
    previewFixtureUrl: "/demo/unreadable-scan.png",
    languages: ["km"],
    ocrOutcome: "failed",
  },

  // ── Reports ───────────────────────────────────────────────────────────────
  {
    id: "doc-rpt-001",
    kind: "file",
    parentId: "f-reports",
    name: "processing_summary_october.csv",
    mimeType: "text/csv",
    sizeBytes: 18_400,
    ownerId: TEAMMATE_USER.id,
    source: "demo",
    category: "report",
    ocrStatus: "not_processed",
    createdAt: "2026-11-01T07:30:00.000Z",
    updatedAt: "2026-11-01T07:30:00.000Z",
    trashedAt: null,
    languages: ["en"],
    extractedText: "week,documents_processed,accuracy_review_flagged\nW40,12,2\nW41,15,1\nW42,9,0\nW43,18,3",
    ocrOutcome: "completed",
  },
  {
    id: "doc-rpt-002",
    kind: "file",
    parentId: "f-reports",
    name: "field-study_notes.txt",
    mimeType: "text/plain",
    sizeBytes: 9_800,
    ownerId: TEAMMATE_USER.id,
    source: "demo",
    category: "report",
    ocrStatus: "not_processed",
    createdAt: "2026-11-14T13:22:00.000Z",
    updatedAt: "2026-11-14T13:22:00.000Z",
    trashedAt: null,
    languages: ["en"],
    extractedText:
      "Field study notes: capture lighting conditions degrade OCR recall on shaded receipts; recommend pre-processing pass.",
    ocrOutcome: "completed",
  },

  // ── Root ──────────────────────────────────────────────────────────────────
  {
    id: "doc-root-001",
    kind: "file",
    parentId: null,
    name: "smartocr_getting-started.pdf",
    mimeType: "application/pdf",
    sizeBytes: 310_500,
    ownerId: OWNER_USER.id,
    source: "demo",
    category: "other",
    ocrStatus: "completed",
    createdAt: "2026-10-12T08:20:00.000Z",
    updatedAt: "2026-10-12T08:35:00.000Z",
    trashedAt: null,
    pageCount: 3,
    previewFixtureUrl: "/demo/sample-invoice.pdf",
    languages: ["en"],
    extractedText:
      "SmartOCR Getting Started\n1. Upload a document\n2. Run OCR\n3. Review extracted fields\n4. Export JSON/CSV",
    extractedFields: {
      document_type: "guide",
      title: "SmartOCR Getting Started",
      language: "en",
    },
    ocrOutcome: "completed",
  },
];

/** One job per document that has ever been processed; deterministic fields. */
export const SEED_JOBS: OcrJob[] = [
  {
    id: "job-001",
    documentId: "doc-inv-001",
    status: "completed",
    createdAt: "2026-11-05T09:12:00.000Z",
    updatedAt: "2026-11-05T09:16:00.000Z",
    attempt: 1,
    startedAt: "2026-11-05T09:12:30.000Z",
    finishedAt: "2026-11-05T09:16:20.000Z",
    durationMs: 230_000,
  },
  {
    id: "job-002",
    documentId: "doc-inv-002",
    status: "completed",
    createdAt: "2026-11-09T14:04:00.000Z",
    updatedAt: "2026-11-09T14:09:00.000Z",
    attempt: 1,
    startedAt: "2026-11-09T14:04:20.000Z",
    finishedAt: "2026-11-09T14:08:45.000Z",
    durationMs: 265_000,
  },
  {
    id: "job-003",
    documentId: "doc-inv-003",
    status: "needs_review",
    createdAt: "2026-11-12T10:32:00.000Z",
    updatedAt: "2026-11-12T10:39:00.000Z",
    attempt: 1,
    startedAt: "2026-11-12T10:32:20.000Z",
    finishedAt: "2026-11-12T10:38:50.000Z",
    durationMs: 390_000,
  },
  {
    id: "job-004",
    documentId: "doc-inv-004",
    status: "failed",
    createdAt: "2026-11-11T16:46:00.000Z",
    updatedAt: "2026-11-11T16:52:00.000Z",
    attempt: 2,
    errorCode: "extraction_failed",
    errorMessage:
      "The scan is too unclear to read. Retry, or upload a clearer copy.",
  },
  {
    id: "job-005",
    documentId: "doc-inv-2026-001",
    status: "completed",
    createdAt: "2026-10-22T09:01:00.000Z",
    updatedAt: "2026-10-22T09:05:00.000Z",
    attempt: 1,
    startedAt: "2026-10-22T09:01:20.000Z",
    finishedAt: "2026-10-22T09:05:10.000Z",
    durationMs: 230_000,
  },
  {
    id: "job-006",
    documentId: "doc-rcp-001",
    status: "completed",
    createdAt: "2026-11-02T12:42:00.000Z",
    updatedAt: "2026-11-02T12:47:00.000Z",
    attempt: 1,
    startedAt: "2026-11-02T12:42:20.000Z",
    finishedAt: "2026-11-02T12:46:55.000Z",
    durationMs: 275_000,
  },
  {
    id: "job-007",
    documentId: "doc-rcp-002",
    status: "completed",
    createdAt: "2026-11-08T18:12:00.000Z",
    updatedAt: "2026-11-08T18:16:00.000Z",
    attempt: 1,
    startedAt: "2026-11-08T18:12:20.000Z",
    finishedAt: "2026-11-08T18:16:05.000Z",
    durationMs: 225_000,
  },
  {
    id: "job-008",
    documentId: "doc-rcp-004",
    status: "queued",
    createdAt: "2026-11-20T08:31:30.000Z",
    updatedAt: "2026-11-20T08:31:30.000Z",
    attempt: 1,
  },
  {
    id: "job-009",
    documentId: "doc-form-001",
    status: "completed",
    createdAt: "2026-11-03T09:57:00.000Z",
    updatedAt: "2026-11-03T10:04:00.000Z",
    attempt: 1,
    startedAt: "2026-11-03T09:57:20.000Z",
    finishedAt: "2026-11-03T10:03:40.000Z",
    durationMs: 380_000,
  },
  {
    id: "job-010",
    documentId: "doc-form-002",
    status: "processing",
    createdAt: "2026-11-19T15:13:00.000Z",
    updatedAt: "2026-11-19T15:13:20.000Z",
    attempt: 1,
    startedAt: "2026-11-19T15:13:20.000Z",
  },
  {
    id: "job-011",
    documentId: "doc-form-003",
    status: "failed",
    createdAt: "2026-11-16T11:42:00.000Z",
    updatedAt: "2026-11-16T11:48:00.000Z",
    attempt: 1,
    errorCode: "extraction_failed",
    errorMessage:
      "The handwriting is too unclear to read. Retry, or upload a clearer copy.",
  },
  {
    id: "job-012",
    documentId: "doc-root-001",
    status: "completed",
    createdAt: "2026-10-12T08:22:00.000Z",
    updatedAt: "2026-10-12T08:30:00.000Z",
    attempt: 1,
    startedAt: "2026-10-12T08:22:20.000Z",
    finishedAt: "2026-10-12T08:29:40.000Z",
    durationMs: 440_000,
  },
];

export const SEED_API_KEYS: ApiKeySummary[] = [
  {
    id: "key-001",
    label: "Reporting client",
    prefix: "socr_7Kx",
    createdAt: "2026-11-01T09:00:00.000Z",
    lastUsedAt: "2026-11-20T14:02:00.000Z",
    status: "active",
    scopes: ["ocr:extract", "jobs:read", "usage:read"],
  },
  {
    id: "key-002",
    label: "Mobile app (old)",
    prefix: "socr_9Qm",
    createdAt: "2026-10-02T09:00:00.000Z",
    lastUsedAt: "2026-10-28T17:20:00.000Z",
    status: "revoked",
    scopes: ["ocr:extract"],
  },
];

const USAGE_ENDPOINTS = [
  { endpoint: "/api/v1/ocr/extract", method: "POST" as const },
  { endpoint: "/api/v1/ocr/jobs/{id}", method: "GET" as const },
  { endpoint: "/api/v1/ocr/jobs/{id}/result", method: "GET" as const },
  { endpoint: "/api/v1/usage", method: "GET" as const },
];

/**
 * Deterministic usage events: generated from a stable hash so the chart is
 * reproducible, spread over the 14 days up to 2026-11-20.
 */
export function buildSeedUsageEvents(): UsageEvent[] {
  const events: UsageEvent[] = [];
  let n = 0;
  for (let day = 7; day <= 20; day++) {
    const dateIso = `2026-11-${String(day).padStart(2, "0")}`;
    // Stable per-day request count between 2 and 6.
    const count = 2 + ((day * 7) % 5);
    for (let i = 0; i < count; i++) {
      n += 1;
      const pick = (day * 13 + i * 5) % USAGE_ENDPOINTS.length;
      const endpoint = USAGE_ENDPOINTS[pick]!;
      const statusRoll = (day * 11 + i * 3) % 9;
      const responseStatus: UsageEvent["responseStatus"] =
        statusRoll === 3 ? 400 : statusRoll === 6 ? 401 : statusRoll === 8 ? 429 : 200;
      const latency = 180 + ((day * 17 + i * 29) % 900);
      events.push({
        id: `usage-${String(n).padStart(3, "0")}`,
        at: `${dateIso}T${String(8 + i).padStart(2, "0")}:${String((i * 17) % 60).padStart(2, "0")}:00.000Z`,
        endpoint: endpoint.endpoint,
        method: endpoint.method,
        responseStatus,
        latencyMs: latency,
        apiKeyId: "key-001",
      });
    }
  }
  return events;
}

export const SEED_USAGE_EVENTS: UsageEvent[] = buildSeedUsageEvents();

export const SEED_THREADS: ChatThread[] = [
  {
    id: "thread-001",
    title: "Invoice totals",
    createdAt: "2026-11-18T10:00:00.000Z",
    updatedAt: "2026-11-18T10:01:00.000Z",
    documentId: "doc-inv-001",
  },
];

export const SEED_MESSAGES: ChatMessage[] = [
  {
    id: "msg-001",
    threadId: "thread-001",
    role: "user",
    text: "What is the total on this invoice?",
    createdAt: "2026-11-18T10:00:20.000Z",
    documentId: "doc-inv-001",
    mock: true,
  },
  {
    id: "msg-002",
    threadId: "thread-001",
    role: "assistant",
    text: "The extracted total on **invoice_mekong-office-supply_2026-10.pdf** is **270.60 USD** (subtotal 246.00 + VAT 24.60).",
    createdAt: "2026-11-18T10:01:00.000Z",
    documentId: "doc-inv-001",
    mock: true,
  },
];

export const SEED_ACTIVITY: ActivityEvent[] = [
  {
    id: "act-001",
    at: "2026-11-20T08:31:00.000Z",
    type: "document_uploaded",
    message: "receipt_hotel-deposit.pdf uploaded to Receipts",
    documentId: "doc-rcp-004",
  },
  {
    id: "act-002",
    at: "2026-11-19T15:13:00.000Z",
    type: "ocr_started",
    message: "OCR started for survey_response_03.svg",
    documentId: "doc-form-002",
  },
  {
    id: "act-003",
    at: "2026-11-17T10:05:00.000Z",
    type: "document_uploaded",
    message: "receipt_stationery-run.png uploaded to Receipts",
    documentId: "doc-rcp-003",
  },
  {
    id: "act-004",
    at: "2026-11-16T11:48:00.000Z",
    type: "ocr_failed",
    message: "OCR failed for unreadable_scan_handwritten-form.png",
    documentId: "doc-form-003",
  },
  {
    id: "act-005",
    at: "2026-11-13T08:15:00.000Z",
    type: "extraction_saved",
    message: "Extraction corrections saved for invoice_acme-hosting_november.pdf",
    documentId: "doc-inv-003",
  },
  {
    id: "act-006",
    at: "2026-11-12T10:39:00.000Z",
    type: "ocr_completed",
    message: "OCR needs review for invoice_acme-hosting_november.pdf",
    documentId: "doc-inv-003",
  },
  {
    id: "act-007",
    at: "2026-11-09T14:09:00.000Z",
    type: "ocr_completed",
    message: "OCR completed for invoice_វិក្កយបត្រ_០១.pdf",
    documentId: "doc-inv-002",
  },
  {
    id: "act-008",
    at: "2026-11-05T09:16:00.000Z",
    type: "ocr_completed",
    message: "OCR completed for invoice_mekong-office-supply_2026-10.pdf",
    documentId: "doc-inv-001",
  },
];

export interface SeedData {
  users: User[];
  folders: Folder[];
  documents: Document[];
  jobs: OcrJob[];
  apiKeys: ApiKeySummary[];
  usageEvents: UsageEvent[];
  threads: ChatThread[];
  messages: ChatMessage[];
  activity: ActivityEvent[];
  roles: RoleDefinition[];
  audit: AuditLogEntry[];
}

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

const folder = (id: string, name: string, parentId: string | null, createdAt: string): Folder => ({
  id, kind: "folder", parentId, name, ownerId: OWNER_USER.id, createdAt, updatedAt: createdAt, trashedAt: null,
});
const MORE_FOLDERS: Folder[] = [
  folder("f-contracts", "Contracts", null, "2026-10-13T03:00:00.000Z"),
  folder("f-receipts-travel", "Travel", "f-receipts", "2026-10-16T04:20:00.000Z"),
  folder("f-forms-hr", "Human resources", "f-forms", "2026-10-18T02:45:00.000Z"),
  folder("f-reports-monthly", "Monthly", "f-reports", "2026-10-21T07:10:00.000Z"),
];

const FULL = ["ocr:extract", "jobs:read", "usage:read"];
const READ = ["jobs:read", "usage:read"];

/** The workspace the sample accounts start in; added to the records written out above. */
const PERSONAL: Omit<ContentSpec, "people"> = {
  id: "ws-demo", name: "SmartOCR Project Team", documents: 36, days: 38, chats: 9,
  folders: {
    invoice: ["f-invoices", "f-invoices-2026"], receipt: ["f-receipts", "f-receipts-travel"],
    form: ["f-forms", "f-forms-hr"], report: ["f-reports", "f-reports-monthly"], other: ["f-contracts", "f-contracts", "f-archive"],
  },
  keys: [
    { label: "Accounting sync", scopes: FULL, created: 60, perDay: 3 },
    { label: "Mobile scanner", scopes: ["ocr:extract"], created: 41, perDay: 2 },
    { label: "Usage dashboard", scopes: READ, created: 34, perDay: 1 },
    { label: "Website upload form", scopes: ["ocr:extract", "jobs:read"], created: 27, perDay: 2 },
    { label: "Data export script", scopes: READ, created: 19, perDay: 1 },
    { label: "Test environment", scopes: FULL, created: 12 },
    { label: "Old accounting sync", scopes: FULL, created: 90, revoked: 58 },
    { label: "Contractor laptop", scopes: ["ocr:extract"], created: 48, revoked: 22, perDay: 1 },
  ],
};

type PlatformEvent = [daysAgo: number, action: string, doctype: string, resource: string, details: string, severity: AuditLogEntry["severity"], field?: string, from?: string, to?: string];
/** What the platform administrators did; only the admin portal shows these. */
const PLATFORM_EVENTS: PlatformEvent[] = [
  [1, "Update", "Subscription", "Temple Trail Tours", "Started a 14-day trial of Pro for Temple Trail Tours", "info", "Plan", "Free", "Pro (trial)"],
  [3, "Update", "Support ticket", "Chhouk Microfinance", "Replied about a declined payment", "info"],
  [6, "Disable", "User", "rotha.chan@coast-cargo.example", "Suspended rotha.chan@coast-cargo.example", "warning", "Status", "Active", "Suspended"],
  [6, "Disable", "User", "makara.eng@coast-cargo.example", "Suspended makara.eng@coast-cargo.example", "warning", "Status", "Active", "Suspended"],
  [11, "Update", "Subscription", "Kampot Spice Traders", "Canceled the Pro subscription at the customer's request", "warning", "Status", "Active", "Canceled"],
  [16, "Update", "Role", "Finance", "Reviewed the Finance role template", "info"],
  [24, "Refund", "Payment", "Sovann & Partners Law", "Refunded one month after a duplicate charge", "critical", "Status", "Paid", "Refunded"],
  [31, "Update", "User", "vannak.oeur@smartocr.local", "Suspended vannak.oeur@smartocr.local after the contract ended", "warning", "Status", "Active", "Suspended"],
  [45, "Update", "Platform role", "rina.sok@smartocr.local", "Platform role of rina.sok@smartocr.local: Regular user to Administrator", "warning", "Platform role", "Regular user", "Administrator"],
  [62, "Update", "Platform settings", "Support email", "Changed the support address shown to customers", "info", "Support email"],
];

const PLATFORM_AUDIT: AuditLogEntry[] = PLATFORM_EVENTS.map(([ago, action, doctype, resource, details, severity, field, from, to], i) => ({
  id: `audit-platform-${i + 1}`,
  at: new Date(Date.parse("2026-11-21T00:00:00.000Z") - ago * 86_400_000 + (190 + i * 47) * 60_000).toISOString(),
  userId: PLATFORM_ADMIN_USER.id,
  userName: PLATFORM_ADMIN_USER.name,
  action,
  doctype,
  details,
  resource,
  severity,
  scope: "platform",
  ...(field ? { changes: [{ field, from, to }] } : {}),
}));

function specsOfOtherWorkspaces(): ContentSpec[] {
  const team = [...SEED_USERS, ...SAMPLE_PEOPLE.filter((user) => !HOME_WORKSPACE.has(user.id))];
  return [
    {
      id: TEAM_WORKSPACES[1].id, name: "SmartOCR Team", people: team, documents: 28, days: 40, chats: 4,
      keys: [{ label: "Nightly import", scopes: FULL, created: 120, perDay: 4 }, { label: "Monitoring", scopes: READ, created: 80, perDay: 2 }],
    },
    {
      id: TEAM_WORKSPACES[2].id, name: "SmartOCR Operations", people: team, documents: 20, days: 35, chats: 3,
      keys: [{ label: "Back office", scopes: FULL, created: 95, perDay: 3 }],
    },
    ...ORGANIZATIONS.map((org): ContentSpec => ({
      id: org.id,
      name: org.name,
      people: SAMPLE_PEOPLE.filter((user) => HOME_WORKSPACE.get(user.id) === org.id),
      documents: org.documents,
      days: Math.min(40, org.age - 1),
      chats: 2,
      keys: org.planId === "plan-demo" ? [] : [{ label: "Document import", scopes: FULL, created: Math.min(70, org.age - 1), perDay: 3 }],
    })),
  ];
}

/** Moves every timestamp by the same number of whole days. Never into the future. */
function recent<T>(value: T, now: number): T {
  const shift = sampleShift(now);
  // A copy, so changes in the app never reach the constants above.
  return JSON.parse(JSON.stringify(value), (_key, item: unknown) =>
    typeof item === "string" && TIMESTAMP.test(item)
      ? new Date(Math.min(Date.parse(item) + shift, now)).toISOString()
      : item,
  ) as T;
}

/** Documents still in the queue were added minutes ago, not days ago. */
function justAdded(seed: SeedData, now: number): SeedData {
  const waiting = seed.documents.filter((d) => d.ocrStatus === "queued" || d.ocrStatus === "processing");
  waiting.forEach((doc, i) => {
    const delta = now - (i + 1) * 3 * 60_000 - Date.parse(doc.createdAt);
    const move = (at: string) => new Date(Math.min(Date.parse(at) + delta, now)).toISOString();
    for (const job of seed.jobs.filter((j) => j.documentId === doc.id)) {
      job.createdAt = move(job.createdAt);
      job.updatedAt = move(job.updatedAt);
      if (job.startedAt) job.startedAt = move(job.startedAt);
    }
    for (const event of seed.activity.filter((a) => a.documentId === doc.id)) event.at = move(event.at);
    for (const entry of seed.audit.filter((a) => a.resource === doc.name)) entry.at = move(entry.at);
    doc.createdAt = move(doc.createdAt);
    doc.updatedAt = doc.createdAt;
  });
  const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  seed.activity.sort(newest);
  seed.audit.sort(newest);
  return seed;
}

/** Accounts, roles and the content of the workspace the sample accounts start in. */
export function createSeedData(now = Date.now()): SeedData {
  const more = buildContent({ ...PERSONAL, people: SEED_USERS });
  const byTime = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  const seed: SeedData = recent(
    {
      users: [...SEED_USERS.map((user) => ({ createdAt: "2026-05-11T02:30:00.000Z", emailVerified: true, ...user })), ...SAMPLE_PEOPLE],
      folders: [...SEED_FOLDERS, ...MORE_FOLDERS],
      documents: [...SEED_DOCUMENTS, ...more.documents],
      jobs: [...SEED_JOBS, ...more.jobs],
      apiKeys: [...SEED_API_KEYS, ...more.apiKeys],
      usageEvents: [...SEED_USAGE_EVENTS, ...more.usageEvents],
      threads: [...SEED_THREADS, ...more.threads],
      messages: [...SEED_MESSAGES, ...more.messages],
      activity: [...SEED_ACTIVITY, ...more.activity].sort(byTime).slice(0, 40),
      roles: SEED_ROLES,
      audit: [...SEED_AUDIT, ...more.audit, ...PLATFORM_AUDIT].sort(byTime),
    },
    now,
  );
  return justAdded(seed, now);
}

/** The content of every other sample workspace, by workspace id. */
export function createOtherWorkspaces(now = Date.now()): [string, WorkspaceContent][] {
  return recent(specsOfOtherWorkspaces().map((spec): [string, WorkspaceContent] => [spec.id, buildContent(spec)]), now);
}
