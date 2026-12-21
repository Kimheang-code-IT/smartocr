"use client";

import Link from "next/link";
import { Check, Minus } from "lucide-react";

import { PlatformRoleBadge } from "@/components/admin/admin-ui";
import { RolesPage } from "@/features/admin/roles-page";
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

function Mark({ on }: { on: boolean }) {
  return on ? (
    <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" aria-label="Allowed" />
  ) : (
    <Minus className="mx-auto size-4 text-muted-foreground" aria-label="Not allowed" />
  );
}

function PlatformRolesSection() {
  const version = useDataVersion();
  const users = useMockQuery(() => getApi().platform.listUsers(), [version]);
  const holders = (role: PlatformRole) => (users.data ?? []).filter((u) => u.platformRole === role);

  return (
    <section className="mb-6 rounded-xl border bg-card" aria-labelledby="platform-roles-title">
      <div className="border-b px-4 py-3">
        <h2 id="platform-roles-title" className="text-sm font-semibold">
          Platform roles
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Granted per user on the{" "}
          <Link href={ROUTES.adminUsers} className="underline underline-offset-2">
            Users
          </Link>{" "}
          page by a super admin. Workspace owners don&apos;t get these automatically. The last super admin
          can&apos;t be demoted or suspended.
        </p>
      </div>
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Capability</th>
                <th className="w-28 px-3 py-2 text-center font-medium">Admin</th>
                <th className="w-28 px-3 py-2 text-center font-medium">Super admin</th>
              </tr>
            </thead>
            <tbody>
              {CAPABILITIES.map((cap) => (
                <tr key={cap.label} className="border-t">
                  <td className="px-3 py-2">{cap.label}</td>
                  <td className="px-3 py-2">
                    <Mark on={cap.admin} />
                  </td>
                  <td className="px-3 py-2">
                    <Mark on={cap.super} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3">
          {(["super_admin", "admin"] as const).map((role) => (
            <div key={role} className="rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <PlatformRoleBadge role={role} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {users.loading && !users.data ? "…" : `${holders(role).length} user${holders(role).length === 1 ? "" : "s"}`}
                </span>
              </div>
              {users.error ? (
                <p className="mt-2 text-xs text-destructive">{users.error}</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {holders(role).map((u) => (
                    <li key={u.id} className="flex justify-between gap-2">
                      <span className="truncate">{u.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{u.email}</span>
                    </li>
                  ))}
                  {users.data && holders(role).length === 0 ? (
                    <li className="text-xs text-muted-foreground">Nobody has this role.</li>
                  ) : null}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function AdminRolesPage() {
  return <RolesPage intro={<PlatformRolesSection />} />;
}
