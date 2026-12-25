import { ledgerFor, withPlanChange, type Ledger, type PlanChange } from "@/lib/mock/billing";
import { isPaying, type PaymentMethod, type PaymentMethodType, type SubscribeInput } from "@/lib/billing";
import { PLANS_KEY, SEED_PLANS, type PlanDraft } from "@/lib/plans";
import * as db from "@/lib/mock/db";
import { HOME_WORKSPACE, ORGANIZATIONS, TEAM_WORKSPACES } from "@/lib/mock/organizations";
import { sampleDate } from "@/lib/mock/sample-time";
import { MockApiError, type Id, type User, type UserRole, type Workspace } from "@/lib/types";

/**
 * Mock workspaces: who belongs where, and which one each user has open.
 *
 * - The team workspaces are open to every `@smartocr.local` sample account,
 *   and a sample customer's workspace to that customer's accounts, using the
 *   role stored on the account.
 * - A workspace created here has its own members and roles; the creator is its
 *   owner.
 *
 * The list, memberships and last choice are saved in this browser. What is
 * inside a workspace lives in lib/mock/db. The real API must check membership on every request.
 */

const KEY = "smartocr.demo.workspaces.v1";
export const WORKSPACE_NAME_MAX = 60;

type Membership = { role: UserRole; disabled?: boolean };
type StoredWorkspace = {
  id: Id;
  name: string;
  createdAt: string;
  /** null = a sample workspace: accounts have their own role there. */
  members: Record<Id, Membership> | null;
  suspended?: boolean;
};
type Store = {
  created: StoredWorkspace[];
  active: Record<Id, Id>;
  /** Accounts that were invited or signed up: not in the sample workspaces. */
  external: Id[];
  /** Accounts invited to a sample customer's workspace. */
  joined: Record<Id, Id[]>;
  /** Changed payment methods per workspace; the others have their sample one. */
  paymentMethods: Record<Id, PaymentMethod[]>;
  /** Plans subscribed to here, oldest first. */
  planChanges: Record<Id, PlanChange[]>;
};

const SAMPLE_WORKSPACES: StoredWorkspace[] = [
  ...TEAM_WORKSPACES,
  ...ORGANIZATIONS.map(({ id, name, age, suspended }) => ({ id, name, age, suspended })),
].map(({ age, ...workspace }) => ({ ...workspace, createdAt: sampleDate(age, 125), members: null }));
const CUSTOMER_WORKSPACES = new Set(ORGANIZATIONS.map((org) => org.id));

function read(): Store {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Store> | null;
    return {
      created: Array.isArray(parsed?.created) ? parsed.created.filter((w) => w?.id && w.name && w.members) : [],
      active: parsed?.active && typeof parsed.active === "object" ? parsed.active : {},
      external: Array.isArray(parsed?.external) ? parsed.external : [],
      joined: parsed?.joined && typeof parsed.joined === "object" ? parsed.joined : {},
      paymentMethods: parsed?.paymentMethods && typeof parsed.paymentMethods === "object" ? parsed.paymentMethods : {},
      planChanges: parsed?.planChanges && typeof parsed.planChanges === "object" ? parsed.planChanges : {},
    };
  } catch {
    return { created: [], active: {}, external: [], joined: {}, paymentMethods: {}, planChanges: {} };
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
  const home = HOME_WORKSPACE.get(user.id);
  if (CUSTOMER_WORKSPACES.has(workspace.id)) {
    return home === workspace.id || read().joined[workspace.id]?.includes(user.id) ? { role: user.role } : null;
  }
  return home || read().external.includes(user.id) ? null : { role: user.role };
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

/** Keeps an account out of the sample workspaces. */
export function markExternal(userId: Id): void {
  write((store) => {
    store.external.push(userId);
  });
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

// ── Billing ────────────────────────────────────────────────────────────────

/** Subscription, invoices and payments of every workspace, in list order. */
export function allLedgers(): Ledger[] {
  const { planChanges } = read();
  return allWorkspaces().map((workspace, order) => {
    const ownerEmail = membersOf(workspace).find((user) => user.role === "owner")?.email ?? null;
    return (planChanges[workspace.id] ?? []).reduce(
      (ledger, change, index) => withPlanChange(ledger, change, index),
      ledgerFor({ ...workspace, ownerEmail }, order),
    );
  });
}

export function activeLedger(): Ledger {
  const id = db.getActiveWorkspaceId();
  const ledgers = allLedgers();
  return ledgers.find((ledger) => ledger.subscription.workspaceId === id) ?? ledgers[0];
}

const SAMPLE_CARDS = [
  { label: "Visa ending 4242", expires: "08/28" },
  { label: "Mastercard ending 5100", expires: "11/27" },
  { label: "American Express ending 0005", expires: "03/29" },
  { label: "JCB ending 0505", expires: "06/28" },
  { label: "UnionPay ending 0123", expires: "01/29" },
];
const OTHER_LABELS: Record<Exclude<PaymentMethodType, "card">, string> = {
  khqr: "KHQR",
  bank_transfer: "Bank transfer",
  paypal: "PayPal",
};

/** Default first. Until changed: whatever the workspace's last payment used. */
export function paymentMethods(): PaymentMethod[] {
  const { subscription, payments } = activeLedger();
  const saved = read().paymentMethods[subscription.workspaceId];
  if (saved) return [...saved].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  const label = payments[0]?.method;
  if (!label) return [];
  const card = SAMPLE_CARDS.find((c) => c.label === label);
  const type = card ? "card" : label === OTHER_LABELS.khqr ? "khqr" : "bank_transfer";
  return [{ id: `pm-${subscription.workspaceId}`, type, label, expires: card?.expires ?? null, isDefault: true }];
}

function savePaymentMethods(methods: PaymentMethod[]): void {
  write((store) => {
    store.paymentMethods[db.getActiveWorkspaceId()] = methods;
  });
  db.notifyDataChanged();
}

export function addPaymentMethod(type: PaymentMethodType): void {
  const methods = paymentMethods();
  const next =
    type === "card"
      ? SAMPLE_CARDS.find((card) => !methods.some((m) => m.label === card.label))
      : methods.some((m) => m.type === type)
        ? undefined
        : { label: OTHER_LABELS[type], expires: null };
  if (!next) throw new MockApiError("conflict", "This payment method is already added.", 409);
  savePaymentMethods([...methods, { id: `pm-${Date.now().toString(36)}`, type, ...next, isDefault: methods.length === 0 }]);
}

function offeredPlans(): PlanDraft[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(PLANS_KEY) ?? "null");
    return Array.isArray(saved) ? (saved as PlanDraft[]) : SEED_PLANS;
  } catch {
    return SEED_PLANS;
  }
}

/** Starts a plan at once: the preview has no payment page to wait for. */
export function subscribe({ planId, interval, paymentMethod }: SubscribeInput): void {
  const plan = offeredPlans().find((p) => p.id === planId && p.status === "active");
  if (!plan?.priceMonthly) throw new MockApiError("not_found", "This plan isn't available.", 404);
  if (isPaying(activeLedger().subscription)) {
    throw new MockApiError("conflict", "This workspace already has a paid plan. Contact support to switch.", 409);
  }
  let method: PaymentMethod | undefined;
  if ("type" in paymentMethod) {
    const before = new Set(paymentMethods().map((m) => m.id));
    addPaymentMethod(paymentMethod.type);
    method = paymentMethods().find((m) => !before.has(m.id));
  } else {
    method = paymentMethods().find((m) => m.id === paymentMethod.id);
  }
  if (!method) throw new MockApiError("not_found", "Payment method was not found.", 404);
  const { label } = method;
  write((store) => {
    (store.planChanges[db.getActiveWorkspaceId()] ??= []).push({ plan, interval, method: label, startedAt: new Date().toISOString() });
  });
  db.notifyDataChanged();
}

function requireMethod(methods: PaymentMethod[], id: Id): void {
  if (!methods.some((m) => m.id === id)) throw new MockApiError("not_found", "Payment method was not found.", 404);
}

export function setDefaultPaymentMethod(id: Id): void {
  const methods = paymentMethods();
  requireMethod(methods, id);
  savePaymentMethods(methods.map((m) => ({ ...m, isDefault: m.id === id })));
}

export function removePaymentMethod(id: Id): void {
  const methods = paymentMethods();
  requireMethod(methods, id);
  const rest = methods.filter((m) => m.id !== id);
  savePaymentMethods(rest.map((m, i) => ({ ...m, isDefault: rest.some((r) => r.isDefault) ? m.isDefault : i === 0 })));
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
  if (added && newAccount) markExternal(userId);
  const id = db.getActiveWorkspaceId();
  if (!added && CUSTOMER_WORKSPACES.has(id)) {
    write((store) => {
      (store.joined[id] ??= []).push(userId);
      if (newAccount) store.external.push(userId);
    });
    db.notifyDataChanged();
  }
  return added;
}

export function updateMember(userId: Id, patch: Partial<Membership>): boolean {
  return changeMembers((members) => {
    if (Object.hasOwn(members, userId)) Object.assign(members[userId], patch);
  });
}

export function removeMember(userId: Id): boolean {
  const id = db.getActiveWorkspaceId();
  if (HOME_WORKSPACE.get(userId) !== id && read().joined[id]?.includes(userId)) {
    write((store) => {
      store.joined[id] = store.joined[id].filter((member) => member !== userId);
    });
    db.notifyDataChanged();
    return true;
  }
  return changeMembers((members) => {
    delete members[userId];
  });
}
