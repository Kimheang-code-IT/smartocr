"use client";

import * as React from "react";

import { StatTile } from "@/components/admin/admin-ui";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getApi, useDataVersion, useMockQuery, refreshQueries } from "@/lib/api/api-client";
import {
  formatInvoiceDate,
  formatMoney,
  INVOICE_STATUS_LABEL,
  isPaying,
  sumCents,
  type AdminInvoice,
  type InvoiceStatus,
  type Payment,
  type PaymentStatus,
  type Subscription,
  type SubscriptionStatus,
} from "@/lib/billing";
import { formatDate } from "@/lib/formatters";

/** Subscriptions, payments and invoices of every workspace. All totals are counted from the rows. */

type Tone = React.ComponentProps<typeof StatusDot>["tone"];
type StatusMeta = { label: string; tone: Tone };

const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, StatusMeta> = {
  active: { label: "Active", tone: "success" },
  trialing: { label: "Trial", tone: "info" },
  past_due: { label: "Past due", tone: "danger" },
  canceled: { label: "Canceled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};
const PAYMENT_STATUS: Record<PaymentStatus, StatusMeta> = {
  succeeded: { label: "Paid", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
  refunded: { label: "Refunded", tone: "neutral" },
};
const INVOICE_TONE: Record<InvoiceStatus, Tone> = { paid: "success", no_charge: "neutral", refunded: "neutral", open: "warning" };

const DAYS_30 = 30 * 86_400_000;
const matches = (needle: string, ...fields: (string | null | undefined)[]) =>
  !needle || fields.some((field) => field?.toLowerCase().includes(needle));

function StatusFilter<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T | "all";
  onChange: (value: T | "all") => void;
  options: Partial<Record<T, string>>;
}) {
  const items = { all: "All statuses", ...options } as Record<string, string>;
  return (
    <Select<string> items={items} value={value} onValueChange={(next) => next && onChange(next as T | "all")}>
      <SelectTrigger aria-label="Status" className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([id, label]) => (
          <SelectItem key={id} value={id}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const labels = <T extends string>(meta: Record<T, StatusMeta>) =>
  Object.fromEntries(Object.entries<StatusMeta>(meta).map(([id, { label }]) => [id, label])) as Record<T, string>;

// ── /admin/subscriptions ───────────────────────────────────────────────────

const SUBSCRIPTION_COLUMNS: ListColumn<Subscription>[] = [
  {
    id: "workspace",
    header: "Workspace",
    required: true,
    cell: (s) => <StackedCell primary={s.workspaceName} secondary={s.ownerEmail ?? undefined} />,
  },
  { id: "plan", header: "Plan", className: "hidden w-28 sm:table-cell", cell: (s) => s.planName },
  {
    id: "status",
    header: "Status",
    className: "w-28",
    cell: (s) => <StatusDot tone={SUBSCRIPTION_STATUS[s.status].tone}>{SUBSCRIPTION_STATUS[s.status].label}</StatusDot>,
  },
  { id: "started", header: "Started", className: "hidden w-36 md:table-cell", cell: (s) => formatDate(s.createdAt) },
  {
    id: "renews",
    header: "Renews",
    className: "hidden w-44 lg:table-cell",
    cell: (s) =>
      !s.currentPeriodEnd ? (
        <span className="text-muted-foreground">No billing cycle</span>
      ) : s.status === "canceled" || s.status === "trialing" ? (
        <span className="text-muted-foreground">
          {s.status === "canceled" ? "Ended" : "Trial ends"} {formatDate(s.currentPeriodEnd)}
        </span>
      ) : (
        formatDate(s.currentPeriodEnd)
      ),
  },
  { id: "amount", header: "Amount", align: "right", className: "w-28", cell: (s) => formatMoney(s.amountCents) },
];

export function AdminSubscriptionsPage() {
  const version = useDataVersion();
  const query = useMockQuery(() => getApi().platform.listSubscriptions(), [version]);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<SubscriptionStatus | "all">("all");
  const all = query.data ?? [];
  const needle = search.trim().toLowerCase();
  const rows = all.filter(
    (s) => (status === "all" || s.status === status) && matches(needle, s.workspaceName, s.ownerEmail, s.planName),
  );
  const current = all.filter((s) => s.status !== "canceled" && s.status !== "expired");
  const paying = current.filter(isPaying);
  const canceled = all.filter((s) => s.status === "canceled").length;
  const everPaid = paying.length + canceled;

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
              <StatusFilter value={status} onChange={setStatus} options={labels(SUBSCRIPTION_STATUS)} />
              <RefreshButton label="Refresh subscriptions" spinning={query.loading} onClick={refreshQueries} />
            </>
          }
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label="Current subscriptions"
            value={query.data ? current.length : "…"}
            hint={`${current.length - paying.length} free or on trial`}
          />
          <StatTile label="Paid subscriptions" value={query.data ? paying.length : "…"} />
          <StatTile label="Monthly revenue" value={query.data ? formatMoney(sumCents(paying)) : "…"} hint="From paid plans" />
          <StatTile
            label="Canceled"
            value={query.data ? `${everPaid ? Math.round((canceled / everPaid) * 100) : 0}%` : "…"}
            hint={`${canceled} of ${everPaid} paid plans`}
          />
        </div>
        <ListTable
          columns={SUBSCRIPTION_COLUMNS}
          rows={rows}
          rowKey={(s) => s.id}
          rowLabel={(s) => s.workspaceName}
          loading={query.loading && !query.data}
          error={query.error}
          onRetry={refreshQueries}
          density="compact"
          pageSize={20}
          emptyTitle={needle || status !== "all" ? "No matching subscriptions" : "No subscriptions"}
        />
      </div>
    </AppPageLayout>
  );
}

// ── /admin/payments ────────────────────────────────────────────────────────

const PAYMENT_COLUMNS: ListColumn<Payment>[] = [
  {
    id: "workspace",
    header: "Workspace",
    required: true,
    cell: (p) => <StackedCell primary={p.workspaceName} secondary={p.invoiceNumber ?? undefined} />,
  },
  { id: "method", header: "Method", className: "hidden w-48 md:table-cell", cell: (p) => p.method ?? "—" },
  {
    id: "status",
    header: "Status",
    className: "w-32 md:w-52",
    cell: (p) => (
      <span title={p.failureReason ?? undefined}>
        <StatusDot tone={PAYMENT_STATUS[p.status].tone}>{PAYMENT_STATUS[p.status].label}</StatusDot>
        {p.failureReason ? <span className="ml-2 hidden text-muted-foreground md:inline">{p.failureReason}</span> : null}
      </span>
    ),
  },
  { id: "date", header: "Date", className: "hidden w-36 sm:table-cell", cell: (p) => formatInvoiceDate(p.createdAt) },
  { id: "amount", header: "Amount", align: "right", className: "w-28", cell: (p) => formatMoney(p.amountCents) },
];

const INVOICE_COLUMNS: ListColumn<AdminInvoice>[] = [
  {
    id: "workspace",
    header: "Workspace",
    required: true,
    cell: (i) => <StackedCell primary={i.workspaceName} secondary={i.number} />,
  },
  { id: "item", header: "Item", className: "hidden w-48 md:table-cell", cell: (i) => i.name },
  {
    id: "status",
    header: "Status",
    className: "w-32 md:w-52",
    cell: (i) => <StatusDot tone={INVOICE_TONE[i.status]}>{INVOICE_STATUS_LABEL[i.status]}</StatusDot>,
  },
  { id: "date", header: "Date", className: "hidden w-36 sm:table-cell", cell: (i) => formatInvoiceDate(i.date) },
  { id: "amount", header: "Amount", align: "right", className: "w-28", cell: (i) => formatMoney(i.amountCents) },
];

export function AdminPaymentsPage() {
  const version = useDataVersion();
  const [now] = React.useState(() => Date.now());
  const paymentsQuery = useMockQuery(() => getApi().platform.listPayments(), [version]);
  const invoicesQuery = useMockQuery(() => getApi().platform.listInvoices(), [version]);
  const [tab, setTab] = React.useState("payments");
  const [search, setSearch] = React.useState("");
  const [paymentStatus, setPaymentStatus] = React.useState<PaymentStatus | "all">("all");
  const [invoiceStatus, setInvoiceStatus] = React.useState<InvoiceStatus | "all">("all");

  const needle = search.trim().toLowerCase();
  const payments = (paymentsQuery.data ?? []).filter(
    (p) => (paymentStatus === "all" || p.status === paymentStatus) && matches(needle, p.workspaceName, p.invoiceNumber, p.method),
  );
  const invoices = (invoicesQuery.data ?? []).filter(
    (i) => (invoiceStatus === "all" || i.status === invoiceStatus) && matches(needle, i.workspaceName, i.number, i.name),
  );
  const recent = (paymentsQuery.data ?? []).filter((p) => Date.parse(p.createdAt) >= now - DAYS_30);
  const by = (status: PaymentStatus) => recent.filter((p) => p.status === status);
  const due = (invoicesQuery.data ?? []).filter((i) => i.status === "open");
  const ready = !!paymentsQuery.data && !!invoicesQuery.data;

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <PageHeader
          className="pb-0"
          title="Payments & Invoices"
          description="Charges, refunds and invoices across all workspaces."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search workspace or invoice" />
              {tab === "payments" ? (
                <StatusFilter value={paymentStatus} onChange={setPaymentStatus} options={labels(PAYMENT_STATUS)} />
              ) : (
                <StatusFilter value={invoiceStatus} onChange={setInvoiceStatus} options={INVOICE_STATUS_LABEL} />
              )}
              <RefreshButton label="Refresh payments" spinning={paymentsQuery.loading || invoicesQuery.loading} onClick={refreshQueries} />
            </>
          }
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Collected (30 days)" value={ready ? formatMoney(sumCents(by("succeeded"))) : "…"} hint={`${by("succeeded").length} payments`} />
          <StatTile label="Refunds (30 days)" value={ready ? formatMoney(sumCents(by("refunded"))) : "…"} hint={`${by("refunded").length} refunded`} />
          <StatTile label="Failed payments" value={ready ? by("failed").length : "…"} hint="Last 30 days" />
          <StatTile label="Invoices due" value={ready ? due.length : "…"} hint={formatMoney(sumCents(due))} />
        </div>
        <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="min-h-0 flex-1">
          <TabsList>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
          </TabsList>
          <TabsContent value="payments" className="flex min-h-0 flex-1 flex-col pt-3">
            <ListTable
              columns={PAYMENT_COLUMNS}
              rows={payments}
              rowKey={(p) => p.id}
              rowLabel={(p) => `${p.workspaceName} ${p.invoiceNumber ?? ""}`}
              loading={paymentsQuery.loading && !paymentsQuery.data}
              error={paymentsQuery.error}
              onRetry={refreshQueries}
              density="compact"
              pageSize={20}
              emptyTitle={needle || paymentStatus !== "all" ? "No matching payments" : "No payments recorded"}
            />
          </TabsContent>
          <TabsContent value="invoices" className="flex min-h-0 flex-1 flex-col pt-3">
            <ListTable
              columns={INVOICE_COLUMNS}
              rows={invoices}
              rowKey={(i) => i.id}
              rowLabel={(i) => i.number}
              loading={invoicesQuery.loading && !invoicesQuery.data}
              error={invoicesQuery.error}
              onRetry={refreshQueries}
              density="compact"
              pageSize={20}
              emptyTitle={needle || invoiceStatus !== "all" ? "No matching invoices" : "No invoices issued"}
            />
          </TabsContent>
        </Tabs>
      </div>
    </AppPageLayout>
  );
}
