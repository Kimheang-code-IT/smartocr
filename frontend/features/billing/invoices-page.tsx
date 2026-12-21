"use client"

import * as React from "react"
import { toast } from "sonner"
import { Copy, Download, Ellipsis, ListFilter, ReceiptText } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import {
  ExportButton,
  ListTable,
  LogSearch,
  StatusDot,
  type ListColumn,
  type ListTone,
} from "@/components/shared/list-table"
import { useStoredState } from "@/hooks/use-stored-state"
import {
  COMPANY_KEY,
  DEFAULT_COMPANY,
  formatInvoiceDate,
  formatMoney,
  sampleInvoices,
  type CompanyDetails,
  type Invoice,
  type InvoiceStatus,
} from "@/lib/billing"
import { downloadTextFile, toCsv } from "@/lib/formatters"
import { useSession } from "@/lib/session"

/**
 * Billing › Invoices: every payment, refund and balance change.
 * Demo — the rows are SAMPLE "no charge" invoices for the free demo plan
 * until a billing provider exists.
 */

const STATUS: Record<InvoiceStatus, { label: string; tone: ListTone }> = {
  paid: { label: "Paid", tone: "success" },
  no_charge: { label: "No charge", tone: "neutral" },
  refunded: { label: "Refunded", tone: "info" },
  open: { label: "Due", tone: "warning" },
}

export function InvoicesPage() {
  const { session } = useSession()
  const [company] = useStoredState<CompanyDetails>(COMPANY_KEY, DEFAULT_COMPANY)
  // Frozen "now" so server and client render the same months.
  const [invoices] = React.useState(() => sampleInvoices())
  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<"all" | InvoiceStatus>("all")
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set(["number"]))

  const needle = search.trim().toLowerCase()
  const rows = invoices
    .filter((invoice) => statusFilter === "all" || invoice.status === statusFilter)
    .filter(
      (invoice) =>
        !needle ||
        invoice.name.toLowerCase().includes(needle) ||
        invoice.number.toLowerCase().includes(needle) ||
        formatInvoiceDate(invoice.date).toLowerCase().includes(needle)
    )

  const billTo = company.name || session?.user.name || "—"

  const downloadReceipt = (invoice: Invoice) => {
    const lines = [
      "SmartOCR — Invoice (demo, sample data)",
      "",
      `Invoice:   ${invoice.number}`,
      `Date:      ${formatInvoiceDate(invoice.date)}`,
      `Bill to:   ${billTo}`,
      `Address:   ${company.address || "—"}`,
      `Tax ID:    ${company.taxId || "—"}`,
      "",
      `Item:      ${invoice.name}`,
      `Status:    ${STATUS[invoice.status].label}`,
      `Method:    ${invoice.method ?? "—"}`,
      `Amount:    ${formatMoney(invoice.amountCents)} ${invoice.currency}`,
      "",
      "No payment was processed. This is a demo document, not a tax invoice.",
    ]
    downloadTextFile(`${invoice.number}.txt`, lines.join("\n"))
  }

  const exportCsv = () => {
    downloadTextFile(
      "smartocr-invoices.csv",
      toCsv([
        ["Invoice", "Name", "Status", "Date", "Method", "Amount (USD)"],
        ...rows.map((invoice) => [
          invoice.number,
          invoice.name,
          STATUS[invoice.status].label,
          invoice.date.slice(0, 10),
          invoice.method ?? "",
          (invoice.amountCents / 100).toFixed(2),
        ]),
      ]),
      "text/csv"
    )
  }

  const columns: ListColumn<Invoice>[] = [
    {
      id: "name",
      header: "Name",
      required: true,
      cell: (invoice) => (
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground">
            <ReceiptText className="size-4" />
          </span>
          <span className="truncate font-medium">{invoice.name}</span>
        </span>
      ),
    },
    {
      id: "number",
      header: "Invoice",
      className: "hidden w-40 md:table-cell",
      cell: (invoice) => <span className="font-mono text-xs text-muted-foreground">{invoice.number}</span>,
    },
    {
      id: "status",
      header: "Status",
      className: "w-32",
      cell: (invoice) => <StatusDot tone={STATUS[invoice.status].tone}>{STATUS[invoice.status].label}</StatusDot>,
    },
    {
      id: "date",
      header: "Date",
      className: "hidden w-36 sm:table-cell",
      cell: (invoice) => <span className="whitespace-nowrap">{formatInvoiceDate(invoice.date)}</span>,
    },
    {
      id: "method",
      header: "Method",
      className: "hidden w-36 lg:table-cell",
      cell: (invoice) => <span className="text-muted-foreground">{invoice.method ?? "–"}</span>,
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      className: "w-28",
      cell: (invoice) => <span className="tabular-nums">{formatMoney(invoice.amountCents)}</span>,
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-14",
      cell: (invoice) => (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${invoice.number}`} />}
          >
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => downloadReceipt(invoice)}>
              <Download className="size-4" />
              Download invoice
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                void navigator.clipboard
                  .writeText(invoice.number)
                  .then(() => toast.success("Invoice number copied"))
                  .catch(() => toast.error("Couldn't copy to the clipboard"))
              }}
            >
              <Copy className="size-4" />
              Copy invoice number
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 w-full flex-1 flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-6">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight">Invoices</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Every payment, refund and change to your balance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LogSearch value={search} onChange={setSearch} placeholder="Search invoices" />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" aria-label="View options" />}>
                <ListFilter className="size-4" />
                View
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Status</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={statusFilter}
                    onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}
                  >
                    <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                    {(Object.keys(STATUS) as InvoiceStatus[]).map((status) => (
                      <DropdownMenuRadioItem key={status} value={status}>
                        {STATUS[status].label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Columns</DropdownMenuLabel>
                  {columns
                    .filter((column) => column.header && !column.required)
                    .map((column) => (
                      <DropdownMenuCheckboxItem
                        key={column.id}
                        checked={!hidden.has(column.id)}
                        onCheckedChange={(checked) => {
                          const next = new Set(hidden)
                          if (checked) next.delete(column.id)
                          else next.add(column.id)
                          setHidden(next)
                        }}
                      >
                        {column.header}
                      </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <ExportButton onClick={exportCsv} />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col pt-8">
          <ListTable<Invoice>
            columns={columns}
            rows={rows}
            rowKey={(invoice) => invoice.id}
            hidden={hidden}
            variant="flat"
            emptyTitle={needle || statusFilter !== "all" ? "No invoices match" : "No invoices yet"}
            emptyDescription={
              needle || statusFilter !== "all"
                ? "Try another search or clear the status filter."
                : "Invoices appear here after your first payment."
            }
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Sample data — the demo plan is free and no payments are processed.
          </p>
        </div>
      </div>
    </AppPageLayout>
  )
}
