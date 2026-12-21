"use client";

import * as React from "react";
import { toast } from "sonner";

import { createColumnHelper } from "@tanstack/react-table";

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
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { getApi, useApiMutation, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import type { PermissionAction, RoleDefinition } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Roles & Permissions (Administration module, ERPNext-style):
 * a role list plus a per-role permission matrix (doctype × action).
 * System roles (Owner / Member / Viewer) are read-only in the demo.
 */

const ACTIONS: PermissionAction[] = [
  "view",
  "create",
  "edit",
  "delete",
  "submit",
  "cancel",
  "archive",
];

const ACTION_LABEL: Record<PermissionAction, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  submit: "Submit",
  cancel: "Cancel",
  archive: "Archive",
};

const columnHelper = createColumnHelper<RoleDefinition>();

/**
 * Workspace role templates (Owner/Member/Viewer + custom). Rendered inside
 * the admin portal under a platform-roles section passed as `intro`.
 */
export function RolesPage({ intro }: { intro?: React.ReactNode } = {}) {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const rolesQuery = useMockQuery(() => getApi().admin.listRoles(), [version, refreshKey]);
  const usersQuery = useMockQuery(() => getApi().admin.listUsers(), [version]);
  const { pending, run } = useApiMutation();

  const [editing, setEditing] = React.useState<RoleDefinition | null>(null);
  const [draft, setDraft] = React.useState<RoleDefinition["permissions"]>([]);

  const users = usersQuery.data ?? [];
  const userCountFor = (roleName: string) =>
    users.filter((u) => u.role.toLowerCase() === roleName.toLowerCase()).length;

  const openMatrix = (role: RoleDefinition) => {
    setEditing(role);
    setDraft(role.permissions.map((p) => ({ ...p })));
  };

  const toggle = (doctype: string, action: PermissionAction) => {
    setDraft((prev) => {
      const next = prev.map((p) => ({ ...p }));
      const node = next.find((p) => p.doctype === doctype);
      if (!node) return [...next, { role: editing?.name ?? "", doctype, actions: [action] }];
      node.actions = node.actions.includes(action)
        ? node.actions.filter((a) => a !== action)
        : [...node.actions, action];
      return next.filter((p) => p.actions.length > 0);
    });
  };

  const save = async () => {
    if (!editing) return;
    const saved = await run(() =>
      getApi().admin.updateRolePermissions(editing.id, draft),
    );
    if (saved) {
      toast.success(`Permissions saved for "${saved.name}"`);
      setEditing(null);
    }
  };

  const doctypes = React.useMemo(
    () => [...new Set((editing?.permissions ?? []).map((p) => p.doctype))],
    [editing],
  );

  const columns = React.useMemo<DataTableColumns<RoleDefinition>>(
    () => [
      columnHelper.accessor("name", {
        header: "Role",
        cell: ({ row }) => (
          <div className="min-w-0">
            <span className="flex items-center gap-2 font-medium">
              {row.original.name}
              {row.original.system ? (
                <Badge variant="outline" className="border-transparent bg-slate-500/15 font-normal text-slate-700 dark:text-slate-300">
                  System
                </Badge>
              ) : null}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {row.original.description}
            </span>
          </div>
        ),
        meta: { headerName: "Role" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.permissions.length, {
        id: "nodes",
        header: "Doctypes",
        cell: ({ row }) => <span className="text-xs">{row.original.permissions.length}</span>,
        meta: { searchable: false, headerName: "Doctypes" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.permissions.reduce((n, p) => n + p.actions.length, 0), {
        id: "permissions",
        header: "Permissions",
        cell: ({ row }) => {
          const count = row.original.permissions.reduce((n, p) => n + p.actions.length, 0);
          return (
            <span className="text-xs">
              {count}
              {row.original.system ? (
                <span className="ml-2 text-muted-foreground">· read-only</span>
              ) : null}
            </span>
          );
        },
        meta: { searchable: false, headerName: "Permissions" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => userCountFor(row.name), {
        id: "users",
        header: "Users",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{userCountFor(row.original.name)}</span>
        ),
        meta: { searchable: false, headerName: "Users" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "Actions",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => openMatrix(row.original)}
            >
              Edit permissions
            </Button>
          </div>
        ),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [users],
  );

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          title="Roles & permissions"
          description="Platform roles control the admin portal; workspace roles control what members can do inside a workspace."
        />
        {intro}
        <h2 className="pt-2 pb-3 text-sm font-semibold">
          Workspace roles
          <span className="ml-2 font-normal text-muted-foreground">
            Doctype permission matrix per role. System roles are read-only.
          </span>
        </h2>
        <DataTable<RoleDefinition>
          data={rolesQuery.data ?? []}
          columns={columns}
          loading={rolesQuery.loading}
          error={rolesQuery.error}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          density="compact"
          rowId={(role) => role.id}
          emptyTitle="No roles defined"
          emptyDescription="Role definitions seed from the demo fixtures."
        />
      </div>

      {/* Permission matrix dialog */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Permissions — {editing?.name}</DialogTitle>
            <DialogDescription>
              {editing?.system
                ? "System roles are read-only in the demo."
                : "Check the actions each doctype grants to this role. Save writes an Audit Log entry."}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/60">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Doctype</th>
                  {ACTIONS.map((action) => (
                    <th key={action} className="px-2 py-2 text-center font-medium">
                      <span className="text-xs">{ACTION_LABEL[action]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {doctypes.map((doctype) => (
                  <tr key={doctype} className="border-t">
                    <td className="px-3 py-2 font-medium">{doctype}</td>
                    {ACTIONS.map((action) => {
                      const checked = draft
                        .find((p) => p.doctype === doctype)
                        ?.actions.includes(action);
                      return (
                        <td key={action} className="px-2 py-2 text-center">
                          <Checkbox
                            checked={checked}
                            disabled={editing?.system || pending}
                            onCheckedChange={() => toggle(doctype, action)}
                            aria-label={`${ACTION_LABEL[action]} on ${doctype}`}
                            className={cn(checked && "data-[state=checked]:bg-primary")}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Close
            </Button>
            {editing?.system ? null : (
              <Button onClick={() => void save()} disabled={pending}>
                {pending ? "Saving…" : "Save permissions"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppPageLayout>
  );
}
