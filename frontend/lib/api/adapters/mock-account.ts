import type { AccountService, PreferencesService } from "@/lib/api/contracts";
import { MOCK_CONFIG } from "@/lib/config/env";
import * as db from "@/lib/mock/db";
import {
  allAccounts,
  readAccount,
  updateAccount,
  type AccountRecord,
} from "@/lib/mock/account-store";
import { availableOcrModels, readEnabledModels } from "@/lib/ocr-options";
import { mergePreferences, normalizePreferences, type Preferences } from "@/lib/preferences-schema";
import { MockApiError, type AccountProfile, type Id, type User } from "@/lib/types";
import { cleanProfile, isAvatarDataUrl, isEmail, profileErrors } from "@/lib/validation";

/**
 * Mock "server" for personal preferences and self-service account actions.
 * Every call acts on the signed-in user only (from the session, never a
 * parameter). Demo limitations are explicit: password change and 2FA need
 * a real auth service, so they answer 501 instead of pretending.
 */

export type MockAccountDeps = {
  requireSession: () => User;
  currentSessionId: () => string | null;
  endSession: () => void;
  delay: (ms?: number) => Promise<void>;
};

const REAUTH_TTL_MS = 5 * 60 * 1000;
const EMAIL_CODE_TTL_MS = 15 * 60 * 1000;
const FINISHED = new Set(["completed", "needs_review", "failed"]);

/** In-memory only: a reauth grant never survives a reload. */
const reauthGrants = new Map<string, { userId: Id; expiresAt: number }>();

function randomToken(bytes = 16): string {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, "0")).join("");
}

function sixDigitCode(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return String(array[0] % 1_000_000).padStart(6, "0");
}

function requireReauth(user: User, token: string): void {
  const grant = reauthGrants.get(token);
  if (!grant || grant.userId !== user.id || grant.expiresAt < Date.now()) {
    reauthGrants.delete(token);
    throw new MockApiError("reauth_required", "Confirm your password to continue.", 401);
  }
}

/** Reads (and on first use migrates) the user's stored preferences. */
export function loadPreferences(userId: Id): Preferences {
  const record = readAccount(userId);
  if (record.preferences !== undefined) return normalizePreferences(record.preferences);
  // One-time migration from the old browser-wide v1 key (pre per-user storage).
  if (typeof window !== "undefined") {
    const legacy = window.localStorage.getItem(MOCK_CONFIG.preferencesStorageKey);
    if (legacy) {
      try {
        const migrated = normalizePreferences(JSON.parse(legacy));
        updateAccount(userId, (r) => {
          r.preferences = migrated;
        });
        window.localStorage.removeItem(MOCK_CONFIG.preferencesStorageKey);
        return migrated;
      } catch {
        // Corrupt legacy value: ignore it and use defaults.
      }
    }
  }
  return normalizePreferences(undefined);
}

/**
 * Applies the user's retention preferences to data THEY own: finished OCR
 * jobs and documents in the trash. Audit logs, invoices and security
 * records are never purged here (legal/billing/security retention).
 */
export function applyRetention(userId: Id, prefs: Preferences = loadPreferences(userId), now = Date.now()): void {
  const own = new Set(db.listDocuments().filter((d) => d.ownerId === userId).map((d) => d.id));
  const { ocrHistoryDays, trashDays } = prefs.privacy;
  if (ocrHistoryDays > 0) {
    const cutoff = new Date(now - ocrHistoryDays * 86_400_000).toISOString();
    for (const job of [...db.listJobs()]) {
      if (own.has(job.documentId) && FINISHED.has(job.status) && (job.finishedAt ?? job.createdAt) < cutoff) {
        db.removeJob(job.id);
      }
    }
  }
  const trashCutoff = new Date(now - trashDays * 86_400_000).toISOString();
  for (const doc of [...db.listDocuments()]) {
    if (doc.ownerId === userId && doc.trashedAt && doc.trashedAt < trashCutoff) db.removeDocument(doc.id);
  }
}

/** Re-applies saved profile edits and deletions to the in-memory user list. */
export function applyAccountOverlays(): void {
  for (const [userId, record] of Object.entries(allAccounts())) {
    if (!db.getUserById(userId)) continue;
    if (record.deleted) {
      db.removeUser(userId);
    } else if (record.profile && Object.keys(record.profile).length) {
      db.updateUser(userId, (user) => Object.assign(user, record.profile));
    }
  }
}

function toProfile(user: User, record: AccountRecord): AccountProfile {
  const pending = record.emailChange && new Date(record.emailChange.expiresAt).getTime() > Date.now() ? record.emailChange.email : null;
  return {
    id: user.id,
    name: user.name,
    displayName: user.displayName ?? null,
    email: user.email,
    emailVerified: user.emailVerified ?? false,
    pendingEmail: pending,
    phone: user.phone ?? null,
    position: user.position ?? null,
    organization: user.organization ?? null,
    avatarUrl: user.avatarUrl ?? null,
    createdAt: user.createdAt ?? null,
  };
}

/** Saves profile fields to both the account store (persistent) and the user list. */
function saveProfile(user: User, fields: Partial<User>): AccountProfile {
  const record = updateAccount(user.id, (r) => {
    r.profile = { ...r.profile, ...fields };
  });
  const updated = db.updateUser(user.id, (u) => Object.assign(u, fields)) ?? user;
  return toProfile(updated, record);
}

export function createMockPreferencesService(deps: MockAccountDeps): PreferencesService {
  return {
    async get() {
      await deps.delay(60);
      const user = deps.requireSession();
      return loadPreferences(user.id);
    },
    async update(patch) {
      await deps.delay(120);
      const user = deps.requireSession();
      const current = loadPreferences(user.id);
      const { value, rejected } = mergePreferences(current, patch);

      // Server-side checks that need data, not just the schema.
      const folderId = patch.documents?.defaultFolderId;
      if (folderId) {
        const folder = db.getFolder(folderId);
        if (!folder || folder.trashedAt) rejected.push("documents.defaultFolderId");
      }
      const modelId = patch.documents?.modelId;
      if (modelId && !availableOcrModels(readEnabledModels()).some((m) => m.id === modelId)) {
        rejected.push("documents.modelId");
      }
      if (rejected.length) {
        throw new MockApiError("validation", `These settings have invalid values and were not saved: ${rejected.join(", ")}.`, 422);
      }

      updateAccount(user.id, (r) => {
        r.preferences = value;
      });
      if (patch.privacy) applyRetention(user.id, value);
      // Screens re-render so dates, numbers and views pick up the change.
      db.notifyDataChanged();
      return value;
    },
  };
}

export function createMockAccountService(deps: MockAccountDeps): AccountService {
  const me = () => {
    const user = deps.requireSession();
    return { user, record: readAccount(user.id) };
  };

  return {
    async getProfile() {
      await deps.delay(60);
      const { user, record } = me();
      return toProfile(user, record);
    },

    async updateProfile(input) {
      await deps.delay(150);
      const { user } = me();
      const clean = cleanProfile(input);
      const errors = profileErrors(clean);
      const first = Object.values(errors)[0];
      if (first) throw new MockApiError("validation", first, 422);
      return saveProfile(user, {
        name: clean.name,
        displayName: clean.displayName,
        phone: clean.phone,
        position: clean.position ?? undefined,
        organization: clean.organization,
      });
    },

    async setAvatar(dataUrl) {
      await deps.delay(150);
      const { user } = me();
      if (!isAvatarDataUrl(dataUrl)) {
        throw new MockApiError("validation", "Upload a PNG, JPEG or WebP image.", 422);
      }
      return saveProfile(user, { avatarUrl: dataUrl });
    },

    async removeAvatar() {
      await deps.delay(100);
      const { user } = me();
      return saveProfile(user, { avatarUrl: null });
    },

    async reauthenticate(password) {
      await deps.delay(300);
      const { user } = me();
      // Demo rule, same as demo sign-in: no passwords are stored in mock mode.
      if (password.length < 8) {
        throw new MockApiError("invalid_credentials", "That password isn't right.", 401);
      }
      const token = randomToken();
      const expiresAt = Date.now() + REAUTH_TTL_MS;
      reauthGrants.set(token, { userId: user.id, expiresAt });
      return { token, expiresAt: new Date(expiresAt).toISOString() };
    },

    async requestEmailChange(email, reauthToken) {
      await deps.delay(200);
      const { user } = me();
      requireReauth(user, reauthToken);
      const next = email.trim().toLowerCase();
      if (!isEmail(next)) throw new MockApiError("validation", "Enter a valid email address.", 422);
      if (next === user.email.toLowerCase()) throw new MockApiError("validation", "That's already your email address.", 422);
      if (db.getUsers().some((u) => u.email.toLowerCase() === next)) {
        throw new MockApiError("conflict", "Another account already uses this email.", 409);
      }
      const code = sixDigitCode();
      updateAccount(user.id, (r) => {
        r.emailChange = { email: next, code, expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString() };
      });
      db.notifyDataChanged();
      return { pendingEmail: next, demoCode: code };
    },

    async confirmEmailChange(code) {
      await deps.delay(200);
      const { user, record } = me();
      const request = record.emailChange;
      if (!request || new Date(request.expiresAt).getTime() < Date.now()) {
        throw new MockApiError("validation", "There's no pending email change, or the code expired. Start again.", 422);
      }
      if (code.trim() !== request.code) throw new MockApiError("validation", "That code isn't right.", 422);
      if (db.getUsers().some((u) => u.id !== user.id && u.email.toLowerCase() === request.email)) {
        throw new MockApiError("conflict", "Another account already uses this email.", 409);
      }
      updateAccount(user.id, (r) => {
        delete r.emailChange;
      });
      return saveProfile(user, { email: request.email, emailVerified: true });
    },

    async cancelEmailChange() {
      await deps.delay(100);
      const { user } = me();
      const record = updateAccount(user.id, (r) => {
        delete r.emailChange;
      });
      db.notifyDataChanged();
      return toProfile(user, record);
    },

    async getSecurity() {
      await deps.delay(80);
      const { user, record } = me();
      const current = deps.currentSessionId();
      return {
        emailVerified: user.emailVerified ?? false,
        pendingEmail: toProfile(user, record).pendingEmail,
        passwordChange: {
          available: false,
          reason: "Demo sign-in has no stored password. Password changes need the SmartOCR authentication service.",
        },
        twoFactor: {
          available: false,
          enabled: false,
          reason: "Two-factor authentication needs the SmartOCR authentication service (codes are verified on the server).",
        },
        providers: [
          { id: "password", name: "Email and password", connected: true, available: true },
          { id: "google", name: "Google", connected: false, available: false },
          { id: "microsoft", name: "Microsoft", connected: false, available: false },
        ],
        sessions: record.sessions
          .map((s) => ({ ...s, current: s.id === current }))
          .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt.localeCompare(a.lastActiveAt)),
        loginHistory: record.logins,
      };
    },

    async changePassword(_input, reauthToken) {
      await deps.delay(100);
      const { user } = me();
      requireReauth(user, reauthToken);
      throw new MockApiError(
        "not_implemented",
        "Password changes need the SmartOCR authentication service, which isn't connected in demo mode.",
        501,
      );
    },

    async revokeSession(sessionId) {
      await deps.delay(120);
      const { user, record } = me();
      if (sessionId === deps.currentSessionId()) {
        throw new MockApiError("validation", "This is your current session. Use Sign out instead.", 422);
      }
      if (!record.sessions.some((s) => s.id === sessionId)) {
        throw new MockApiError("not_found", "That session has already ended.", 404);
      }
      updateAccount(user.id, (r) => {
        r.sessions = r.sessions.filter((s) => s.id !== sessionId);
      });
      db.notifyDataChanged();
    },

    async revokeOtherSessions(reauthToken) {
      await deps.delay(150);
      const { user } = me();
      requireReauth(user, reauthToken);
      const current = deps.currentSessionId();
      let revoked = 0;
      updateAccount(user.id, (r) => {
        revoked = r.sessions.filter((s) => s.id !== current).length;
        r.sessions = r.sessions.filter((s) => s.id === current);
      });
      db.notifyDataChanged();
      return { revoked };
    },

    async exportData() {
      await deps.delay(200);
      const { user, record } = me();
      const documents = db.listDocuments().filter((d) => d.ownerId === user.id);
      const ids = new Set(documents.map((d) => d.id));
      return {
        exportedAt: new Date().toISOString(),
        format: "smartocr-personal-data/1",
        note: "Your own data only. Passwords, API key secrets and other members' data are never exported.",
        profile: toProfile(user, record),
        workspaceRole: user.role,
        platformRole: user.platformRole ?? null,
        preferences: loadPreferences(user.id),
        sessions: record.sessions,
        loginHistory: record.logins,
        documents: documents.map((d) => ({
          id: d.id,
          name: d.name,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          folderId: d.parentId,
          ocrStatus: d.ocrStatus,
          createdAt: d.createdAt,
          trashedAt: d.trashedAt,
        })),
        ocrJobs: db
          .listJobs()
          .filter((j) => ids.has(j.documentId))
          .map((j) => ({ id: j.id, documentId: j.documentId, status: j.status, createdAt: j.createdAt, options: j.options ?? null })),
      };
    },

    async clearOcrHistory(reauthToken) {
      await deps.delay(200);
      const { user } = me();
      requireReauth(user, reauthToken);
      const own = new Set(db.listDocuments().filter((d) => d.ownerId === user.id).map((d) => d.id));
      const finished = db.listJobs().filter((j) => own.has(j.documentId) && FINISHED.has(j.status));
      for (const job of finished) db.removeJob(job.id);
      return { removed: finished.length };
    },

    async deleteOwnDocuments(reauthToken) {
      await deps.delay(250);
      const { user } = me();
      requireReauth(user, reauthToken);
      const own = db.listDocuments().filter((d) => d.ownerId === user.id);
      for (const doc of own) db.removeDocument(doc.id);
      db.logAudit({
        userId: user.id,
        userName: user.name,
        action: "Delete",
        doctype: "Document",
        details: `Deleted ${own.length} of their own documents from Settings › Privacy`,
        severity: "warning",
      });
      return { removed: own.length };
    },

    async deleteAccount({ confirmEmail }, reauthToken) {
      await deps.delay(300);
      const { user } = me();
      requireReauth(user, reauthToken);
      if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
        throw new MockApiError("validation", "Type your email address exactly to confirm.", 422);
      }
      const users = db.getUsers();
      const activeOwners = users.filter((u) => u.role === "owner" && !u.disabled);
      if (user.role === "owner" && activeOwners.length <= 1) {
        throw new MockApiError(
          "conflict",
          "You're the workspace's only owner. Make another member an owner before deleting your account.",
          409,
        );
      }
      const supers = users.filter((u) => u.platformRole === "super_admin" && !u.disabled);
      if (user.platformRole === "super_admin" && supers.length <= 1) {
        throw new MockApiError("conflict", "You're the last super admin. Assign another super admin first.", 409);
      }
      db.logAudit({
        userId: user.id,
        userName: user.name,
        action: "Delete",
        doctype: "User",
        details: `${user.email} deleted their own account`,
        severity: "critical",
      });
      updateAccount(user.id, (r) => {
        r.deleted = true;
        r.sessions = [];
        r.preferences = undefined;
        delete r.emailChange;
      });
      db.removeUser(user.id);
      deps.endSession();
    },
  };
}
