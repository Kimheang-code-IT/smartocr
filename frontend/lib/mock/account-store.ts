import type { LoginEvent, User } from "@/lib/types";

/**
 * DEMO-ONLY persistence for per-user account data in mock mode.
 *
 * The mock API plays the role of the server: it is the only code that reads
 * or writes this store, always keyed by the signed-in user's id. In http
 * mode none of this is used — the FastAPI backend stores it (see
 * lib/api/admin-contracts.ts, "Account (self-service)").
 *
 * localStorage is used because the demo has no server; it is NOT a trusted
 * store and never holds passwords, password hashes, tokens or secrets.
 */

const KEY = "smartocr.demo.accounts.v1";
const MAX_LOGINS = 20;

export type SessionRecord = {
  id: string;
  device: string;
  createdAt: string;
  lastActiveAt: string;
};

export type ProfileOverlay = Partial<
  Pick<User, "name" | "displayName" | "email" | "phone" | "position" | "organization" | "avatarUrl" | "emailVerified">
>;

export type AccountRecord = {
  profile: ProfileOverlay;
  /** Raw stored preferences; validated by normalizePreferences on read. */
  preferences?: unknown;
  sessions: SessionRecord[];
  logins: LoginEvent[];
  emailChange?: { email: string; code: string; expiresAt: string };
  passwordReset?: { code: string; expiresAt: string; wrongTries: number };
  deleted?: boolean;
};

type Store = Record<string, AccountRecord>;

const empty = (): AccountRecord => ({ profile: {}, sessions: [], logins: [] });

function readStore(): Store {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Quota or private mode: fail loudly so the caller doesn't report a save.
    throw new Error("Couldn't save in this browser (storage is full or unavailable).");
  }
}

export function readAccount(userId: string): AccountRecord {
  const record = readStore()[userId];
  return record ? { ...empty(), ...record } : empty();
}

/** Read-modify-write of one user's record; other users are untouched. */
export function updateAccount(userId: string, mutate: (record: AccountRecord) => void): AccountRecord {
  const store = readStore();
  const record = { ...empty(), ...store[userId] };
  mutate(record);
  store[userId] = record;
  writeStore(store);
  return record;
}

export function allAccounts(): Store {
  return readStore();
}

export function recordLogin(userId: string, event: Omit<LoginEvent, "id">): void {
  updateAccount(userId, (record) => {
    record.logins = [{ id: `login-${Date.now()}-${record.logins.length}`, ...event }, ...record.logins].slice(0, MAX_LOGINS);
  });
}

/** A short, human-readable device label from the browser's user agent. */
export function deviceLabel(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Chrome\//.test(userAgent)
      ? "Chrome"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "Unknown OS";
  return `${browser} on ${os}`;
}
