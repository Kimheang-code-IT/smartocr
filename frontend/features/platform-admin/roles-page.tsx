"use client";

import Link from "next/link";

import { PlatformRoleBadge } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PermissionMark, WorkspaceRoles } from "@/features/admin/workspace-roles";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import type { PlatformRole } from "@/lib/types";

/**
 * Mirrors lib/permissions.ts (platformActionDenial) — keep both in sync;
 * the permissions unit tests cover each row.
 */
const CAPABILITIES: { label: string; admin: boolean; super: boolean }[] = [
  { label: "Open the admin portal and view platform data", admin: true, super: true },
  { label: "Edit regular users' profiles", admin: true, super: true },
  { label: "Suspend or reactivate regular users", admin: true, super: true },
  { label: "Edit, suspend or reactivate other administrators", admin: false, super: true },
  { label: "Grant, change or remove platform roles", admin: false, super: true },
  { label: "Edit workspace role templates", admin: true, super: true },
];

function PlatformRoles() {
  const version = useDataVersion();
  const users = useMockQuery(() => getApi().platform.listUsers(), [version]);
  const holders = (role: PlatformRole) => (users.data ?? []).filter((u) => u.platformRole === role);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        {(
          [
            ["super_admin", "Full control, including other administrators."],
            ["admin", "Manages regular users and workspace roles."],
          ] as const
        ).map(([role, summary]) => (
          <section key={role} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <PlatformRoleBadge role={role} />
              <span className="text-xs text-muted-foreground tabular-nums">
                {users.data ? `${holders(role).length} user${holders(role).length === 1 ? "" : "s"}` : "—"}
              </span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{summary}</p>
            {users.error ? (
              <p className="mt-3 text-sm text-destructive">{users.error}</p>
            ) : (
              <ul className="mt-3 space-y-2 border-t pt-3 text-sm">
                {holders(role).map((u) => (
                  <li key={u.id} className="flex flex-wrap justify-between gap-x-3">
                    <span className="truncate font-medium">{u.name}</span>
                    <span className="truncate text-muted-foreground">{u.email}</span>
                  </li>
                ))}
                {users.data && holders(role).length === 0 ? (
                  <li className="text-muted-foreground">No one has this role yet.</li>
                ) : null}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium">
                What they can do
              </th>
              <th scope="col" className="w-20 px-2 py-2.5 text-center font-medium sm:w-32">
                Super admin
              </th>
              <th scope="col" className="w-16 px-2 py-2.5 text-center font-medium sm:w-32">
                Admin
              </th>
            </tr>
          </thead>
          <tbody>
            {CAPABILITIES.map((cap) => (
              <tr key={cap.label} className="border-t">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  {cap.label}
                </th>
                <td className="px-2 py-3">
                  <PermissionMark on={cap.super} />
                </td>
                <td className="px-2 py-3">
                  <PermissionMark on={cap.admin} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">
        Super admins assign these roles on the{" "}
        <Link href={ROUTES.adminUsers} className="text-foreground underline underline-offset-2">
          Users
        </Link>{" "}
        page. The last super admin can&apos;t be demoted or suspended.
      </p>
    </div>
  );
}

/** /admin/roles — workspace role templates and platform (admin portal) roles. */
export function AdminRolesPage() {
  return (
    <AppPageLayout>
      <Tabs defaultValue="workspace" className="gap-4">
        <PageHeader
          className="pb-0"
          title="Roles & Permissions"
          description="Control what people can do in workspaces and in this admin portal."
          actions={
            <TabsList>
              <TabsTrigger value="workspace">Workspace roles</TabsTrigger>
              <TabsTrigger value="platform">Platform roles</TabsTrigger>
            </TabsList>
          }
        />
        <TabsContent value="workspace">
          <WorkspaceRoles />
        </TabsContent>
        <TabsContent value="platform">
          <PlatformRoles />
        </TabsContent>
      </Tabs>
    </AppPageLayout>
  );
}
