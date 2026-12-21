import { describe, expect, it } from "vitest";

import {
  canManageMembers,
  isPlatformAdmin,
  isSuperAdmin,
  memberActionDenial,
  platformActionDenial,
  platformRoleLabel,
} from "@/lib/permissions";
import type { User } from "@/lib/types";

const user = (id: string, extra: Partial<User> = {}): User => ({
  id,
  name: id,
  email: `${id}@example.test`,
  role: "member",
  platformRole: null,
  disabled: false,
  ...extra,
});

const superA = user("super-a", { platformRole: "super_admin" });
const superB = user("super-b", { platformRole: "super_admin" });
const admin = user("admin", { platformRole: "admin" });
const owner = user("owner", { role: "owner" });
const owner2 = user("owner2", { role: "owner" });
const member = user("member");
const viewer = user("viewer", { role: "viewer" });

describe("platform role checks", () => {
  it("only active platform roles count", () => {
    expect(isPlatformAdmin(superA)).toBe(true);
    expect(isPlatformAdmin(admin)).toBe(true);
    expect(isPlatformAdmin(owner)).toBe(false);
    expect(isPlatformAdmin(undefined)).toBe(false);
    expect(isPlatformAdmin({ ...admin, disabled: true })).toBe(false);
    expect(isSuperAdmin(admin)).toBe(false);
    expect(isSuperAdmin(superA)).toBe(true);
  });

  it("a workspace owner is not a platform administrator", () => {
    expect(isPlatformAdmin(owner)).toBe(false);
    expect(canManageMembers(owner)).toBe(true);
  });

  it("labels regular users", () => {
    expect(platformRoleLabel(null)).toBe("Regular user");
    expect(platformRoleLabel("super_admin")).toMatch(/super/i);
  });
});

describe("platformActionDenial", () => {
  const all = [superA, superB, admin, owner, member];

  it("refuses everything to non-administrators", () => {
    expect(platformActionDenial(owner, member, { kind: "edit" }, all)).not.toBeNull();
    expect(platformActionDenial(undefined, member, { kind: "suspend" }, all)).not.toBeNull();
  });

  it("lets admins manage regular users", () => {
    expect(platformActionDenial(admin, member, { kind: "edit" }, all)).toBeNull();
    expect(platformActionDenial(admin, member, { kind: "suspend" }, all)).toBeNull();
    const suspended = { ...member, disabled: true };
    expect(platformActionDenial(admin, suspended, { kind: "reactivate" }, [...all, suspended])).toBeNull();
  });

  it("protects administrators from plain admins", () => {
    expect(platformActionDenial(admin, superA, { kind: "edit" }, all)).not.toBeNull();
    expect(platformActionDenial(admin, superA, { kind: "suspend" }, all)).not.toBeNull();
    expect(platformActionDenial(admin, member, { kind: "set_role", next: "admin" }, all)).not.toBeNull();
  });

  it("blocks self-suspension and self role changes", () => {
    expect(platformActionDenial(superA, superA, { kind: "suspend" }, all)).not.toBeNull();
    expect(platformActionDenial(superA, superA, { kind: "set_role", next: null }, all)).not.toBeNull();
  });

  it("lets a super admin promote, demote and suspend others", () => {
    expect(platformActionDenial(superA, member, { kind: "set_role", next: "admin" }, all)).toBeNull();
    expect(platformActionDenial(superA, superB, { kind: "set_role", next: null }, all)).toBeNull();
    expect(platformActionDenial(superA, admin, { kind: "suspend" }, all)).toBeNull();
  });

  it("never removes the last active super admin", () => {
    // Two active super admins: either may demote or suspend the other.
    expect(platformActionDenial(superB, superA, { kind: "set_role", next: null }, [superA, superB])).toBeNull();
    expect(platformActionDenial(superB, superA, { kind: "suspend" }, [superA, superB])).toBeNull();

    // Inconsistent/stale data where the target is the only active super admin
    // (the list is what the backend counts): refused regardless of who asks.
    expect(platformActionDenial(superB, superA, { kind: "set_role", next: "admin" }, [superA])).toMatch(/last super admin/i);
    expect(platformActionDenial(superB, superA, { kind: "suspend" }, [superA])).toMatch(/last active super admin/i);
  });

  it("can't grant platform access to a suspended account", () => {
    const disabledB = { ...superB, platformRole: null, disabled: true };
    expect(platformActionDenial(superA, disabledB, { kind: "set_role", next: "admin" }, [superA, disabledB])).toMatch(/reactivate/i);
    // Removing access from a suspended account is fine.
    const disabledAdmin = { ...admin, disabled: true };
    expect(platformActionDenial(superA, disabledAdmin, { kind: "set_role", next: null }, [superA, disabledAdmin])).toBeNull();
  });

  it("rejects redundant suspend/reactivate", () => {
    expect(platformActionDenial(superA, member, { kind: "reactivate" }, all)).not.toBeNull();
    const suspended = { ...member, disabled: true };
    expect(platformActionDenial(superA, suspended, { kind: "suspend" }, [...all, suspended])).not.toBeNull();
  });
});

describe("memberActionDenial", () => {
  const all = [owner, owner2, member, viewer, admin];

  it("only owners manage members", () => {
    expect(memberActionDenial(member, viewer, { kind: "disable" }, all)).not.toBeNull();
    expect(memberActionDenial(viewer, null, { kind: "invite" }, all)).not.toBeNull();
    expect(memberActionDenial(owner, null, { kind: "invite" }, all)).toBeNull();
  });

  it("owners can change roles and disable/remove members", () => {
    expect(memberActionDenial(owner, member, { kind: "change_role", next: "viewer" }, all)).toBeNull();
    expect(memberActionDenial(owner, member, { kind: "disable" }, all)).toBeNull();
    expect(memberActionDenial(owner, member, { kind: "remove" }, all)).toBeNull();
  });

  it("platform administrator accounts are protected in the workspace", () => {
    for (const action of [
      { kind: "disable" },
      { kind: "remove" },
      { kind: "change_role", next: "viewer" },
    ] as const) {
      expect(memberActionDenial(owner, admin, action, all)).toMatch(/admin portal/i);
    }
  });

  it("no one changes their own access", () => {
    expect(memberActionDenial(owner, owner, { kind: "disable" }, all)).not.toBeNull();
    expect(memberActionDenial(owner, owner, { kind: "change_role", next: "member" }, all)).not.toBeNull();
  });

  it("the last active owner can't be demoted or disabled", () => {
    // `users` holds only owner2 as an active owner (e.g. another owner was
    // disabled meanwhile); the rule counts the list, not the actor.
    const users = [owner2, member];
    expect(memberActionDenial(owner, owner2, { kind: "change_role", next: "member" }, users)).toMatch(/at least one owner/i);
    expect(memberActionDenial(owner, owner2, { kind: "disable" }, users)).toMatch(/last active owner/i);
    // With two active owners it is allowed.
    expect(memberActionDenial(owner, owner2, { kind: "change_role", next: "member" }, all)).toBeNull();
  });

  it("owners must be demoted before removal", () => {
    expect(memberActionDenial(owner, owner2, { kind: "remove" }, all)).not.toBeNull();
  });
});
