/**
 * Administration API contracts — status: PROPOSED (not implemented, not
 * approved). These are the wire types the frontend expects from FastAPI for
 * the admin portal, support desk and subscriptions, so backend and frontend
 * can be built against one definition. Review with the team before the
 * FastAPI routers are written; docs/02-architecture/API_DESIGN.md has the
 * prose version.
 *
 * Conventions (from API_DESIGN.md, extended where it was silent):
 * - JSON bodies are snake_case. Timestamps are ISO-8601 UTC strings.
 * - Errors use the unified body `ApiErrorBody` with 400/401/403/404/409/422/429.
 * - Lists use page-number pagination: `?page=1&page_size=25` (max 100),
 *   returning `Page<T>`. Filters are query parameters; unknown filters → 422.
 * - Authorization is enforced by FastAPI dependencies on every route. The
 *   `auth`/`rules` fields of ADMIN_ENDPOINTS document the rule; the browser never decides.
 * - Every mutating admin route writes an audit entry (actor, action, target,
 *   ip, request_id) in the same transaction as the change.
 */

// ── Shared envelope types ─────────────────────────────────────────────────

/** Unified error body (API_DESIGN.md §Conventions). No stack traces/secrets. */
export type ApiErrorBody = {
  error: {
    /** Stable machine code, e.g. "forbidden", "last_super_admin". */
    code: string;
    /** Safe, human-readable message. */
    message: string;
    request_id: string;
    /** 422 only: field → messages. */
    fields?: Record<string, string[]>;
  };
};

export type PageQuery = {
  page?: number;
  /** 1–100, default 25. */
  page_size?: number;
  /** Free-text search over the resource's documented fields. */
  q?: string;
  /** Field name, prefix "-" for descending, e.g. "-created_at". */
  sort?: string;
};

export type Page<T> = {
  items: T[];
  page: number;
  page_size: number;
  total: number;
};

// ── Roles & permissions ───────────────────────────────────────────────────

/** Platform-wide role. `null` = regular user. Independent of workspace roles. */
export type PlatformRoleDto = "super_admin" | "admin";
/** Role inside one workspace. */
export type WorkspaceRoleDto = "owner" | "member" | "viewer";

export type PlatformPermission =
  | "platform.read"
  | "platform.users.write"
  | "platform.admins.write"
  | "platform.roles.assign"
  | "platform.billing.read"
  | "platform.billing.write"
  | "platform.settings.write"
  | "platform.support.write";

export type PermissionDto = { key: PlatformPermission | string; description: string };

export type RoleDto = {
  key: PlatformRoleDto | WorkspaceRoleDto;
  scope: "platform" | "workspace";
  name: string;
  permissions: string[];
};

// ── Users & workspaces (multi-workspace ready) ────────────────────────────

export type UserStatusDto = "active" | "invited" | "suspended";

export type AdminUserDto = {
  id: string;
  name: string;
  email: string;
  position: string | null;
  platform_role: PlatformRoleDto | null;
  status: UserStatusDto;
  created_at: string;
  last_login_at: string | null;
  /** A user may belong to several workspaces with a different role in each. */
  memberships: WorkspaceMembershipDto[];
};

export type WorkspaceMembershipDto = {
  workspace_id: string;
  workspace_name: string;
  role: WorkspaceRoleDto;
  disabled: boolean;
};

export type AdminUserListQuery = PageQuery & {
  status?: UserStatusDto;
  platform_role?: PlatformRoleDto | "none";
  workspace_id?: string;
};

export type UpdateAdminUserRequest = { name?: string; position?: string | null };
export type SetUserStatusRequest = { status: "active" | "suspended"; reason?: string };
export type SetPlatformRoleRequest = { platform_role: PlatformRoleDto | null };

export type WorkspaceStatusDto = "active" | "suspended";

export type AdminWorkspaceDto = {
  id: string;
  name: string;
  owner_ids: string[];
  member_count: number;
  status: WorkspaceStatusDto;
  plan_id: string | null;
  subscription_status: SubscriptionStatus | null;
  documents: number;
  storage_bytes: number;
  created_at: string;
};

export type AdminWorkspaceListQuery = PageQuery & {
  status?: WorkspaceStatusDto;
  plan_id?: string;
};

// ── Plans & subscriptions ─────────────────────────────────────────────────

export type BillingInterval = "monthly" | "annual";

/** Hard limits per billing period; `null` = unlimited. */
export type PlanLimits = {
  ocr_pages_per_period: number | null;
  api_requests_per_period: number | null;
  storage_bytes: number | null;
  members: number | null;
  max_file_bytes: number;
};

/** Boolean feature switches checked by the backend on each request. */
export type PlanEntitlements = {
  api_access: boolean;
  ai_assistant: boolean;
  custom_extraction_rules: boolean;
  priority_processing: boolean;
  audit_log_retention_days: number;
};

export type PlanPriceDto = {
  interval: BillingInterval;
  /** Minor units (e.g. cents). Prices are set by the team, never invented. */
  amount_minor: number;
  currency: string;
};

export type PlanDto = {
  id: string;
  name: string;
  description: string;
  status: "draft" | "active" | "archived";
  prices: PlanPriceDto[];
  limits: PlanLimits;
  entitlements: PlanEntitlements;
  created_at: string;
  updated_at: string;
};

export type UpsertPlanRequest = Omit<PlanDto, "id" | "created_at" | "updated_at">;

/**
 * Subscription lifecycle:
 *   trialing → active → (past_due → active | canceled) ; active → canceled → expired
 * `cancel_at_period_end` keeps access until `current_period_end`.
 */
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "expired";

export type SubscriptionDto = {
  id: string;
  workspace_id: string;
  plan_id: string;
  interval: BillingInterval;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  /** Set when a scheduled downgrade/upgrade takes effect at period end. */
  pending_plan_id: string | null;
  created_at: string;
};

export type SubscriptionListQuery = PageQuery & {
  status?: SubscriptionStatus;
  plan_id?: string;
  workspace_id?: string;
};

export type ChangePlanRequest = {
  plan_id: string;
  interval: BillingInterval;
  /** "now" = prorated upgrade; "period_end" = scheduled downgrade. */
  effective: "now" | "period_end";
};
export type CancelSubscriptionRequest = { at_period_end: boolean; reason?: string };

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded";

export type PaymentDto = {
  id: string;
  workspace_id: string;
  subscription_id: string | null;
  amount_minor: number;
  currency: string;
  status: PaymentStatus;
  /** Provider reference (no card data is ever stored or returned). */
  provider_ref: string | null;
  failure_reason: string | null;
  created_at: string;
};

export type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";

export type InvoiceDto = {
  id: string;
  number: string;
  workspace_id: string;
  amount_minor: number;
  currency: string;
  status: InvoiceStatus;
  period_start: string;
  period_end: string;
  issued_at: string;
  /** Short-lived signed URL; never a public object URL. */
  pdf_url: string | null;
};

export type BillingListQuery = PageQuery & {
  status?: string;
  workspace_id?: string;
  from?: string;
  to?: string;
};

// ── Usage, quotas, health, audit, settings, support ───────────────────────

export type UsageQuery = { from: string; to: string; workspace_id?: string };

export type UsageDto = {
  from: string;
  to: string;
  totals: { ocr_pages: number; api_requests: number; jobs: number; failed_jobs: number; storage_bytes: number };
  daily: { date: string; ocr_pages: number; api_requests: number; jobs: number; failed_jobs: number }[];
  top_workspaces: { workspace_id: string; name: string; ocr_pages: number; api_requests: number }[];
};

export type QuotaDto = {
  workspace_id: string;
  period_start: string;
  period_end: string;
  limits: PlanLimits;
  used: { ocr_pages: number; api_requests: number; storage_bytes: number; members: number };
  /** Admin override on top of the plan; null when the plan applies. */
  override: Partial<PlanLimits> | null;
};

export type SetQuotaOverrideRequest = { override: Partial<PlanLimits> | null; reason: string };

export type ServiceHealth = "operational" | "degraded" | "down" | "unknown";

export type SystemHealthDto = {
  checked_at: string;
  services: { key: "api" | "database" | "queue" | "storage" | "ocr_model"; status: ServiceHealth; detail: string | null }[];
  queue: { pending: number; processing: number; failed_last_24h: number };
};

export type AuditLogDto = {
  id: string;
  at: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  workspace_id: string | null;
  scope: "platform" | "workspace";
  ip: string | null;
  request_id: string;
  /** Never contains passwords, secrets or document contents. */
  metadata: Record<string, string | number | boolean | null>;
};

export type AuditLogQuery = PageQuery & {
  actor_id?: string;
  action?: string;
  workspace_id?: string;
  scope?: "platform" | "workspace";
  from?: string;
  to?: string;
};

export type PlatformSettingsDto = {
  platform_name: string;
  support_email: string | null;
  allow_signups: boolean;
  default_invite_role: Exclude<WorkspaceRoleDto, "owner">;
  maintenance_mode: boolean;
  maintenance_message: string | null;
  updated_at: string;
  updated_by: string | null;
};

export type UpdatePlatformSettingsRequest = Partial<Omit<PlatformSettingsDto, "updated_at" | "updated_by">>;

export type OverviewDto = {
  users: { total: number; active: number; suspended: number };
  workspaces: { total: number; active: number };
  subscriptions: { active: number; past_due: number } | null;
  jobs_last_7_days: { date: string; completed: number; failed: number }[];
  health: ServiceHealth;
};

export type TicketStatus = "open" | "pending" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "urgent";

export type SupportTicketDto = {
  id: string;
  subject: string;
  requester_email: string;
  workspace_id: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  assignee_id: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateTicketRequest = {
  subject: string;
  body: string;
  priority?: TicketPriority;
  /** Staff-created tickets only; customers' own tickets use their session. */
  requester_email?: string;
};

export type UpdateTicketRequest = { status?: TicketStatus; priority?: TicketPriority; assignee_id?: string | null };

export type TicketListQuery = PageQuery & { status?: TicketStatus; priority?: TicketPriority; assignee_id?: string };

// ── Auth (session cookie; FastAPI sets an HttpOnly, Secure, SameSite cookie) ─

export type SessionUserDto = {
  id: string;
  name: string;
  email: string;
  position: string | null;
  platform_role: PlatformRoleDto | null;
  /** The workspace the session is acting in, with the role there. */
  active_workspace: { id: string; name: string; role: WorkspaceRoleDto } | null;
};

export type SessionDto = { user: SessionUserDto; signed_in_at: string };
export type LoginRequest = { email: string; password: string };
export type SignupRequest = { name: string; email: string; password: string };

// ── Account (self-service, /api/v1/me) — PROPOSED ──────────────────────────
//
// Every /me route acts on the session's user only (no user id in the path).
// Preferences are one versioned JSON document per user (table
// user_preferences: user_id PK/FK, version, data JSONB, updated_at), validated
// by a Pydantic model mirroring lib/preferences-schema.ts. They are separate
// from workspace settings and platform settings.

export type ProfileDto = {
  id: string;
  name: string;
  display_name: string | null;
  email: string;
  email_verified: boolean;
  pending_email: string | null;
  phone: string | null;
  job_title: string | null;
  organization: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type UpdateProfileRequest = {
  name: string;
  display_name: string | null;
  phone: string | null;
  job_title: string | null;
  organization: string | null;
};

export type AccountSessionDto = {
  id: string;
  device: string;
  ip_location: string | null;
  created_at: string;
  last_active_at: string;
  current: boolean;
};

export type LoginEventDto = {
  id: string;
  at: string;
  device: string;
  ip_location: string | null;
  success: boolean;
  reason: string | null;
};

export type SecurityDto = {
  email_verified: boolean;
  pending_email: string | null;
  password_change_available: boolean;
  two_factor: { available: boolean; enabled: boolean };
  providers: { id: string; name: string; connected: boolean; available: boolean }[];
  sessions: AccountSessionDto[];
  login_history: LoginEventDto[];
};

/** Header carrying a fresh reauthentication grant for sensitive /me routes. */
export const REAUTH_HEADER = "X-Reauth-Token";

// ── Endpoint registry ─────────────────────────────────────────────────────

export type Auth = "public" | "session" | "platform_admin" | "super_admin" | "workspace_owner" | "workspace_member";

export type EndpointSpec = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  auth: Auth;
  /** Extra rules the backend must enforce beyond `auth`. */
  rules?: string;
  errors: number[];
  audited?: boolean;
};

const READ = [401, 403];
const WRITE = [400, 401, 403, 404, 409, 422];

/**
 * Every admin/support/subscription route the frontend will call.
 * Workspace-scoped routes put the workspace in the path so the backend can
 * check membership before touching data — tenant isolation lives in FastAPI
 * dependencies and repository filters, never in frontend filtering.
 */
export const ADMIN_ENDPOINTS = {
  // auth
  session: { method: "GET", path: "/api/v1/auth/session", auth: "public", errors: [401] },
  login: { method: "POST", path: "/api/v1/auth/login", auth: "public", errors: [400, 401, 403, 422, 429], audited: true },
  signup: { method: "POST", path: "/api/v1/auth/signup", auth: "public", errors: [400, 409, 422, 429], audited: true },
  logout: { method: "POST", path: "/api/v1/auth/logout", auth: "session", errors: [401] },
  reauthenticate: {
    method: "POST",
    path: "/api/v1/auth/reauthenticate",
    auth: "session",
    rules: "Verifies the password; returns a short-lived (5 min) single-user grant. Rate limited.",
    errors: [401, 422, 429],
    audited: true,
  },

  // self-service account (session user only)
  getPreferences: { method: "GET", path: "/api/v1/me/preferences", auth: "session", errors: [401] },
  updatePreferences: {
    method: "PATCH",
    path: "/api/v1/me/preferences",
    auth: "session",
    rules: "Partial merge; any invalid field rejects the whole patch (422). Locked notification channels stay on.",
    errors: [401, 422],
  },
  getProfile: { method: "GET", path: "/api/v1/me/profile", auth: "session", errors: [401] },
  updateProfile: { method: "PATCH", path: "/api/v1/me/profile", auth: "session", errors: [401, 422], audited: true },
  setAvatar: {
    method: "PUT",
    path: "/api/v1/me/avatar",
    auth: "session",
    rules: "PNG/JPEG/WebP only, content sniffed, re-encoded server-side, max 2 MB; stored in private object storage.",
    errors: [401, 413, 415, 422],
  },
  removeAvatar: { method: "DELETE", path: "/api/v1/me/avatar", auth: "session", errors: [401] },
  requestEmailChange: {
    method: "POST",
    path: "/api/v1/me/email",
    auth: "session",
    rules: "Needs X-Reauth-Token. Sends a code to the new address; the old address stays active and is notified.",
    errors: [401, 409, 422, 429],
    audited: true,
  },
  confirmEmailChange: { method: "POST", path: "/api/v1/me/email/confirm", auth: "session", errors: [401, 409, 422, 429], audited: true },
  cancelEmailChange: { method: "DELETE", path: "/api/v1/me/email", auth: "session", errors: [401] },
  getSecurity: { method: "GET", path: "/api/v1/me/security", auth: "session", errors: [401] },
  changePassword: {
    method: "POST",
    path: "/api/v1/me/password",
    auth: "session",
    rules: "Needs X-Reauth-Token. Revokes all other sessions on success.",
    errors: [401, 422, 429],
    audited: true,
  },
  revokeSession: { method: "DELETE", path: "/api/v1/me/sessions/{session_id}", auth: "session", errors: [401, 404, 422], audited: true },
  revokeOtherSessions: {
    method: "DELETE",
    path: "/api/v1/me/sessions",
    auth: "session",
    rules: "Needs X-Reauth-Token. Keeps the calling session.",
    errors: [401],
    audited: true,
  },
  exportData: {
    method: "GET",
    path: "/api/v1/me/export",
    auth: "session",
    rules: "Own data only; never passwords, key secrets or other users' data.",
    errors: [401, 429],
    audited: true,
  },
  clearOcrHistory: {
    method: "DELETE",
    path: "/api/v1/me/ocr-history",
    auth: "session",
    rules: "Needs X-Reauth-Token. Finished jobs on documents the user owns only.",
    errors: [401],
    audited: true,
  },
  deleteOwnDocuments: {
    method: "DELETE",
    path: "/api/v1/me/documents",
    auth: "session",
    rules: "Needs X-Reauth-Token. Documents owned by the user only; shared workspace documents owned by others are untouched.",
    errors: [401],
    audited: true,
  },
  deleteAccount: {
    method: "DELETE",
    path: "/api/v1/me",
    auth: "session",
    rules:
      "Needs X-Reauth-Token + typed email. Refused for the last workspace owner or last super_admin. Audit logs and invoices are retained.",
    errors: [401, 409, 422],
    audited: true,
  },

  // platform administration
  overview: { method: "GET", path: "/api/v1/admin/overview", auth: "platform_admin", errors: READ },
  listUsers: { method: "GET", path: "/api/v1/admin/users", auth: "platform_admin", errors: [...READ, 422] },
  getUser: { method: "GET", path: "/api/v1/admin/users/{user_id}", auth: "platform_admin", errors: [...READ, 404] },
  updateUser: {
    method: "PATCH",
    path: "/api/v1/admin/users/{user_id}",
    auth: "platform_admin",
    rules: "Editing another platform admin requires super_admin.",
    errors: WRITE,
    audited: true,
  },
  setUserStatus: {
    method: "PUT",
    path: "/api/v1/admin/users/{user_id}/status",
    auth: "platform_admin",
    rules: "Not self; admins only by super_admin; never the last active super_admin. Suspension revokes sessions and API keys.",
    errors: WRITE,
    audited: true,
  },
  setPlatformRole: {
    method: "PUT",
    path: "/api/v1/admin/users/{user_id}/platform-role",
    auth: "super_admin",
    rules: "Not self; not a suspended account; never demote the last active super_admin.",
    errors: WRITE,
    audited: true,
  },
  listWorkspaces: { method: "GET", path: "/api/v1/admin/workspaces", auth: "platform_admin", errors: [...READ, 422] },
  getWorkspace: { method: "GET", path: "/api/v1/admin/workspaces/{workspace_id}", auth: "platform_admin", errors: [...READ, 404] },
  setWorkspaceStatus: {
    method: "PUT",
    path: "/api/v1/admin/workspaces/{workspace_id}/status",
    auth: "platform_admin",
    errors: WRITE,
    audited: true,
  },
  listRoles: { method: "GET", path: "/api/v1/admin/roles", auth: "platform_admin", errors: READ },
  updateRole: {
    method: "PUT",
    path: "/api/v1/admin/roles/{role_key}",
    auth: "super_admin",
    rules: "Workspace role templates only; platform roles are fixed.",
    errors: WRITE,
    audited: true,
  },
  listPermissions: { method: "GET", path: "/api/v1/admin/permissions", auth: "platform_admin", errors: READ },
  listPlans: { method: "GET", path: "/api/v1/admin/plans", auth: "platform_admin", errors: READ },
  createPlan: { method: "POST", path: "/api/v1/admin/plans", auth: "super_admin", errors: WRITE, audited: true },
  updatePlan: {
    method: "PATCH",
    path: "/api/v1/admin/plans/{plan_id}",
    auth: "super_admin",
    rules: "Price changes create a new price version; existing subscriptions keep theirs until renewal.",
    errors: WRITE,
    audited: true,
  },
  listSubscriptions: { method: "GET", path: "/api/v1/admin/subscriptions", auth: "platform_admin", errors: [...READ, 422] },
  getSubscription: { method: "GET", path: "/api/v1/admin/subscriptions/{subscription_id}", auth: "platform_admin", errors: [...READ, 404] },
  listPayments: { method: "GET", path: "/api/v1/admin/payments", auth: "platform_admin", errors: [...READ, 422] },
  listInvoices: { method: "GET", path: "/api/v1/admin/invoices", auth: "platform_admin", errors: [...READ, 422] },
  usage: { method: "GET", path: "/api/v1/admin/usage", auth: "platform_admin", errors: [...READ, 422] },
  listQuotas: { method: "GET", path: "/api/v1/admin/quotas", auth: "platform_admin", errors: [...READ, 422] },
  setQuotaOverride: {
    method: "PUT",
    path: "/api/v1/admin/quotas/{workspace_id}",
    auth: "super_admin",
    errors: WRITE,
    audited: true,
  },
  systemHealth: { method: "GET", path: "/api/v1/admin/system/health", auth: "platform_admin", errors: READ },
  auditLogs: { method: "GET", path: "/api/v1/admin/audit-logs", auth: "platform_admin", errors: [...READ, 422] },
  getSettings: { method: "GET", path: "/api/v1/admin/settings", auth: "platform_admin", errors: READ },
  updateSettings: { method: "PATCH", path: "/api/v1/admin/settings", auth: "super_admin", errors: WRITE, audited: true },

  // support desk
  listTickets: {
    method: "GET",
    path: "/api/v1/support/tickets",
    auth: "session",
    rules: "Platform admins see all tickets; other users only their own.",
    errors: [...READ, 422],
  },
  createTicket: { method: "POST", path: "/api/v1/support/tickets", auth: "session", errors: WRITE },
  updateTicket: {
    method: "PATCH",
    path: "/api/v1/support/tickets/{ticket_id}",
    auth: "platform_admin",
    errors: WRITE,
    audited: true,
  },

  // workspace-scoped (customer side of billing; one owner's view of their own workspace)
  workspaceSubscription: {
    method: "GET",
    path: "/api/v1/workspaces/{workspace_id}/subscription",
    auth: "workspace_member",
    errors: [...READ, 404],
  },
  changePlan: {
    method: "POST",
    path: "/api/v1/workspaces/{workspace_id}/subscription/change",
    auth: "workspace_owner",
    rules: "Upgrade now (prorated) or downgrade at period end; downgrade refused while usage exceeds the new limits.",
    errors: [...WRITE, 402],
    audited: true,
  },
  cancelSubscription: {
    method: "POST",
    path: "/api/v1/workspaces/{workspace_id}/subscription/cancel",
    auth: "workspace_owner",
    errors: WRITE,
    audited: true,
  },
  resumeSubscription: {
    method: "POST",
    path: "/api/v1/workspaces/{workspace_id}/subscription/resume",
    auth: "workspace_owner",
    rules: "Only while cancel_at_period_end is set and the period has not ended.",
    errors: WRITE,
    audited: true,
  },
  workspaceQuota: {
    method: "GET",
    path: "/api/v1/workspaces/{workspace_id}/quota",
    auth: "workspace_member",
    errors: [...READ, 404],
  },
  workspaceInvoices: {
    method: "GET",
    path: "/api/v1/workspaces/{workspace_id}/invoices",
    auth: "workspace_owner",
    errors: [...READ, 422],
  },
} as const satisfies Record<string, EndpointSpec>;

export type AdminEndpoint = keyof typeof ADMIN_ENDPOINTS;

/** Fills `{param}` placeholders, URL-encoding each value. */
export function endpointPath(name: AdminEndpoint, params: Record<string, string> = {}): string {
  return ADMIN_ENDPOINTS[name].path.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = params[key];
    if (value === undefined) throw new Error(`Missing path parameter "${key}" for ${name}`);
    return encodeURIComponent(value);
  });
}
