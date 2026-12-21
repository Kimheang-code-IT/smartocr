"use client";

import * as React from "react";
import { toast } from "sonner";
import { ListFilter, Plus } from "lucide-react";

import { DraftBadge, MissingApiNotice } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ListTable,
  LogSearch,
  StackedCell,
  StatusDot,
  formatLogTime,
  type ListColumn,
} from "@/components/shared/list-table";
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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
import { Textarea } from "@/components/ui/textarea";
import { useStoredState } from "@/hooks/use-stored-state";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { cn } from "@/lib/utils";
import { isEmail } from "@/lib/validation";

/**
 * /admin/support — there is no ticketing backend and customers can't open
 * tickets yet. Staff can log tickets they receive by email/phone; the log
 * lives in this browser only and starts EMPTY (no sample tickets).
 */

type TicketStatus = "open" | "pending" | "resolved";
type Priority = "low" | "normal" | "high";
type Ticket = {
  id: string;
  subject: string;
  requesterEmail: string;
  priority: Priority;
  status: TicketStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

const TICKETS_KEY = "smartocr.admin.support.tickets.v1";
const NO_TICKETS: Ticket[] = [];
const STATUS_META = {
  open: { label: "Open", tone: "info" },
  pending: { label: "Waiting on customer", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
} as const;
const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High" };

export function AdminSupportPage() {
  const [tickets, setTickets] = useStoredState<Ticket[]>(TICKETS_KEY, NO_TICKETS);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<"all" | TicketStatus>("all");
  const [creating, setCreating] = React.useState(false);
  const [createKey, setCreateKey] = React.useState(0);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const needle = search.trim().toLowerCase();
  const rows = tickets
    .filter((t) => status === "all" || t.status === status)
    .filter((t) => !needle || t.subject.toLowerCase().includes(needle) || t.requesterEmail.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = tickets.find((t) => t.id === openId) ?? null;

  const update = (id: string, patch: Partial<Ticket>) =>
    setTickets(tickets.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t)));

  const columns: ListColumn<Ticket>[] = [
    {
      id: "subject",
      header: "Ticket",
      required: true,
      cell: (t) => <StackedCell primary={t.subject} secondary={t.requesterEmail} />,
    },
    {
      id: "priority",
      header: "Priority",
      className: "w-28",
      cell: (t) => (
        <span className={cn(t.priority === "high" && "font-medium text-red-700 dark:text-red-400")}>
          {PRIORITY_LABEL[t.priority]}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      className: "w-48",
      cell: (t) => <StatusDot tone={STATUS_META[t.status].tone}>{STATUS_META[t.status].label}</StatusDot>,
    },
    {
      id: "updated",
      header: "Updated",
      className: "hidden w-44 md:table-cell",
      cell: (t) => <span className="text-muted-foreground">{formatLogTime(t.updatedAt)}</span>,
    },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <PageHeader
          className="pb-0"
          title={
            <span className="flex items-center gap-2">
              Customer Support <DraftBadge>Internal log · this browser only</DraftBadge>
            </span>
          }
          description="Track support requests received by email or phone."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search subject or email" />
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" className={cn(status !== "all" && "border-primary/50")} />}>
                  <ListFilter className="size-4" />
                  Status
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Status</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                      <DropdownMenuRadioItem value="all">All tickets</DropdownMenuRadioItem>
                      {(Object.keys(STATUS_META) as TicketStatus[]).map((s) => (
                        <DropdownMenuRadioItem key={s} value={s}>
                          {STATUS_META[s].label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                onClick={() => {
                  setCreateKey((k) => k + 1);
                  setCreating(true);
                }}
              >
                <Plus className="size-4" />
                Log ticket
              </Button>
            </>
          }
        />
        <MissingApiNotice
          title="No ticketing backend"
          description="Customers can't submit tickets from the app yet, and nothing here notifies them. Logged tickets are kept in this browser only."
          endpoints={["GET/POST /api/v1/support/tickets", "PATCH /api/v1/admin/support/tickets/{id}"]}
        />
        <ListTable
          columns={columns}
          rows={rows}
          rowKey={(t) => t.id}
          rowLabel={(t) => t.subject}
          density="compact"
          onRowClick={(t) => setOpenId(t.id)}
          pageSize={20}
          emptyTitle={search || status !== "all" ? "No matching tickets" : "No support tickets"}
          emptyDescription={search || status !== "all" ? "Try another search or status." : "Tickets you log will appear here."}
        />
      </div>

      <CreateTicketDialog
        key={createKey}
        open={creating}
        onOpenChange={setCreating}
        onCreate={(ticket) => {
          setTickets([ticket, ...tickets]);
          toast.success("Ticket logged");
          setCreating(false);
        }}
      />

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{open?.subject}</SheetTitle>
            <SheetDescription>{open?.requesterEmail}</SheetDescription>
          </SheetHeader>
          {open ? (
            <div className="space-y-4 px-4 pb-4 text-sm">
              <Field>
                <FieldLabel htmlFor="ticket-status">Status</FieldLabel>
                <Select
                  value={open.status}
                  onValueChange={(v) => {
                    if (!v || v === open.status) return;
                    update(open.id, { status: v as TicketStatus });
                    toast.success(`Status set to ${STATUS_META[v as TicketStatus].label.toLowerCase()}`);
                  }}
                >
                  <SelectTrigger id="ticket-status" className="w-full">
                    <SelectValue>{(v: TicketStatus) => STATUS_META[v]?.label}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STATUS_META) as TicketStatus[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS_META[s].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <dl className="divide-y rounded-lg border">
                {[
                  ["Priority", PRIORITY_LABEL[open.priority]],
                  ["Logged", formatLogTime(open.createdAt)],
                  ["Updated", formatLogTime(open.updatedAt)],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 px-3 py-2.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <p className="mb-1 font-medium">Notes</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{open.notes || "No notes."}</p>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </AppPageLayout>
  );
}

function CreateTicketDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (ticket: Ticket) => void;
}) {
  const version = useDataVersion();
  const users = useMockQuery(() => getApi().platform.listUsers(), [version]);
  const [subject, setSubject] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [priority, setPriority] = React.useState<Priority>("normal");
  const [notes, setNotes] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const errors = {
    subject: !subject.trim() ? "Subject is required." : null,
    email: !isEmail(email) ? "Enter the requester's email." : null,
  };
  const known = users.data?.some((u) => u.email.toLowerCase() === email.trim().toLowerCase());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (errors.subject || errors.email) return;
            const now = new Date().toISOString();
            onCreate({
              id: `t-${Date.now().toString(36)}`,
              subject: subject.trim(),
              requesterEmail: email.trim().toLowerCase(),
              priority,
              status: "open",
              notes: notes.trim(),
              createdAt: now,
              updatedAt: now,
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Log a support ticket</DialogTitle>
            <DialogDescription>Don&apos;t paste passwords, API keys or document contents into notes.</DialogDescription>
          </DialogHeader>
          <Field data-invalid={touched && !!errors.subject}>
            <FieldLabel htmlFor="ticket-subject">Subject</FieldLabel>
            <Input id="ticket-subject" value={subject} maxLength={120} onChange={(e) => setSubject(e.currentTarget.value)} autoFocus />
            {touched && errors.subject ? <FieldError>{errors.subject}</FieldError> : null}
          </Field>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <Field data-invalid={touched && !!errors.email}>
              <FieldLabel htmlFor="ticket-email">Requester email</FieldLabel>
              <Input
                id="ticket-email"
                type="email"
                list="ticket-users"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
              />
              <datalist id="ticket-users">
                {(users.data ?? []).map((u) => (
                  <option key={u.id} value={u.email}>
                    {u.name}
                  </option>
                ))}
              </datalist>
              {touched && errors.email ? (
                <FieldError>{errors.email}</FieldError>
              ) : email.trim() && !errors.email && users.data && !known ? (
                <p className="text-xs text-muted-foreground">Not a SmartOCR user — that&apos;s fine for pre-sales questions.</p>
              ) : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="ticket-priority">Priority</FieldLabel>
              <Select value={priority} onValueChange={(v) => v && setPriority(v as Priority)}>
                <SelectTrigger id="ticket-priority" className="w-full">
                  <SelectValue>{(v: Priority) => PRIORITY_LABEL[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="ticket-notes">Notes</FieldLabel>
            <Textarea id="ticket-notes" rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Log ticket</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
