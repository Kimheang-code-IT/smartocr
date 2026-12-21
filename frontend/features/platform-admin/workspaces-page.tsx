"use client";

import * as React from "react";

import { MissingApiNotice } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ListTable,
  LogSearch,
  RefreshButton,
  StackedCell,
  StatusDot,
  type ListColumn,
} from "@/components/shared/list-table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { formatBytes, formatDate } from "@/lib/formatters";
import type { PlatformWorkspace } from "@/lib/types";

/** /admin/workspaces — the demo has one workspace; tenancy needs the backend. */
export function AdminWorkspacesPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const query = useMockQuery(() => getApi().platform.listWorkspaces(), [version, refreshKey]);
  const [search, setSearch] = React.useState("");
  const [openId, setOpenId] = React.useState<string | null>(null);

  const needle = search.trim().toLowerCase();
  const rows = (query.data ?? []).filter(
    (w) =>
      !needle ||
      w.name.toLowerCase().includes(needle) ||
      w.owners.some((o) => o.email.toLowerCase().includes(needle) || o.name.toLowerCase().includes(needle)),
  );
  const open = (query.data ?? []).find((w) => w.id === openId) ?? null;

  const columns: ListColumn<PlatformWorkspace>[] = [
    {
      id: "name",
      header: "Workspace",
      required: true,
      cell: (w) => <StackedCell primary={w.name} secondary={`Created ${formatDate(w.createdAt)}`} />,
    },
    {
      id: "owners",
      header: "Owners",
      className: "hidden md:table-cell",
      cell: (w) => (
        <StackedCell
          primary={w.owners[0]?.email ?? "—"}
          secondary={w.owners.length > 1 ? `+${w.owners.length - 1} more` : undefined}
        />
      ),
    },
    { id: "members", header: "Members", className: "w-24", cell: (w) => <span className="tabular-nums">{w.memberCount}</span> },
    {
      id: "usage",
      header: "Documents",
      className: "hidden w-40 lg:table-cell",
      cell: (w) => <StackedCell primary={`${w.documents} files`} secondary={formatBytes(w.storageBytes)} />,
    },
    { id: "plan", header: "Plan", className: "w-32", cell: (w) => w.plan },
    {
      id: "status",
      header: "Status",
      className: "w-28",
      cell: (w) => <StatusDot tone={w.status === "active" ? "success" : "danger"}>{w.status === "active" ? "Active" : "Suspended"}</StatusDot>,
    },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <PageHeader
          className="pb-0"
          title="Workspaces"
          description="Organizations using SmartOCR, their owners and usage."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search workspace or owner" />
              <RefreshButton label="Refresh workspaces" spinning={query.loading} onClick={() => setRefreshKey((k) => k + 1)} />
            </>
          }
        />
        <MissingApiNotice
          title="Single-workspace demo"
          description="The mock store has exactly one workspace, so creating, suspending or transferring workspaces is not available. Multi-tenant data and cross-workspace isolation must come from the backend."
          endpoints={[
            "GET /api/v1/admin/workspaces",
            "PATCH /api/v1/admin/workspaces/{id}",
            "POST /api/v1/admin/workspaces/{id}/suspend",
          ]}
        />
        <ListTable
          columns={columns}
          rows={rows}
          rowKey={(w) => w.id}
          rowLabel={(w) => w.name}
          loading={query.loading && !query.data}
          error={query.error}
          onRetry={() => setRefreshKey((k) => k + 1)}
          density="compact"
          onRowClick={(w) => setOpenId(w.id)}
          emptyTitle={search ? "No matching workspaces" : "No workspaces"}
        />
      </div>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{open?.name}</SheetTitle>
            <SheetDescription>Workspace details. Document contents are not visible to administrators here.</SheetDescription>
          </SheetHeader>
          {open ? (
            <div className="space-y-5 px-4 pb-4 text-sm">
              <dl className="divide-y rounded-lg border">
                {[
                  ["Workspace ID", <code key="id" className="font-mono text-xs">{open.id}</code>],
                  ["Plan", open.plan],
                  ["Members", open.memberCount],
                  ["Documents", open.documents],
                  ["Storage", formatBytes(open.storageBytes)],
                  ["OCR jobs", open.ocrJobs],
                  ["Created", formatDate(open.createdAt)],
                ].map(([label, value]) => (
                  <div key={String(label)} className="flex justify-between gap-4 px-3 py-2.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right">{value}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <h3 className="mb-2 font-medium">Owners</h3>
                <ul className="divide-y rounded-lg border">
                  {open.owners.map((o) => (
                    <li key={o.id} className="px-3 py-2">
                      <p>{o.name}</p>
                      <p className="text-xs text-muted-foreground">{o.email}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </AppPageLayout>
  );
}
