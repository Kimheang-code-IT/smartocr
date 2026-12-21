/**
 * Central application constants. UI copy lives in components; route names,
 * limits and the demo-mode configuration live here so screens stay honest
 * about what is mocked and what limits apply.
 */

export const APP_NAME = "SmartOCR";
export const APP_TAGLINE = "AI-powered intelligent document processing";

export const ROUTES = {
  root: "/",
  login: "/login",
  signup: "/signup",
  forgotPassword: "/forgot-password",
  dashboard: "/dashboard",
  ocr: "/ocr",
  documents: "/documents",
  documentDetail: (id: string) => `/documents/${id}`,
  extraction: "/extraction",
  help: "/help",
  apiPlatform: "/api-platform",
  apiKeys: "/api-platform/keys",
  apiUsage: "/api-platform/usage",
  apiModels: "/api-platform/models",
  apiDocs: "/help?section=api-documentation",
  rules: "/rules",
  members: "/members",
  billing: "/billing",
  billingInvoices: "/billing/invoices",
  /** Workspace audit log (Logs › Audit) for workspace members. */
  auditLog: "/audit",
  // Platform administration portal — platform administrators only.
  admin: "/admin",
  adminUsers: "/admin/users",
  adminWorkspaces: "/admin/workspaces",
  adminRoles: "/admin/roles",
  adminPlans: "/admin/plans",
  adminSubscriptions: "/admin/subscriptions",
  adminPayments: "/admin/payments",
  adminUsage: "/admin/usage",
  adminSystem: "/admin/system",
  adminAuditLogs: "/admin/audit-logs",
  adminSupport: "/admin/support",
  adminSettings: "/admin/settings",
  quotations: "/quotations",
  directory: "/directory",
  systemLogs: "/system-logs",
} as const;

/**
 * Demo upload limits. Values are the approved initial design settings
 * (PDF/PNG/JPEG, 20 MB, 50 PDF pages, 10 files per batch) — they describe the
 * intended UX contract for the mock frontend, NOT verified backend
 * enforcement. Real enforcement arrives with the FastAPI upload endpoint.
 */
export const UPLOAD_LIMITS = {
  maxFileBytes: 20 * 1024 * 1024, // 20 MB
  maxPdfPages: 50, // per PDF, mock-enforced only (metadata; no page counting client-side yet)
  maxFilesPerBatch: 10, // per OCR/upload batch
  acceptedExtensions: ["pdf", "png", "jpg", "jpeg"],
  acceptedMime: ["application/pdf", "image/png", "image/jpeg"],
} as const;

/**
 * Mock transport configuration. `latencyMs` keeps loading states visible so
 * empty/error/loading patterns can be observed. `simulateFailures` is a
 * controlled debug switch — never random.
 */
export const MOCK_CONFIG = {
  mode: "mock" as const,
  latencyMs: 250,
  mutationLatencyMs: 180,
  ocrQueuedMs: 1400,
  ocrProcessingMs: 3200,
  simulateFailures: false,
  /** Version marker for persisted demo preferences (schema versioning). */
  preferencesStorageKey: "smartocr.demo.preferences.v1",
  sessionStorageKey: "smartocr.demo.session.v1",
} as const;

/** Future production API surface — documented, NOT called anywhere. */
export const FUTURE_API_ROUTES = [
  { method: "POST", path: "/api/v1/ocr/extract", auth: "developer API key" },
  { method: "GET", path: "/api/v1/ocr/jobs/{id}", auth: "developer API key" },
  { method: "GET", path: "/api/v1/ocr/jobs/{id}/result", auth: "developer API key" },
  { method: "GET", path: "/api/v1/usage", auth: "developer account/key scope" },
  { method: "POST", path: "/api/v1/keys", auth: "authenticated developer dashboard" },
  { method: "GET", path: "/api/v1/keys", auth: "authenticated developer dashboard" },
  { method: "DELETE", path: "/api/v1/keys/{id}", auth: "authenticated developer dashboard" },
  { method: "GET", path: "/openapi.json", auth: "public (visibility decided later)" },
] as const;
