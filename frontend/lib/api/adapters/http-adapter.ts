import {
  endpointPath,
  REAUTH_HEADER,
  type AdminUserDto,
  type AuditLogDto,
  type DocumentDto,
  type AddPaymentMethodResponse,
  type InvoiceDto,
  type PaymentMethodDto,
  type PaymentDto,
  type SubscribeRequest,
  type SubscriptionDto,
  type ItemDto,
  type Page,
  type ProfileDto,
  type SecurityDto,
  type SessionDto,
} from "@/lib/api/admin-contracts";
import type { AdminInvoice, Payment, PaymentMethod, Subscription } from "@/lib/billing";
import { bumpVersion } from "@/lib/api/data-version";
import { fromWire, toWire } from "@/lib/api/wire";
import type { Preferences } from "@/lib/preferences-schema";
import type { Api } from "@/lib/api/contracts";
import { ApiHttpError, http, type HttpClient } from "@/lib/api/http-client";
import {
  MockApiError,
  type AccountProfile,
  type ActivityEvent,
  type ApiKeyCreateResult,
  type ApiKeySummary,
  type AuditLogEntry,
  type ChatThread,
  type DashboardMetrics,
  type Document,
  type FileSystemItem,
  type Folder,
  type OcrJob,
  type OcrResult,
  type OcrStatus,
  type PlatformOverview,
  type PlatformSystemStatus,
  type PlatformUsage,
  type PlatformWorkspace,
  type ReportData,
  type RoleDefinition,
  type SecurityOverview,
  type Session,
  type UsageEvent,
  type UsageSummary,
  type User,
  type Workspace,
} from "@/lib/types";

/**
 * FastAPI transport, written against the PROPOSED contracts in
 * `admin-contracts.ts` and not yet verified against a running backend. There
 * is no fallback to mock data: a failed request is an error.
 */

// ── Wire → UI mapping ─────────────────────────────────────────────────────────────────────

export function toSession(dto: SessionDto): Session {
  return {
    user: {
      id: dto.user.id,
      name: dto.user.name,
      email: dto.user.email,
      position: dto.user.position ?? undefined,
      // No active workspace → least privilege in the workspace UI.
      role: dto.user.active_workspace?.role ?? "viewer",
      platformRole: dto.user.platform_role,
      disabled: false,
    },
    signInAt: dto.signed_in_at,
    demo: false,
    workspace: dto.user.active_workspace
      ? { id: dto.user.active_workspace.id, name: dto.user.active_workspace.name }
      : undefined,
  };
}

export function toUser(dto: AdminUserDto): User {
  return {
    id: dto.id,
    name: dto.name,
    email: dto.email,
    position: dto.position ?? undefined,
    // The admin list shows the first membership; multi-workspace detail
    // needs its own UI (memberships are in the DTO).
    role: dto.memberships[0]?.role ?? "viewer",
    platformRole: dto.platform_role,
    disabled: dto.status === "suspended",
    lastLoginAt: dto.last_login_at,
  };
}

export function toAuditEntry(dto: AuditLogDto): AuditLogEntry {
  return {
    id: dto.id,
    at: dto.at,
    userId: dto.actor_id ?? "system",
    userName: dto.actor_email ?? "System",
    action: dto.action,
    doctype: dto.target_type,
    resource: dto.target_id ?? undefined,
    details: Object.entries(dto.metadata)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(", "),
    severity: "info",
    scope: dto.scope,
  };
}

export function toProfile(dto: ProfileDto): AccountProfile {
  return {
    id: dto.id,
    name: dto.name,
    displayName: dto.display_name,
    email: dto.email,
    emailVerified: dto.email_verified,
    pendingEmail: dto.pending_email,
    phone: dto.phone,
    position: dto.job_title,
    organization: dto.organization,
    avatarUrl: dto.avatar_url,
    createdAt: dto.created_at,
  };
}

export function toSecurity(dto: SecurityDto): SecurityOverview {
  const unavailable = "Not enabled on this SmartOCR server.";
  return {
    emailVerified: dto.email_verified,
    pendingEmail: dto.pending_email,
    passwordChange: { available: dto.password_change_available, reason: dto.password_change_available ? null : unavailable },
    twoFactor: {
      available: dto.two_factor.available,
      enabled: dto.two_factor.enabled,
      reason: dto.two_factor.available ? null : unavailable,
    },
    providers: dto.providers,
    sessions: dto.sessions.map((s) => ({
      id: s.id,
      device: s.ip_location ? `${s.device} · ${s.ip_location}` : s.device,
      createdAt: s.created_at,
      lastActiveAt: s.last_active_at,
      current: s.current,
    })),
    loginHistory: dto.login_history.map((e) => ({
      id: e.id,
      at: e.at,
      device: e.ip_location ? `${e.device} · ${e.ip_location}` : e.device,
      success: e.success,
      reason: e.reason ?? undefined,
    })),
  };
}

/** Reads every page of a paginated list (bounded, so a bad `total` can't loop forever). */
async function fetchAll<T>(client: HttpClient, path: string, query: Record<string, string> = {}, maxPages = 20): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const result = await client<Page<T>>(path, { query: { ...query, page, page_size: 100 } });
    items.push(...result.items);
    if (items.length >= result.total || result.items.length === 0) break;
  }
  return items;
}

/** Files and folders: `preview_url` is what the UI shows. */
export function toItem(dto: ItemDto): FileSystemItem {
  if (dto.kind === "folder") return fromWire<Folder>(dto);
  const { preview_url, ...rest } = dto;
  return { ...fromWire<Document>(rest), previewFixtureUrl: preview_url ?? undefined };
}

export function toSubscription(dto: SubscriptionDto): Subscription {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    workspaceName: dto.workspace_name,
    ownerEmail: dto.owner_email,
    planId: dto.plan_id,
    planName: dto.plan_name,
    status: dto.status,
    amountCents: dto.amount_minor,
    pagesPerMonth: dto.pages_per_month,
    apiRequestsPerMonth: dto.api_requests_per_month,
    createdAt: dto.created_at,
    currentPeriodEnd: dto.amount_minor === 0 ? null : dto.current_period_end,
  };
}

export function toPayment(dto: PaymentDto): Payment {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    workspaceName: dto.workspace_name,
    invoiceNumber: dto.invoice_number,
    amountCents: dto.amount_minor,
    status: dto.status,
    method: dto.method,
    failureReason: dto.failure_reason,
    createdAt: dto.created_at,
  };
}

export function toInvoice(dto: InvoiceDto): AdminInvoice {
  return {
    id: dto.id,
    number: dto.number,
    workspaceId: dto.workspace_id,
    workspaceName: dto.workspace_name,
    name: `SmartOCR ${dto.plan_name} plan`,
    kind: "subscription",
    status: dto.amount_minor === 0 ? "no_charge" : dto.refunded ? "refunded" : dto.status === "paid" ? "paid" : "open",
    date: dto.issued_at,
    method: dto.method,
    amountCents: dto.amount_minor,
    currency: "USD",
    pdfUrl: dto.pdf_url,
  };
}

const isActive = (job: { status: OcrStatus }) => job.status === "queued" || job.status === "processing";
const isIssued = (dto: InvoiceDto) => dto.status !== "draft" && dto.status !== "void";
const ACTIVE_JOB_REFRESH_MS = 4000;

/**
 * `onChange` runs after every change, so open screens load again. It also runs
 * a few seconds after a screen showed a job that is still running.
 */
export function makeHttpApi(send: HttpClient = http, onChange: () => void = () => {}): Api {
  /** A call that changes workspace or platform data. */
  const change = async <T>(...args: Parameters<HttpClient>): Promise<T> => {
    const result = await send<T>(...args);
    onChange();
    return result;
  };
  const client = send;
  const list = <T>(path: string, query?: Record<string, string>) =>
    fetchAll<unknown>(client, path, query).then((items) => fromWire<T[]>(items));
  const latest = <T>(path: string, limit: number) =>
    client<Page<unknown>>(path, { query: { page: 1, page_size: Math.min(limit, 100) } }).then((page) => fromWire<T[]>(page.items));

  let refresh: ReturnType<typeof setTimeout> | undefined;
  const watch = <T>(value: T, running: boolean): T => {
    if (running && !refresh) {
      refresh = setTimeout(() => {
        refresh = undefined;
        onChange();
      }, ACTIVE_JOB_REFRESH_MS);
    }
    return value;
  };
  const watchJobs = (jobs: OcrJob[]) => watch(jobs, jobs.some(isActive));
  const watchItem = (item: FileSystemItem) => watch(item, item.kind === "file" && isActive({ status: item.ocrStatus }));

  return {
    mode: "http",
    documents: {
      async list(query) {
        const page = await client<Page<ItemDto>>(endpointPath("listDocuments"), { query: { ...toWire(query) } });
        return {
          items: page.items.map(toItem).map(watchItem),
          page: page.page,
          pageSize: page.page_size,
          total: page.total,
          totalPages: Math.max(1, Math.ceil(page.total / page.page_size)),
        };
      },
      get: async (id) => watchItem(toItem(await client<ItemDto>(endpointPath("getDocument", { id })))),
      getPath: async (id) => (id ? fromWire<Folder[]>(await client(endpointPath("folderPath", { id }))) : []),
      listAllFolders: () => list<Folder>(endpointPath("listFolders")),
      createFolder: async (parentId, name) =>
        fromWire<Folder>(await change(endpointPath("createFolder"), { method: "POST", body: { parent_id: parentId, name } })),
      async upload(input) {
        if (!input.file) throw new MockApiError("validation", "Choose a file to upload.", 422);
        const body = new FormData();
        body.set("file", input.file, input.name);
        if (input.parentId) body.set("parent_id", input.parentId);
        const doc = toItem(await change<ItemDto>(endpointPath("uploadDocument"), { method: "POST", body })) as Document;
        // Show the local copy until the server has a preview.
        return doc.previewFixtureUrl ? doc : { ...doc, localObjectUrl: input.objectUrl };
      },
      async rename(id, name) {
        await change(endpointPath("renameDocument", { id }), { method: "PATCH", body: { name } });
      },
      async move(ids, targetFolderId) {
        await change(endpointPath("moveDocuments"), { method: "POST", body: { ids, target_folder_id: targetFolderId } });
      },
      copy: async (id, targetFolderId) =>
        toItem(await change<ItemDto>(endpointPath("copyDocument", { id }), { method: "POST", body: { target_folder_id: targetFolderId } })),
      async trash(ids) {
        await change(endpointPath("trashDocuments"), { method: "POST", body: { ids } });
      },
      async restore(ids) {
        await change(endpointPath("restoreDocuments"), { method: "POST", body: { ids } });
      },
      async removePermanently(ids) {
        await change(endpointPath("deleteDocuments"), { method: "POST", body: { ids } });
      },
      async emptyTrash() {
        await change(endpointPath("emptyTrash"), { method: "POST" });
      },
      updateExtraction: async (id, fields, options) =>
        toItem(
          await change<ItemDto>(endpointPath("updateExtraction", { id }), {
            method: "PUT",
            body: { fields, mark_reviewed: options?.markReviewed ?? false },
          }),
        ) as Document,
      async searchAll(term, limit = 20) {
        if (!term.trim()) return [];
        const page = await client<Page<DocumentDto>>(endpointPath("searchDocuments"), {
          query: { q: term.trim(), page: 1, page_size: limit },
        });
        return page.items.map((item) => toItem(item) as Document);
      },
    },
    ocr: {
      start: async (id, options) =>
        fromWire<OcrJob>(await change(endpointPath("startOcr", { id }), { method: "POST", body: toWire(options ?? {}) })),
      getJob: async (id) => fromWire<OcrJob>(await client(endpointPath("getJob", { id }))),
      listJobs: async () => watchJobs(await list<OcrJob>(endpointPath("listJobs"))),
      listJobsForDocument: async (id) => watchJobs(await list<OcrJob>(endpointPath("listDocumentJobs", { id }))),
      retry: async (id) => fromWire<OcrJob>(await change(endpointPath("retryJob", { id }), { method: "POST" })),
      getResult: async (id) => fromWire<OcrResult>(await client(endpointPath("getJobResult", { id }))),
    },
    assistant: {
      listThreads: () => list<ChatThread>(endpointPath("listThreads")),
      getThread: async (id) => fromWire(await client(endpointPath("getThread", { id }))),
      send: async ({ signal, ...input }) =>
        fromWire(await change(endpointPath("sendMessage"), { method: "POST", body: toWire(input), signal })),
      async runAction(id) {
        await change(endpointPath("runAssistantAction", { id }), { method: "POST" });
      },
      async cancelAction(id) {
        await change(endpointPath("cancelAssistantAction", { id }), { method: "POST" });
      },
      async rateMessage(id, rating) {
        await change(endpointPath("rateAssistantMessage", { id }), { method: "PUT", body: { rating } });
      },
    },
    keys: {
      list: () => list<ApiKeySummary>(endpointPath("listKeys")),
      create: async (label) =>
        fromWire<ApiKeyCreateResult>(await change(endpointPath("createKey"), { method: "POST", body: { label } })),
      async revoke(id) {
        await change(endpointPath("revokeKey", { id }), { method: "DELETE" });
      },
      rotate: async (id) => fromWire<ApiKeyCreateResult>(await change(endpointPath("rotateKey", { id }), { method: "POST" })),
    },
    auth: {
      async getSession() {
        try {
          return toSession(await client<SessionDto>(endpointPath("session")));
        } catch (error) {
          // 401 = signed out. Anything else (API down, misconfigured) is an error.
          if (error instanceof ApiHttpError && error.status === 401) return null;
          throw error;
        }
      },
      listUsers: () => list<User>(endpointPath("listMembers")),
      async login(input) {
        return toSession(await client<SessionDto>(endpointPath("login"), { method: "POST", body: input }));
      },
      async signup(input) {
        return toSession(await client<SessionDto>(endpointPath("signup"), { method: "POST", body: input }));
      },
      async logout() {
        await client<void>(endpointPath("logout"), { method: "POST" });
      },
      async requestPasswordReset(email) {
        await client<void>(endpointPath("requestPasswordReset"), { method: "POST", body: { email } });
        return {};
      },
      async resetPassword({ email, code, newPassword }) {
        await client<void>(endpointPath("resetPassword"), { method: "POST", body: { email, code, new_password: newPassword } });
      },
    },
    workspaces: {
      list: () => list<Workspace>(endpointPath("listMyWorkspaces")),
      create: async (name) =>
        fromWire<Workspace>(await change(endpointPath("createWorkspace"), { method: "POST", body: { name } })),
      async switchTo(id) {
        await change(endpointPath("switchWorkspace"), { method: "PUT", body: { workspace_id: id } });
      },
    },
    reports: {
      getReport: async (range) => fromWire<ReportData>(await client(endpointPath("getReport"), { query: range })),
      getDashboard: async () => fromWire<DashboardMetrics>(await client(endpointPath("getDashboard"))),
      getUsage: async (range) => fromWire<UsageSummary>(await client(endpointPath("getUsage"), { query: range })),
      listActivity: (limit = 12) => latest<ActivityEvent>(endpointPath("listActivity"), limit),
      listUsageEvents: (limit = 12) => latest<UsageEvent>(endpointPath("listUsageEvents"), limit),
    },
    billing: {
      listInvoices: async () => (await fetchAll<InvoiceDto>(client, endpointPath("myInvoices"))).filter(isIssued).map(toInvoice),
      getSubscription: async () => toSubscription(await client<SubscriptionDto>(endpointPath("mySubscription"))),
      subscribe: async ({ planId, interval, paymentMethod }) => {
        const body: SubscribeRequest = {
          plan_id: planId,
          interval,
          payment_method_id: "id" in paymentMethod ? paymentMethod.id : null,
          payment_method_type: "type" in paymentMethod ? paymentMethod.type : null,
        };
        const answer = await change<AddPaymentMethodResponse>(endpointPath("subscribe"), { method: "POST", body });
        return { redirectUrl: answer.redirect_url };
      },
      listPaymentMethods: async () =>
        fromWire<PaymentMethod[]>(await fetchAll<PaymentMethodDto>(client, endpointPath("listPaymentMethods"))),
      addPaymentMethod: async (type) => {
        const answer = await change<AddPaymentMethodResponse>(endpointPath("addPaymentMethod"), { method: "POST", body: { type } });
        return { redirectUrl: answer.redirect_url };
      },
      setDefaultPaymentMethod: async (id) => {
        await change(endpointPath("setDefaultPaymentMethod", { method_id: id }), { method: "PATCH", body: { is_default: true } });
      },
      removePaymentMethod: async (id) => {
        await change(endpointPath("removePaymentMethod", { method_id: id }), { method: "DELETE" });
      },
    },
    preferences: {
      get: () => client<Preferences>(endpointPath("getPreferences")),
      update: (patch) => client<Preferences>(endpointPath("updatePreferences"), { method: "PATCH", body: patch }),
    },
    account: (() => {
      const reauth = (token: string) => ({ [REAUTH_HEADER]: token });
      const profile = async (path: string, init: Parameters<HttpClient>[1] = {}) =>
        toProfile(await client<ProfileDto>(path, init));
      return {
        getProfile: () => profile(endpointPath("getProfile")),
        updateProfile: (input) =>
          profile(endpointPath("updateProfile"), {
            method: "PATCH",
            body: {
              name: input.name,
              display_name: input.displayName,
              phone: input.phone,
              job_title: input.position,
              organization: input.organization,
            },
          }),
        setAvatar: (dataUrl) => profile(endpointPath("setAvatar"), { method: "PUT", body: { image: dataUrl } }),
        removeAvatar: () => profile(endpointPath("removeAvatar"), { method: "DELETE" }),
        async reauthenticate(password) {
          const dto = await client<{ token: string; expires_at: string }>(endpointPath("reauthenticate"), {
            method: "POST",
            body: { password },
          });
          return { token: dto.token, expiresAt: dto.expires_at };
        },
        async requestEmailChange(email, token) {
          const dto = await client<{ pending_email: string }>(endpointPath("requestEmailChange"), {
            method: "POST",
            body: { email },
            headers: reauth(token),
          });
          return { pendingEmail: dto.pending_email };
        },
        confirmEmailChange: (code) => profile(endpointPath("confirmEmailChange"), { method: "POST", body: { code } }),
        cancelEmailChange: () => profile(endpointPath("cancelEmailChange"), { method: "DELETE" }),
        getSecurity: async () => toSecurity(await client<SecurityDto>(endpointPath("getSecurity"))),
        async changePassword(input, token) {
          await client<void>(endpointPath("changePassword"), {
            method: "POST",
            body: { current_password: input.currentPassword, new_password: input.newPassword },
            headers: reauth(token),
          });
        },
        async revokeSession(sessionId) {
          await client<void>(endpointPath("revokeSession", { session_id: sessionId }), { method: "DELETE" });
        },
        revokeOtherSessions: (token) =>
          client<{ revoked: number }>(endpointPath("revokeOtherSessions"), { method: "DELETE", headers: reauth(token) }),
        exportData: () => client<Record<string, unknown>>(endpointPath("exportData")),
        clearOcrHistory: (token) =>
          change<{ removed: number }>(endpointPath("clearOcrHistory"), { method: "DELETE", headers: reauth(token) }),
        deleteOwnDocuments: (token) =>
          change<{ removed: number }>(endpointPath("deleteOwnDocuments"), { method: "DELETE", headers: reauth(token) }),
        async deleteAccount(input, token) {
          await client<void>(endpointPath("deleteAccount"), {
            method: "DELETE",
            body: { confirm_email: input.confirmEmail },
            headers: reauth(token),
          });
        },
      } satisfies Api["account"];
    })(),
    admin: {
      listUsers: () => list<User>(endpointPath("listMembers")),
      inviteUser: async (input) => fromWire<User>(await change(endpointPath("inviteMember"), { method: "POST", body: toWire(input) })),
      async updateRole(id, role) {
        await change(endpointPath("updateMember", { id }), { method: "PATCH", body: { role } });
      },
      async setDisabled(id, disabled) {
        await change(endpointPath("updateMember", { id }), { method: "PATCH", body: { disabled } });
      },
      async removeUser(id) {
        await change(endpointPath("removeMember", { id }), { method: "DELETE" });
      },
      listRoles: () => list<RoleDefinition>(endpointPath("listWorkspaceRoles")),
      updateRolePermissions: async (id, permissions) =>
        fromWire<RoleDefinition>(await change(endpointPath("updateWorkspaceRole", { id }), { method: "PUT", body: { permissions } })),
      async listAuditLogs() {
        return (await fetchAll<AuditLogDto>(client, endpointPath("workspaceAuditLogs"))).map(toAuditEntry);
      },
    },
    platform: {
      getOverview: async () => fromWire<PlatformOverview>(await client(endpointPath("overview"))),
      async listUsers() {
        return (await fetchAll<AdminUserDto>(client, endpointPath("listUsers"))).map(toUser);
      },
      async updateUser(userId, input) {
        const dto = await change<AdminUserDto>(endpointPath("updateUser", { user_id: userId }), {
          method: "PATCH",
          body: { name: input.name, position: input.position ?? null },
        });
        return toUser(dto);
      },
      async setUserSuspended(userId, suspended) {
        await change<void>(endpointPath("setUserStatus", { user_id: userId }), {
          method: "PUT",
          body: { status: suspended ? "suspended" : "active" },
        });
      },
      async setPlatformRole(userId, role) {
        await change<void>(endpointPath("setPlatformRole", { user_id: userId }), {
          method: "PUT",
          body: { platform_role: role },
        });
      },
      listWorkspaces: () => list<PlatformWorkspace>(endpointPath("listWorkspaces")),
      listSubscriptions: async () => (await fetchAll<SubscriptionDto>(client, endpointPath("listSubscriptions"))).map(toSubscription),
      listPayments: async () => (await fetchAll<PaymentDto>(client, endpointPath("listPayments"))).map(toPayment),
      listInvoices: async () => (await fetchAll<InvoiceDto>(client, endpointPath("listInvoices"))).filter(isIssued).map(toInvoice),
      getUsage: async (days) => fromWire<PlatformUsage>(await client(endpointPath("usage"), { query: { days } })),
      getSystemStatus: async () => fromWire<PlatformSystemStatus>(await client(endpointPath("systemHealth"))),
      async listAuditLogs() {
        return (await fetchAll<AuditLogDto>(client, endpointPath("auditLogs"), { scope: "platform" })).map(toAuditEntry);
      },
    },
  };
}

/** The transport the app uses; `makeHttpApi` takes its parts for tests. */
export const httpApi = () => makeHttpApi(http, bumpVersion);
