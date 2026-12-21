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
  apiDocs: "/help?section=api-documentation",
  adminUsers: "/admin/users",
  adminRoles: "/admin/roles",
  adminArchive: "/admin/archive",
  adminAuditLogs: "/admin/audit-logs",
  quotations: "/quotations",
  directory: "/directory",
  systemLogs: "/system-logs",
} as const;

/** Demo upload limits enforced by the mock service (spec §5.5). */
export const UPLOAD_LIMITS = {
  maxFileBytes: 10 * 1024 * 1024, // 10 MB
  acceptedExtensions: ["pdf", "png", "jpg", "jpeg", "webp", "svg", "txt", "csv"],
  acceptedMime: [
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/svg+xml",
    "text/plain",
    "text/csv",
  ],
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
