import { beforeEach, describe, expect, it } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { MOCK_CONFIG } from "@/lib/config/env";
import { resetDemoData } from "@/lib/mock/db";

/**
 * Role-based access through the mock API — the same rules FastAPI must
 * enforce (see lib/permissions.ts). Fixture accounts (lib/mock/fixtures.ts):
 *   demo@   u-demo-analyst   workspace owner, no platform role
 *   sokha@  u-team-mate      workspace member
 *   admin@  u-platform-admin super_admin
 */

const PW = "password123";
const OWNER = "demo@smartocr.local";
const MEMBER = "sokha@smartocr.local";
const SUPER = "admin@smartocr.local";

const api = createMockApi();

async function statusOf(fn: () => Promise<unknown>): Promise<number> {
  try {
    await fn();
    return 200;
  } catch (error) {
    return (error as { status?: number }).status ?? -1;
  }
}

async function signIn(email: string) {
  await api.auth.logout();
  return api.auth.login({ email, password: PW });
}

beforeEach(async () => {
  window.localStorage.clear();
  resetDemoData();
});

describe("unauthenticated", () => {
  it("gets 401 from admin and workspace management APIs", async () => {
    expect(await statusOf(() => api.platform.listUsers())).toBe(401);
    expect(await statusOf(() => api.admin.updateRole("u-team-mate", "viewer"))).toBe(401);
    expect(await statusOf(() => api.admin.listUsers())).toBe(401);
    expect(await api.auth.getSession()).toBeNull();
  });
});

describe("workspace owner (regular user)", () => {
  it("is not a platform administrator", async () => {
    const session = await signIn(OWNER);
    expect(session.user.platformRole ?? null).toBeNull();
    expect(await statusOf(() => api.platform.getOverview())).toBe(403);
    expect(await statusOf(() => api.platform.setPlatformRole(session.user.id, "super_admin"))).toBe(403);
    expect(await statusOf(() => api.admin.updateRolePermissions("x", []))).toBe(403);
  });

  it("can't change their own workspace role", async () => {
    const session = await signIn(OWNER);
    expect(await statusOf(() => api.admin.updateRole(session.user.id, "viewer"))).toBe(403);
  });

  it("can't disable, demote or remove a platform administrator from Members", async () => {
    await signIn(OWNER);
    expect(await statusOf(() => api.admin.setDisabled("u-platform-admin", true))).toBe(403);
    expect(await statusOf(() => api.admin.updateRole("u-platform-admin", "viewer"))).toBe(403);
    expect(await statusOf(() => api.admin.removeUser("u-platform-admin"))).toBe(403);
  });

  it("can manage a regular member", async () => {
    await signIn(OWNER);
    expect(await statusOf(() => api.admin.updateRole("u-team-mate", "viewer"))).toBe(200);
    expect(await statusOf(() => api.admin.setDisabled("u-team-mate", true))).toBe(200);
  });

  it("doesn't see platform actions in the workspace audit log", async () => {
    await signIn(SUPER);
    await api.platform.setUserSuspended("u-team-mate", true);
    await signIn(OWNER);
    const entries = await api.admin.listAuditLogs();
    expect(entries.some((entry) => entry.scope === "platform")).toBe(false);
  });
});

describe("tampered browser storage", () => {
  it("ignores a platform role written into localStorage", async () => {
    await signIn(OWNER);
    const key = MOCK_CONFIG.sessionStorageKey;
    const stored = JSON.parse(window.localStorage.getItem(key)!);
    stored.user.platformRole = "super_admin";
    window.localStorage.setItem(key, JSON.stringify(stored));

    const session = await api.auth.getSession();
    expect(session?.user.platformRole ?? null).toBeNull();
    expect(await statusOf(() => api.platform.listUsers())).toBe(403);
  });

  it("ignores a forged session for an unknown user", async () => {
    window.localStorage.setItem(
      MOCK_CONFIG.sessionStorageKey,
      JSON.stringify({ user: { id: "u-forged", role: "owner", platformRole: "super_admin" }, signInAt: "", demo: true }),
    );
    expect(await api.auth.getSession()).toBeNull();
    expect(await statusOf(() => api.platform.listUsers())).toBe(401);
  });
});

describe("workspace member", () => {
  it("can't manage members or open admin APIs", async () => {
    await signIn(MEMBER);
    expect(await statusOf(() => api.admin.updateRole("u-demo-analyst", "viewer"))).toBe(403);
    expect(await statusOf(() => api.admin.inviteUser({ name: "X", email: "x@example.test", role: "owner" }))).toBe(403);
    expect(await statusOf(() => api.platform.listUsers())).toBe(403);
  });
});

describe("super admin", () => {
  it("reads every platform endpoint", async () => {
    const session = await signIn(SUPER);
    expect(session.user.platformRole).toBe("super_admin");
    for (const call of [
      () => api.platform.listUsers(),
      () => api.platform.getOverview(),
      () => api.platform.getUsage(30),
      () => api.platform.getSystemStatus(),
      () => api.platform.listWorkspaces(),
      () => api.platform.listAuditLogs(),
    ]) {
      expect(await statusOf(call)).toBe(200);
    }
  });

  it("can't suspend self or change own role", async () => {
    const session = await signIn(SUPER);
    expect(await statusOf(() => api.platform.setPlatformRole(session.user.id, null))).toBe(403);
    expect(await statusOf(() => api.platform.setUserSuspended(session.user.id, true))).toBe(403);
  });

  it("validates input", async () => {
    await signIn(SUPER);
    expect(await statusOf(() => api.platform.updateUser("u-team-mate", { name: "  " }))).toBe(400);
    expect(await statusOf(() => api.platform.updateUser("u-missing", { name: "X" }))).toBe(404);
  });

  it("audits role changes with the acting admin", async () => {
    const session = await signIn(SUPER);
    const before = (await api.platform.listAuditLogs()).length;
    await api.platform.setPlatformRole("u-demo-analyst", "admin");
    const after = await api.platform.listAuditLogs();
    expect(after.length).toBe(Math.min(200, before + 1));
    expect(after[0]).toMatchObject({ userId: session.user.id, scope: "platform" });
  });

  it("suspends and reactivates; suspended users can't sign in", async () => {
    await signIn(SUPER);
    expect(await statusOf(() => api.platform.setUserSuspended("u-team-mate", true))).toBe(200);
    expect(await statusOf(() => api.auth.login({ email: MEMBER, password: PW }))).toBe(403);
    await signIn(SUPER);
    expect(await statusOf(() => api.platform.setUserSuspended("u-team-mate", false))).toBe(200);
    expect(await statusOf(() => signIn(MEMBER))).toBe(200);
  });
});

describe("plain admin", () => {
  beforeEach(async () => {
    await signIn(SUPER);
    await api.platform.setPlatformRole("u-demo-analyst", "admin");
    await signIn(OWNER); // now an admin
  });

  it("uses the portal but can't manage roles or other administrators", async () => {
    expect(await statusOf(() => api.platform.listUsers())).toBe(200);
    expect(await statusOf(() => api.platform.setPlatformRole("u-team-mate", "admin"))).toBe(403);
    expect(await statusOf(() => api.platform.setUserSuspended("u-platform-admin", true))).toBe(403);
    expect(await statusOf(() => api.platform.updateUser("u-platform-admin", { name: "Renamed" }))).toBe(403);
  });

  it("can suspend a regular user", async () => {
    expect(await statusOf(() => api.platform.setUserSuspended("u-team-mate", true))).toBe(200);
  });

  it("loses portal access immediately when the role is removed", async () => {
    await signIn(SUPER);
    await api.platform.setPlatformRole("u-demo-analyst", null);
    await api.auth.logout();
    await api.auth.login({ email: OWNER, password: PW });
    expect(await statusOf(() => api.platform.listUsers())).toBe(403);
  });
});

describe("last super admin", () => {
  it("can't be demoted, but a second super admin may demote the first", async () => {
    await signIn(SUPER);
    expect(await statusOf(() => api.platform.setPlatformRole("u-demo-analyst", "super_admin"))).toBe(200);
    await signIn(OWNER);
    expect(await statusOf(() => api.platform.setPlatformRole("u-platform-admin", null))).toBe(200);
    const supers = (await api.platform.listUsers()).filter((u) => u.platformRole === "super_admin" && !u.disabled);
    expect(supers.map((u) => u.id)).toEqual(["u-demo-analyst"]);
    // Self-change is refused anyway; nobody else can demote the last one.
    expect(await statusOf(() => api.platform.setPlatformRole("u-demo-analyst", null))).toBe(403);
  });
});
