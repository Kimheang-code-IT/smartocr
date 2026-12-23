"use client";

import * as React from "react";
import { Check, Eye, Minus, PencilLine } from "lucide-react";
import { toast } from "sonner";

import { ListTable, StackedCell, type ListColumn } from "@/components/shared/list-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getApi, useApiMutation, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import type { PermissionAction, RoleDefinition } from "@/lib/types";

const ACTIONS: { id: PermissionAction; label: string }[] = [
  { id: "view", label: "View" },
  { id: "create", label: "Create" },
  { id: "edit", label: "Edit" },
  { id: "delete", label: "Delete" },
  { id: "submit", label: "Submit" },
  { id: "cancel", label: "Cancel" },
  { id: "archive", label: "Archive" },
];

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Order-independent form of a permission list, for the unsaved-changes check. */
const fingerprint = (permissions: RoleDefinition["permissions"]) =>
  permissions
    .flatMap((p) => p.actions.map((action) => `${p.doctype}:${action}`))
    .sort()
    .join("|");

/**
 * Workspace role templates (Owner/Member/Viewer + custom) with a permission
 * matrix per role. System roles are read-only.
 */
export function WorkspaceRoles() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const roles = useMockQuery(() => getApi().admin.listRoles(), [version, refreshKey]);
  const users = useMockQuery(() => getApi().admin.listUsers(), [version]);
  const [openRole, setOpenRole] = React.useState<RoleDefinition | null>(null);

  const memberCount = (role: RoleDefinition) =>
    users.data?.filter((u) => u.role.toLowerCase() === role.name.toLowerCase()).length ?? "—";

  const columns: ListColumn<RoleDefinition>[] = [
    {
      id: "name",
      header: "Role",
      required: true,
      // Takes the leftover width and truncates, so the action stays on screen.
      className: "max-w-0",
      cell: (role) => (
        <StackedCell
          primary={
            <span className="flex items-center gap-2 font-medium">
              {role.name}
              {role.system ? (
                <Badge variant="secondary" className="font-normal">
                  System
                </Badge>
              ) : null}
            </span>
          }
          secondary={role.description}
        />
      ),
    },
    {
      id: "access",
      header: "Access",
      className: "hidden w-56 md:table-cell",
      cell: (role) => {
        const areas = role.permissions.filter((p) => p.actions.length > 0);
        const total = areas.reduce((sum, p) => sum + p.actions.length, 0);
        return (
          <span className="text-muted-foreground">
            {plural(total, "permission")} in {plural(areas.length, "area")}
          </span>
        );
      },
    },
    {
      id: "members",
      header: "Members",
      className: "hidden w-28 sm:table-cell",
      cell: (role) => <span className="tabular-nums">{memberCount(role)}</span>,
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-28",
      cell: (role) => (
        <Button
          size="sm"
          variant="outline"
          aria-label={`${role.system ? "View" : "Edit"} ${role.name} permissions`}
          onClick={() => setOpenRole(role)}
        >
          {role.system ? <Eye className="size-3.5" /> : <PencilLine className="size-3.5" />}
          {role.system ? "View" : "Edit"}
        </Button>
      ),
    },
  ];

  return (
    <>
      <ListTable
        columns={columns}
        rows={roles.data ?? []}
        rowKey={(role) => role.id}
        rowLabel={(role) => role.name}
        loading={roles.loading}
        error={roles.error}
        onRetry={() => setRefreshKey((k) => k + 1)}
        density="compact"
        onRowClick={setOpenRole}
        emptyTitle="No roles defined"
        emptyDescription="Workspace roles will be listed here."
      />
      {openRole ? <PermissionsDialog key={openRole.id} role={openRole} onClose={() => setOpenRole(null)} /> : null}
    </>
  );
}

function PermissionsDialog({ role, onClose }: { role: RoleDefinition; onClose: () => void }) {
  const { pending, error, run } = useApiMutation();
  const [draft, setDraft] = React.useState(role.permissions);
  const dirty = fingerprint(draft) !== fingerprint(role.permissions);

  const allowed = (doctype: string, action: PermissionAction) =>
    !!draft.find((p) => p.doctype === doctype)?.actions.includes(action);

  const toggle = (doctype: string, action: PermissionAction) =>
    setDraft((prev) =>
      prev.map((p) =>
        p.doctype !== doctype
          ? p
          : {
              ...p,
              actions: p.actions.includes(action)
                ? p.actions.filter((a) => a !== action)
                : [...p.actions, action],
            },
      ),
    );

  const save = async () => {
    const saved = await run(() =>
      getApi().admin.updateRolePermissions(
        role.id,
        draft.filter((p) => p.actions.length > 0),
      ),
    );
    if (saved) {
      toast.success(`Permissions saved for ${saved.name}`);
      onClose();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{role.name} permissions</DialogTitle>
          <DialogDescription>
            {role.system
              ? "This is a system role, so its permissions can't be changed."
              : "Choose what people with this role can do. Changes are recorded in the audit log."}
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Area
                </th>
                {ACTIONS.map((action) => (
                  <th key={action.id} scope="col" className="w-16 px-1 py-2 text-center font-medium">
                    {action.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {role.permissions.map(({ doctype }) => (
                <tr key={doctype} className="border-t">
                  <th scope="row" className="px-3 py-2.5 text-left font-medium whitespace-nowrap">
                    {doctype}
                  </th>
                  {ACTIONS.map((action) => {
                    const on = allowed(doctype, action.id);
                    return (
                      <td key={action.id} className="px-1 py-2.5 text-center">
                        {role.system ? (
                          <PermissionMark on={on} />
                        ) : (
                          <Checkbox
                            className="mx-auto"
                            checked={on}
                            disabled={pending}
                            onCheckedChange={() => toggle(doctype, action.id)}
                            aria-label={`${action.label} on ${doctype}`}
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={onClose}>
            {role.system ? "Close" : "Cancel"}
          </Button>
          {role.system ? null : (
            <Button onClick={() => void save()} disabled={!dirty || pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Read-only yes/no mark for permission tables. */
export function PermissionMark({ on }: { on: boolean }) {
  return on ? (
    <Check role="img" className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" aria-label="Allowed" />
  ) : (
    <Minus role="img" className="mx-auto size-4 text-muted-foreground/50" aria-label="Not allowed" />
  );
}
