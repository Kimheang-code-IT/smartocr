"use client";

import * as React from "react";
import { CreditCard, ReceiptText } from "lucide-react";

import { MissingApiNotice, StatTile } from "@/components/admin/admin-ui";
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
import { EmptyState } from "@/components/shared/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { formatDate } from "@/lib/formatters";
import type { PlatformWorkspace } from "@/lib/types";

/**
 * /admin/subscriptions — one row per workspace from the platform service.
 * There is no billing system, so the only true facts are "plan: Demo (free)"
 * and "no charges"; renewal dates and amounts are not invented.
 */
export function AdminSubscriptionsPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const query = useMockQuery(() => getApi().platform.listWorkspaces(), [version, refreshKey]);
  const [search, setSearch] = React.useState("");
  const needle = search.trim().toLowerCase();
  const rows = (query.data ?? []).filter((w) => !needle || w.name.toLowerCase().includes(needle));
  const total = query.data?.length ?? 0;

  const columns: ListColumn<PlatformWorkspace>[] = [
    {
      id: "workspace",
      header: "Workspace",
      required: true,
      cell: (w) => <StackedCell primary={w.name} secondary={w.owners[0]?.email} />,
    },
    { id: "plan", header: "Plan", className: "w-36", cell: (w) => w.plan },
    {
      id: "status",
      header: "Status",
      className: "w-28",
      cell: () => <StatusDot tone="success">Active</StatusDot>,
    },
    { id: "started", header: "Started", className: "hidden w-36 md:table-cell", cell: (w) => formatDate(w.createdAt) },
    {
      id: "renews",
      header: "Renews",
      className: "hidden w-36 lg:table-cell",
      cell: () => <span className="text-muted-foreground">No billing cycle</span>,
    },
    { id: "amount", header: "Amount", align: "right", className: "w-28", cell: () => "$0.00" },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <PageHeader
          className="pb-0"
          title="Subscriptions"
          description="Which plan each workspace is on."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search workspaces" />
              <RefreshButton label="Refresh subscriptions" spinning={query.loading} onClick={() => setRefreshKey((k) => k + 1)} />
            </>
          }
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Active subscriptions" value={query.data ? total : "…"} hint="All on the free demo plan" />
          <StatTile label="Paid subscriptions" value={query.data ? 0 : "…"} hint="Pricing not decided" />
          <StatTile label="MRR" value={null} hint="Payment provider not connected" />
          <StatTile label="Churn" value={null} hint="Needs billing history" />
        </div>
        <ListTable
          columns={columns}
          rows={rows}
          rowKey={(w) => w.id}
          rowLabel={(w) => w.name}
          loading={query.loading && !query.data}
          error={query.error}
          onRetry={() => setRefreshKey((k) => k + 1)}
          density="compact"
          emptyTitle={search ? "No matching subscriptions" : "No subscriptions"}
        />
        <MissingApiNotice
          description="Changing plans, trials, cancellations and renewals need the billing backend and an approved pricing model."
          endpoints={[
            "GET /api/v1/admin/subscriptions",
            "POST /api/v1/admin/subscriptions/{id}/change-plan",
            "POST /api/v1/admin/subscriptions/{id}/cancel",
          ]}
        />
      </div>
    </AppPageLayout>
  );
}

/**
 * /admin/payments — no payment provider exists, so there are no payments
 * or invoices to show. Workspace "sample invoices" are deliberately NOT
 * reused here: an admin view must not present sample rows as real records.
 */
export function AdminPaymentsPage() {
  return (
    <AppPageLayout>
      <div className="flex flex-col gap-4">
        <PageHeader
          className="pb-0"
          title="Payments & Invoices"
          description="Charges, refunds and invoices across all workspaces."
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Collected (30 days)" value={null} />
          <StatTile label="Refunds (30 days)" value={null} />
          <StatTile label="Failed payments" value={null} />
          <StatTile label="Open invoices" value={null} />
        </div>
        <Tabs defaultValue="payments">
          <TabsList>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
          </TabsList>
          <TabsContent value="payments" className="pt-3">
            <EmptyState
              icon={<CreditCard className="size-6" />}
              title="No payments recorded"
              description="No payment provider is connected, and the demo plan is free. Payments will be listed here once billing is live."
            />
          </TabsContent>
          <TabsContent value="invoices" className="pt-3">
            <EmptyState
              icon={<ReceiptText className="size-6" />}
              title="No invoices issued"
              description="Invoices are generated by the billing backend. The workspace Billing page shows labeled sample invoices for UI review only."
            />
          </TabsContent>
        </Tabs>
        <MissingApiNotice
          description="Refunds, invoice downloads and payment retries need a payment provider integration (not chosen yet) and the endpoints below."
          endpoints={[
            "GET /api/v1/admin/payments",
            "POST /api/v1/admin/payments/{id}/refund",
            "GET /api/v1/admin/invoices",
            "GET /api/v1/admin/invoices/{id}/pdf",
          ]}
        />
      </div>
    </AppPageLayout>
  );
}
