"use client";

import * as React from "react";
import {
  Ellipsis,
  ListFilter,
  PencilLine,
  ShieldCheck,
  UserRoundCheck,
  UserRoundMinus,
} from "lucide-react";

import { PlatformRoleBadge, useAdminAction, userStatus } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ExportButton,
  ListPager,
  ListTable,
  LogSearch,
  RefreshButton,
  StatusDot,
  type ListColumn,
  type SortState,
} from "@/components/shared/list-table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { downloadTextFile, formatDateTime, formatRelative, toCsv } from "@/lib/formatters";
import {
  WORKSPACE_ROLE_LABEL as ROLE_LABEL,
  platformActionDenial,
  platformRoleLabel,
  type PlatformAction,
} from "@/lib/permissions";
import { useSession } from "@/lib/session";
import type { PlatformRole, User } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * /admin/users — every account on the platform. Reads and writes go through
 * getApi().platform, which enforces the platform-admin role, self-protection
 * and the last-super-admin rule, and writes audit entries.
 */

const PAGE_SIZE = 10;
type StatusFilter = "all" | "active" | "invited" | "suspended";
type PlatformFilter = "all" | "admins" | "none";

const STATUS_TONE = { active: "success", invited: "warning", suspended: "danger" } as const;
const STATUS_LABEL = { active: "Active", invited: "Invited", suspended: "Suspended" } as const;

const initialOf = (user: User) => (user.name.trim()[0] ?? user.email[0] ?? "U").toUpperCase();

export function AdminUsersPage() {
  const { session } = useSession();
  const me = session?.user;
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const users = useMockQuery(() => getApi().platform.listUsers(), [version, refreshKey]);
  const { pending, run } = useAdminAction();

  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<StatusFilter>("all");
  const [platform, setPlatform] = React.useState<PlatformFilter>("all");
  const [sort, setSort] = React.useState<SortState>({ id: "name", direction: "asc" });
  const [page, setPage] = React.useState(1);

  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<User | null>(null);
  const [suspendTarget, setSuspendTarget] = React.useState<User | null>(null);
  const [roleTarget, setRoleTarget] = React.useState<User | null>(null);

  const all = React.useMemo(() => users.data ?? [], [users.data]);
  const deferredSearch = React.useDeferredValue(search);
  const rows = React.useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();
    const dir = sort.direction === "asc" ? 1 : -1;
    return all
      .filter((u) => status === "all" || userStatus(u) === status)
      .filter((u) => (platform === "all" ? true : platform === "admins" ? !!u.platformRole : !u.platformRole))
      .filter(
        (u) =>
          !needle ||
          u.name.toLowerCase().includes(needle) ||
          u.email.toLowerCase().includes(needle) ||
          (u.position ?? "").toLowerCase().includes(needle),
      )
      .sort((a, b) => {
        if (sort.id === "lastActive") {
          return ((a.lastLoginAt ?? "") < (b.lastLoginAt ?? "") ? -1 : a.lastLoginAt === b.lastLoginAt ? 0 : 1) * dir;
        }
        return a.name.localeCompare(b.name) * dir;
      });
  }, [all, deferredSearch, status, platform, sort]);

  // Back to page 1 whenever the result set changes shape (render-time reset).
  const filterKey = `${deferredSearch}|${status}|${platform}|${sort.id}|${sort.direction}`;
  const [lastFilterKey, setLastFilterKey] = React.useState(filterKey);
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey);
    setPage(1);
  }
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const detail = all.find((u) => u.id === detailId) ?? null;
  const filtered = status !== "all" || platform !== "all";

  const exportCsv = () => {
    downloadTextFile(
      "platform-users.csv",
      toCsv([
        ["name", "email", "workspace_role", "platform_role", "status", "last_active"],
        ...rows.map((u) => [
          u.name,
          u.email,
          u.role,
          u.platformRole ?? "",
          userStatus(u),
          u.lastLoginAt ?? "",
        ]),
      ]),
      "text/csv",
    );
  };

  // Same rules as the API (lib/permissions) — a button is only enabled when
  // the request would be accepted; the reason is shown as a tooltip.
  const denial = (user: User, action: PlatformAction) => platformActionDenial(me, user, action, all);
  const statusAction = (user: User): PlatformAction => ({ kind: user.disabled ? "reactivate" : "suspend" });
  // "Change platform role" is enabled when at least one other role is allowed.
  const roleDenial = (user: User) => {
    const reasons = ([null, "admin", "super_admin"] as const)
      .filter((next) => next !== (user.platformRole ?? null))
      .map((next) => denial(user, { kind: "set_role", next }));
    return reasons.every(Boolean) ? reasons[0] : null;
  };

  const actionsFor = (user: User) => {
    const editDenial = denial(user, { kind: "edit" });
    const statusDenial = denial(user, statusAction(user));
    const setRoleDenial = roleDenial(user);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.email}`} />}
        >
          <Ellipsis className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem disabled={!!editDenial} title={editDenial ?? undefined} onClick={() => setEditing(user)}>
            <PencilLine className="size-4" />
            Edit profile
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!!setRoleDenial}
            title={setRoleDenial ?? undefined}
            onClick={() => setRoleTarget(user)}
          >
            <ShieldCheck className="size-4" />
            Change platform role
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant={user.disabled ? "default" : "destructive"}
            disabled={!!statusDenial}
            title={statusDenial ?? undefined}
            onClick={() => setSuspendTarget(user)}
          >
            {user.disabled ? <UserRoundCheck className="size-4" /> : <UserRoundMinus className="size-4" />}
            {user.disabled ? "Reactivate account" : "Suspend account"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const columns: ListColumn<User>[] = [
    {
      id: "name",
      header: "User",
      required: true,
      sortable: true,
      cell: (user) => (
        <div className={cn("flex min-w-0 items-center gap-3", user.disabled && "opacity-60")}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-medium text-muted-foreground">
            {initialOf(user)}
          </span>
          <span className="min-w-0">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate font-medium">{user.name}</span>
              {user.id === me?.id ? <span className="shrink-0 text-xs text-muted-foreground">(you)</span> : null}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
        </div>
      ),
    },
    {
      id: "workspaceRole",
      header: "Workspace role",
      className: "hidden w-36 md:table-cell",
      cell: (user) => <span>{ROLE_LABEL[user.role]}</span>,
    },
    {
      id: "platformRole",
      header: "Platform role",
      className: "w-36",
      cell: (user) => <PlatformRoleBadge role={user.platformRole} />,
    },
    {
      id: "status",
      header: "Status",
      className: "w-32",
      cell: (user) => {
        const s = userStatus(user);
        return <StatusDot tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</StatusDot>;
      },
    },
    {
      id: "lastActive",
      header: "Last active",
      sortable: true,
      className: "hidden w-36 lg:table-cell",
      cell: (user) => (
        <span className="text-muted-foreground">{user.lastLoginAt ? formatRelative(user.lastLoginAt) : "Never"}</span>
      ),
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-12",
      cell: actionsFor,
    },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          title={
            <>
              Users <span className="ml-1 font-normal text-muted-foreground tabular-nums">{all.length}</span>
            </>
          }
          description="All accounts across workspaces. Suspending an account signs it out and blocks sign-in."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search name, email, position" />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" className={cn(filtered && "border-primary/50")} />}
                >
                  <ListFilter className="size-4" />
                  Filter
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Status</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
                      <DropdownMenuRadioItem value="all">All statuses</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="active">Active</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="invited">Invited</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="suspended">Suspended</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Platform role</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={platform} onValueChange={(v) => setPlatform(v as PlatformFilter)}>
                      <DropdownMenuRadioItem value="all">Everyone</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="admins">Administrators</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="none">Regular users</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <ExportButton onClick={exportCsv} />
              <RefreshButton
                label="Refresh users"
                spinning={users.loading}
                onClick={() => setRefreshKey((key) => key + 1)}
              />
            </>
          }
        />
        <ListTable
          columns={columns}
          rows={pageRows}
          rowKey={(user) => user.id}
          rowLabel={(user) => user.email}
          loading={users.loading && !users.data}
          error={users.error}
          onRetry={() => setRefreshKey((key) => key + 1)}
          density="compact"
          sort={sort}
          onSortChange={setSort}
          onRowClick={(user) => setDetailId(user.id)}
          pageSize={false}
          emptyTitle={search || filtered ? "No matching users" : "No users yet"}
          emptyDescription={search || filtered ? "Try another search or clear the filters." : undefined}
          footer={
            <ListPager page={currentPage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />
          }
        />
      </div>

      <UserDetailSheet
        user={detail}
        onOpenChange={(open) => !open && setDetailId(null)}
        onEdit={setEditing}
        onSuspend={setSuspendTarget}
        onChangeRole={setRoleTarget}
        denials={
          detail
            ? {
                edit: denial(detail, { kind: "edit" }),
                status: denial(detail, statusAction(detail)),
                role: roleDenial(detail),
              }
            : { edit: null, status: null, role: null }
        }
      />

      <EditUserDialog
        key={editing?.id ?? "none"}
        user={editing}
        pending={pending === "edit"}
        onOpenChange={(open) => !open && setEditing(null)}
        onSave={async (input) => {
          if (!editing) return;
          const ok = await run("edit", () => getApi().platform.updateUser(editing.id, input), "Profile updated");
          if (ok) setEditing(null);
        }}
      />

      <AlertDialog open={!!suspendTarget} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {suspendTarget?.disabled ? "Reactivate" : "Suspend"} {suspendTarget?.email}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {suspendTarget?.disabled
                ? "They will be able to sign in again with their existing role."
                : "They will be signed out and can't sign in until reactivated. Their documents are kept. This is recorded in the audit log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={suspendTarget?.disabled ? "default" : "destructive"}
              disabled={pending === "suspend"}
              onClick={async () => {
                if (!suspendTarget) return;
                const next = !suspendTarget.disabled;
                const ok = await run(
                  "suspend",
                  () => getApi().platform.setUserSuspended(suspendTarget.id, next),
                  next ? `${suspendTarget.email} suspended` : `${suspendTarget.email} reactivated`,
                );
                if (ok) setSuspendTarget(null);
              }}
            >
              {pending === "suspend" ? "Saving…" : suspendTarget?.disabled ? "Reactivate" : "Suspend"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PlatformRoleDialog
        key={roleTarget?.id ?? "none"}
        user={roleTarget}
        optionDenial={(next) => (roleTarget ? denial(roleTarget, { kind: "set_role", next }) : null)}
        pending={pending === "role"}
        onOpenChange={(open) => !open && setRoleTarget(null)}
        onSave={async (role) => {
          if (!roleTarget) return;
          const ok = await run(
            "role",
            () => getApi().platform.setPlatformRole(roleTarget.id, role),
            `${roleTarget.email}: platform role set to ${platformRoleLabel(role)}`,
          );
          if (ok) setRoleTarget(null);
        }}
      />
    </AppPageLayout>
  );
}

function UserDetailSheet({
  user,
  onOpenChange,
  onEdit,
  onSuspend,
  onChangeRole,
  denials,
}: {
  user: User | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (user: User) => void;
  onSuspend: (user: User) => void;
  onChangeRole: (user: User) => void;
  /** Reasons from lib/permissions; null = allowed. */
  denials: { edit: string | null; status: string | null; role: string | null };
}) {
  const reasons = [...new Set([denials.edit, denials.status, denials.role].filter(Boolean))];
  const status = user ? userStatus(user) : "active";
  const rows: [string, React.ReactNode][] = user
    ? [
        ["Email", user.email],
        ["Position", user.position || "—"],
        ["Workspace", "SmartOCR Demo workspace"],
        ["Workspace role", ROLE_LABEL[user.role]],
        ["Platform role", <PlatformRoleBadge key="role" role={user.platformRole} />],
        ["Status", <StatusDot key="status" tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusDot>],
        ["Last active", user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never signed in"],
        ["User ID", <code key="id" className="font-mono text-xs">{user.id}</code>],
      ]
    : [];
  return (
    <Sheet open={!!user} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{user?.name}</SheetTitle>
          <SheetDescription>Account details. Passwords and document contents are never shown here.</SheetDescription>
        </SheetHeader>
        {user ? (
          <div className="flex flex-col gap-6 px-4 pb-4">
            <dl className="divide-y rounded-lg border text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate text-right">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!!denials.edit} onClick={() => onEdit(user)}>
                <PencilLine className="size-4" />
                Edit profile
              </Button>
              <Button variant="outline" disabled={!!denials.role} onClick={() => onChangeRole(user)}>
                <ShieldCheck className="size-4" />
                Platform role
              </Button>
              <Button
                variant={user.disabled ? "outline" : "destructive"}
                disabled={!!denials.status}
                onClick={() => onSuspend(user)}
              >
                {user.disabled ? "Reactivate" : "Suspend"}
              </Button>
            </div>
            {reasons.length ? (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EditUserDialog({
  user,
  pending,
  onOpenChange,
  onSave,
}: {
  user: User | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: { name: string; position?: string }) => void;
}) {
  const [name, setName] = React.useState(user?.name ?? "");
  const [position, setPosition] = React.useState(user?.position ?? "");
  const [touched, setTouched] = React.useState(false);
  const nameError = !name.trim() ? "Name is required." : name.trim().length > 80 ? "Use 80 characters or fewer." : null;

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (!nameError) onSave({ name, position });
          }}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>{user?.email} — email changes need the user to verify, so they aren&apos;t editable here.</DialogDescription>
          </DialogHeader>
          <Field data-invalid={touched && !!nameError}>
            <FieldLabel htmlFor="admin-user-name">Name</FieldLabel>
            <Input
              id="admin-user-name"
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.currentTarget.value)}
              aria-invalid={touched && !!nameError}
              autoFocus
            />
            {touched && nameError ? <FieldError>{nameError}</FieldError> : null}
          </Field>
          <Field>
            <FieldLabel htmlFor="admin-user-position">Position</FieldLabel>
            <Input
              id="admin-user-position"
              value={position}
              maxLength={80}
              onChange={(event) => setPosition(event.currentTarget.value)}
            />
            <FieldDescription>Optional.</FieldDescription>
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const ROLE_OPTIONS: { value: "none" | PlatformRole; label: string; description: string }[] = [
  { value: "none", label: platformRoleLabel(null), description: "No access to the admin portal." },
  { value: "admin", label: platformRoleLabel("admin"), description: "Uses the admin portal. Can't manage other administrators." },
  { value: "super_admin", label: platformRoleLabel("super_admin"), description: "Full portal access, including platform roles." },
];

function PlatformRoleDialog({
  user,
  optionDenial,
  pending,
  onOpenChange,
  onSave,
}: {
  user: User | null;
  optionDenial: (next: PlatformRole | null) => string | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (role: PlatformRole | null) => void;
}) {
  const [value, setValue] = React.useState<"none" | PlatformRole>(user?.platformRole ?? "none");
  const unchanged = value === (user?.platformRole ?? "none");
  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Platform role</DialogTitle>
          <DialogDescription>
            {user?.email}. Platform roles are separate from workspace roles — a workspace owner is not an administrator.
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="platform-role">Role</FieldLabel>
          <Select value={value} onValueChange={(v) => v && setValue(v as typeof value)}>
            <SelectTrigger id="platform-role" className="w-full">
              <SelectValue>{(v: string) => ROLE_OPTIONS.find((o) => o.value === v)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ROLE_OPTIONS.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  disabled={
                    option.value !== (user?.platformRole ?? "none") &&
                    !!optionDenial(option.value === "none" ? null : option.value)
                  }
                >
                  <span className="flex flex-col">
                    <span>{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.description}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>The change is recorded in the audit log.</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={pending || unchanged} onClick={() => onSave(value === "none" ? null : value)}>
            {pending ? "Saving…" : "Save role"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
