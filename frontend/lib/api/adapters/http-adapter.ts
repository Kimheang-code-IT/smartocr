import {
  endpointPath,
  REAUTH_HEADER,
  type AdminUserDto,
  type AuditLogDto,
  type Page,
  type ProfileDto,
  type SecurityDto,
  type SessionDto,
} from "@/lib/api/admin-contracts";
import type { Preferences } from "@/lib/preferences-schema";
import type { Api } from "@/lib/api/contracts";
import { ApiHttpError, http, type HttpClient } from "@/lib/api/http-client";
import {
  MockApiError,
  type AccountProfile,
  type AuditLogEntry,
  type SecurityOverview,
  type Session,
  type User,
} from "@/lib/types";

/**
 * FastAPI transport.
 *
 * Implemented against the PROPOSED contracts in `admin-contracts.ts`:
 * auth (session cookie) and the user/audit parts of platform admin. Not
 * yet verified against a running backend — no backend exists yet.
 *
 * Everything else fails loudly with `not_implemented` (501) so nothing can
 * silently pretend to be a live service, and there is no fallback to mock
 * data on failure.
 */

function notImplemented(operation: string): never {
  throw new MockApiError(
    "not_implemented",
    `"${operation}" requires the FastAPI backend, which is not connected in this frontend-only milestone.`,
    501,
  );
}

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

export function makeHttpApi(client: HttpClient = http): Api {
  // async: callers always get a rejected promise, never a synchronous throw.
  const fail = (name: string) => async () => notImplemented(name);
  return {
    mode: "http",
    documents: {
      list: fail("documents.list"),
      get: fail("documents.get"),
      getPath: fail("documents.getPath"),
      listAllFolders: fail("documents.listAllFolders"),
      createFolder: fail("documents.createFolder"),
      upload: fail("documents.upload"),
      rename: fail("documents.rename"),
      move: fail("documents.move"),
      copy: fail("documents.copy"),
      trash: fail("documents.trash"),
      restore: fail("documents.restore"),
      removePermanently: fail("documents.removePermanently"),
      updateExtraction: fail("documents.updateExtraction"),
      searchAll: fail("documents.searchAll"),
    },
    ocr: {
      start: fail("ocr.start"),
      getJob: fail("ocr.getJob"),
      listJobs: fail("ocr.listJobs"),
      listJobsForDocument: fail("ocr.listJobsForDocument"),
      retry: fail("ocr.retry"),
    },
    assistant: {
      listThreads: fail("assistant.listThreads"),
      getThread: fail("assistant.getThread"),
      send: fail("assistant.send"),
      runAction: fail("assistant.runAction"),
      cancelAction: fail("assistant.cancelAction"),
    },
    keys: {
      list: fail("keys.list"),
      create: fail("keys.create"),
      revoke: fail("keys.revoke"),
      rotate: fail("keys.rotate"),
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
      listUsers: fail("auth.listUsers"),
      async login(input) {
        return toSession(await client<SessionDto>(endpointPath("login"), { method: "POST", body: input }));
      },
      async signup(input) {
        return toSession(await client<SessionDto>(endpointPath("signup"), { method: "POST", body: input }));
      },
      async logout() {
        await client<void>(endpointPath("logout"), { method: "POST" });
      },
    },
    workspaces: {
      list: fail("workspaces.list"),
      create: fail("workspaces.create"),
      switchTo: fail("workspaces.switchTo"),
    },
    reports: {
      getReport: fail("reports.getReport"),
      getDashboard: fail("reports.getDashboard"),
      getUsage: fail("reports.getUsage"),
      listActivity: fail("reports.listActivity"),
      listUsageEvents: fail("reports.listUsageEvents"),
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
          client<{ removed: number }>(endpointPath("clearOcrHistory"), { method: "DELETE", headers: reauth(token) }),
        deleteOwnDocuments: (token) =>
          client<{ removed: number }>(endpointPath("deleteOwnDocuments"), { method: "DELETE", headers: reauth(token) }),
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
      listUsers: fail("admin.listUsers"),
      inviteUser: fail("admin.inviteUser"),
      updateRole: fail("admin.updateRole"),
      setDisabled: fail("admin.setDisabled"),
      removeUser: fail("admin.removeUser"),
      listRoles: fail("admin.listRoles"),
      updateRolePermissions: fail("admin.updateRolePermissions"),
      listAuditLogs: fail("admin.listAuditLogs"),
    },
    // /api/v1/admin/* — overview, workspaces, usage and system still need
    // their UI types aligned with the DTOs before they can be mapped.
    platform: {
      getOverview: fail("platform.getOverview"),
      async listUsers() {
        return (await fetchAll<AdminUserDto>(client, endpointPath("listUsers"))).map(toUser);
      },
      async updateUser(userId, input) {
        const dto = await client<AdminUserDto>(endpointPath("updateUser", { user_id: userId }), {
          method: "PATCH",
          body: { name: input.name, position: input.position ?? null },
        });
        return toUser(dto);
      },
      async setUserSuspended(userId, suspended) {
        await client<void>(endpointPath("setUserStatus", { user_id: userId }), {
          method: "PUT",
          body: { status: suspended ? "suspended" : "active" },
        });
      },
      async setPlatformRole(userId, role) {
        await client<void>(endpointPath("setPlatformRole", { user_id: userId }), {
          method: "PUT",
          body: { platform_role: role },
        });
      },
      listWorkspaces: fail("platform.listWorkspaces"),
      getUsage: fail("platform.getUsage"),
      getSystemStatus: fail("platform.getSystemStatus"),
      async listAuditLogs() {
        return (await fetchAll<AuditLogDto>(client, endpointPath("auditLogs"), { scope: "platform" })).map(toAuditEntry);
      },
    },
  };
}

export const httpApi = makeHttpApi();
