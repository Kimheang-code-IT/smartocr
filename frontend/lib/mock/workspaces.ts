import * as db from "@/lib/mock/db";
import { MockApiError, type Id, type User, type UserRole, type Workspace } from "@/lib/types";

/**
 * Mock workspaces: who belongs where, and which one each user has open.
 *
 * - The sample workspaces are open to every sample account, using the role
 *   stored on the account.
 * - A workspace created here has its own members and roles; the creator is its
 *   owner.
 *
 * The list, memberships and last choice are saved in this browser. What is
 * inside a workspace lives in lib/mock/db and resets on reload, like all
 * sample data. The real API must check membership on every request.
 */

const KEY = "smartocr.demo.workspaces.v1";
export const WORKSPACE_NAME_MAX = 60;

type Membership = { role: UserRole; disabled?: boolean };
type StoredWorkspace = {
  id: Id;
  name: string;
  createdAt: string;
  /** null = every sample account, with its own role. */
  members: Record<Id, Membership> | null;
};
type Store = { created: StoredWorkspace[]; active: Record<Id, Id> };

const SAMPLE_WORKSPACES: StoredWorkspace[] = [
  { id: db.DEFAULT_WORKSPACE_ID, name: "Personal workspace", createdAt: "2026-10-12T08:00:00.000Z", members: null },
  { id: "smartocr-team", name: "SmartOCR Team", createdAt: "2026-10-12T08:00:00.000Z", members: null },
  { id: "thesis-prod", name: "Thesis Production", createdAt: "2026-10-12T08:00:00.000Z", members: null },
];

/** Accounts invited straight into a created workspace: not in the samples. */
const invitedOnly = new Set<Id>();

function read(): Store {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Store> | null;
    return {
      created: Array.isArray(parsed?.created) ? parsed.created.filter((w) => w?.id && w.name && w.members) : [],
      active: parsed?.active && typeof parsed.active === "object" ? parsed.active : {},
    };
  } catch {
    return { created: [], active: {} };
  }
}

function write(change: (store: Store) => void): void {
  const store = read();
  change(store);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    throw new MockApiError("conflict", "Couldn't save the workspace in this browser.", 507);
  }
}

function membershipIn(workspace: StoredWorkspace, user: User): Membership | null {
  if (workspace.members) return Object.hasOwn(workspace.members, user.id) ? workspace.members[user.id] : null;
  return invitedOnly.has(user.id) ? null : { role: user.role };
}

export function allWorkspaces(): StoredWorkspace[] {
  return [...SAMPLE_WORKSPACES, ...read().created];
}

/** Members of one workspace, with the role and status they have there. */
export function membersOf(workspace: StoredWorkspace): User[] {
  return db.getUsers().flatMap((user) => {
    const membership = membershipIn(workspace, user);
    return membership
      ? [{ ...user, role: membership.role, disabled: !!user.disabled || !!membership.disabled }]
      : [];
  });
}

function activeWorkspace(): StoredWorkspace {
  return allWorkspaces().find((w) => w.id === db.getActiveWorkspaceId()) ?? SAMPLE_WORKSPACES[0];
}

export function activeMembers(): User[] {
  return membersOf(activeWorkspace());
}

export function activeSummary(): { id: Id; name: string } {
  const { id, name } = activeWorkspace();
  return { id, name };
}

/** The account with the role it has in the open workspace (viewer if none). */
export function inActiveWorkspace(user: User): User {
  return { ...user, role: membershipIn(activeWorkspace(), user)?.role ?? "viewer" };
}

export function workspacesFor(user: User): Workspace[] {
  return allWorkspaces().flatMap((w) => {
    const membership = membershipIn(w, user);
    return membership && !membership.disabled ? [{ id: w.id, name: w.name, role: membership.role }] : [];
  });
}

/** Opens the user's last workspace, or the first one they can still open. */
export function openLastWorkspace(user: User): void {
  const available = workspacesFor(user);
  const last = read().active[user.id];
  const target = available.find((w) => w.id === last) ?? available[0];
  db.setActiveWorkspace(target?.id ?? db.DEFAULT_WORKSPACE_ID);
}

export function switchWorkspace(user: User, id: Id): void {
  if (!workspacesFor(user).some((w) => w.id === id)) {
    throw new MockApiError("not_found", "Workspace was not found.", 404);
  }
  write((store) => {
    store.active[user.id] = id;
  });
  db.setActiveWorkspace(id);
}

export function createWorkspace(user: User, id: Id, name: string): Workspace {
  const trimmed = name.trim();
  if (!trimmed) throw new MockApiError("empty_name", "Enter a workspace name.");
  if (trimmed.length > WORKSPACE_NAME_MAX) {
    throw new MockApiError("validation", `Use ${WORKSPACE_NAME_MAX} characters or fewer.`);
  }
  if (workspacesFor(user).some((w) => w.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new MockApiError("duplicate_name", "You already have a workspace with this name.", 409);
  }
  write((store) => {
    store.created.push({
      id,
      name: trimmed,
      createdAt: new Date().toISOString(),
      members: { [user.id]: { role: "owner" } },
    });
  });
  return { id, name: trimmed, role: "owner" };
}

// ── Member changes in the open workspace ───────────────────────────────────
// Each returns false for a sample workspace, where the account itself changes.

function changeMembers(change: (members: Record<Id, Membership>) => void): boolean {
  const id = db.getActiveWorkspaceId();
  if (!read().created.some((w) => w.id === id)) return false;
  write((store) => {
    const members = store.created.find((w) => w.id === id)?.members;
    if (members) change(members);
  });
  db.notifyDataChanged();
  return true;
}

export function addMember(userId: Id, role: UserRole, newAccount: boolean): boolean {
  const added = changeMembers((members) => {
    members[userId] = { role };
  });
  if (added && newAccount) invitedOnly.add(userId);
  return added;
}

export function updateMember(userId: Id, patch: Partial<Membership>): boolean {
  return changeMembers((members) => {
    if (Object.hasOwn(members, userId)) Object.assign(members[userId], patch);
  });
}

export function removeMember(userId: Id): boolean {
  return changeMembers((members) => {
    delete members[userId];
  });
}
