"use client";

import * as React from "react";
import { toast } from "sonner";
import { createColumnHelper } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, UserRoundMinusIcon, UserRoundCheckIcon } from "@hugeicons/core-free-icons";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useApiMutation, useMockQuery } from "@/lib/api/api-client";
import { formatRelative } from "@/lib/formatters";
import type { User, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * User Management (Administration module, ERPNext-style list view):
 * invite users, change roles, enable/disable and remove accounts.
 * Every mutation is written to the Audit Log by the mock service.
 */

const ROLES: UserRole[] = ["owner", "member", "viewer"];

const ROLE_BADGE: Record<UserRole, string> = {
  owner: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  member: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  viewer: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
};

function initialsOf(user: User): string {
  return user.name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "U";
}

const columnHelper = createColumnHelper<User>();

export function UsersPage() {
  const [refreshKey, setRefreshKey] = React.useState(0);
  const usersQuery = useMockQuery(() => getApi().admin.listUsers(), [refreshKey]);
  const { pending, run } = useApiMutation();

  const [roleFilter, setRoleFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [removeTarget, setRemoveTarget] = React.useState<User | null>(null);

  // Invite form state
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<UserRole>("member");
  const [position, setPosition] = React.useState("");
  const [formError, setFormError] = React.useState<string | undefined>(undefined);

  const rows = React.useMemo(() => {
    let list = [...(usersQuery.data ?? [])];
    if (roleFilter !== "all") list = list.filter((u) => u.role === roleFilter);
    if (statusFilter !== "all") {
      list = list.filter((u) => (statusFilter === "disabled" ? u.disabled : !u.disabled));
    }
    return list;
  }, [usersQuery.data, roleFilter, statusFilter]);

  const activeFilterCount =
    (roleFilter !== "all" ? 1 : 0) + (statusFilter !== "all" ? 1 : 0);

  const invite = async () => {
    if (!name.trim() || !email.trim()) {
      setFormError("Name and email are both required.");
      return;
    }
    const created = await run(() =>
      getApi().admin.inviteUser({
        name,
        email,
        role,
        position: position.trim() || undefined,
      }),
    );
    if (created) {
      toast.success(`Invitation created for ${created.email} (demo)`);
      setInviteOpen(false);
      setName("");
      setEmail("");
      setPosition("");
      setRole("member");
      setFormError(undefined);
    }
  };

  const changeRole = async (user: User, next: UserRole) => {
    const ok = await run(() => getApi().admin.updateRole(user.id, next));
    if (ok !== undefined) toast.success(`${user.name} is now ${next}`);
  };

  const toggleDisabled = async (user: User) => {
    const ok = await run(() => getApi().admin.setDisabled(user.id, !user.disabled));
    if (ok !== undefined) {
      toast.success(`${user.name} ${user.disabled ? "enabled" : "disabled"}`);
    }
  };

  const remove = async () => {
    if (!removeTarget) return;
    const ok = await run(() => getApi().admin.removeUser(removeTarget.id));
    if (ok !== undefined) {
      toast.success(`${removeTarget.name} removed from the workspace`);
      setRemoveTarget(null);
    }
  };

  const columns = React.useMemo<DataTableColumns<User>>(
    () => [
      columnHelper.accessor("name", {
        header: "User",
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-xs font-medium text-sidebar-primary-foreground">
              {initialsOf(row.original)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">
                {row.original.name}
                {row.original.disabled ? (
                  <span className="ml-2 text-xs text-muted-foreground">· disabled</span>
                ) : null}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {row.original.email}
              </span>
            </span>
          </div>
        ),
        meta: { headerName: "User" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.position ?? "", {
        id: "position",
        header: "Position",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.position ?? "—"}</span>
        ),
        meta: { headerName: "Position", headerClassName: "hidden md:table-cell", cellClassName: "hidden md:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("role", {
        header: "Role",
        cell: ({ row }) => (
          <Badge variant="outline" className={cn("border-transparent font-normal capitalize", ROLE_BADGE[row.original.role])}>
            {row.original.role}
          </Badge>
        ),
        meta: { headerName: "Role" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.lastLoginAt ?? "", {
        id: "lastLoginAt",
        header: "Last login",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs">
            {row.original.lastLoginAt ? formatRelative(row.original.lastLoginAt) : "Never"}
          </span>
        ),
        meta: { searchable: false, headerName: "Last login", headerClassName: "hidden lg:table-cell", cellClassName: "hidden lg:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => (row.disabled ? "disabled" : "enabled"), {
        id: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={cn(
              "border-transparent font-normal",
              row.original.disabled
                ? "bg-red-500/15 text-red-700 dark:text-red-300"
                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
            )}
          >
            {row.original.disabled ? "Disabled" : "Enabled"}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Status" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "Actions",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => {
          const user = row.original;
          return (
            <div className="flex flex-wrap justify-end items-center gap-1">
              <Select
                value={user.role}
                onValueChange={(v) => v && void changeRole(user, v as UserRole)}
                disabled={pending}
              >
                <SelectTrigger className="h-7 w-[110px] text-xs" aria-label={`Change role for ${user.name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r} className="capitalize">
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => void toggleDisabled(user)}
              >
                <HugeiconsIcon
                  icon={user.disabled ? UserRoundCheckIcon : UserRoundMinusIcon}
                  strokeWidth={2}
                  className="size-3.5"
                />
                {user.disabled ? "Enable" : "Disable"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-700 dark:text-red-300"
                disabled={pending || user.role === "owner"}
                onClick={() => setRemoveTarget(user)}
              >
                Remove
              </Button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending],
  );

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-4">
          <h1 className="text-lg font-semibold">User Management</h1>
          <p className="text-sm text-muted-foreground">
            Workspace members, roles and account status — invite, change roles, disable or remove users.
          </p>
        </div>
        <DataTable<User>
          data={rows}
          columns={columns}
          loading={usersQuery.loading}
          error={usersQuery.error}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          toolbarActions={
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4" />
              New User
            </Button>
          }
          searchPlaceholder="Search users by name, email or position…"
          filters={
            <>
              <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v ?? "all")}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Filter by role">
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r} className="capitalize">
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Filter by status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="enabled">Enabled</SelectItem>
                  <SelectItem value="disabled">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </>
          }
          activeFilterCount={activeFilterCount}
          onFiltersReset={() => {
            setRoleFilter("all");
            setStatusFilter("all");
          }}
          density="compact"
          rowId={(user) => user.id}
          emptyTitle="No users match the filters"
          emptyDescription="Try clearing the role/status filters or invite a new user."
        />
      </div>

      {/* Invite dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New User</DialogTitle>
            <DialogDescription>
              Invites a demo member to the workspace. No email is sent and no password is
              handled in this demo.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field>
              <FieldLabel htmlFor="invite-name">Full name</FieldLabel>
              <Input
                id="invite-name"
                value={name}
                placeholder="e.g. Lim Ratana"
                onChange={(e) => {
                  setName(e.currentTarget.value);
                  setFormError(undefined);
                }}
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-email">Email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                value={email}
                placeholder="e.g. ratana@smartocr.local"
                onChange={(e) => {
                  setEmail(e.currentTarget.value);
                  setFormError(undefined);
                }}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="invite-role">Role</FieldLabel>
                <Select value={role} onValueChange={(v) => v && setRole(v as UserRole)}>
                  <SelectTrigger id="invite-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r} className="capitalize">
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="invite-position">Position (optional)</FieldLabel>
                <Input
                  id="invite-position"
                  value={position}
                  placeholder="e.g. Finance Officer"
                  onChange={(e) => setPosition(e.currentTarget.value)}
                />
              </Field>
            </div>
            {formError ? <FieldError>{formError}</FieldError> : null}
            <FieldDescription>The action is recorded in the Audit Log.</FieldDescription>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void invite()} disabled={pending}>
              {pending ? "Creating…" : "Create user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove confirmation */}
      <AlertDialog open={!!removeTarget} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{removeTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget?.email} loses access to the workspace. Disable the account
              instead to keep the audit history attached. This is recorded in the Audit Log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>Remove user</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  );
}
