"use client";

import * as React from "react";
import { toast } from "sonner";
import { Ellipsis, PencilLine, Plus, Trash2 } from "lucide-react";

import { DraftBadge, MissingApiNotice } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import {
  ListTable,
  LogSearch,
  StackedCell,
  StatusDot,
  type ListColumn,
} from "@/components/shared/list-table";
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
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useStoredState } from "@/hooks/use-stored-state";
import { UPLOAD_LIMITS } from "@/lib/config/env";

/**
 * /admin/plans — plan catalog DRAFT. SmartOCR has no approved pricing and no
 * billing API, so plans are stored in this browser only and are not applied
 * to any workspace. The seeded "Demo (free)" plan mirrors what the demo
 * actually enforces (upload limits from lib/config/env).
 */

export type PlanDraft = {
  id: string;
  name: string;
  description: string;
  /** USD per month; null = price not decided. */
  priceMonthly: number | null;
  /** Pages per month; null = no monthly quota. */
  pagesPerMonth: number | null;
  maxFileMb: number;
  status: "active" | "draft";
};

export const PLANS_KEY = "smartocr.admin.plans.v1";

const SEED_PLANS: PlanDraft[] = [
  {
    id: "plan-demo",
    name: "Demo (free)",
    description: "Current demo workspace plan. No charges.",
    priceMonthly: 0,
    pagesPerMonth: null,
    maxFileMb: UPLOAD_LIMITS.maxFileBytes / (1024 * 1024),
    status: "active",
  },
];

const money = (value: number | null) =>
  value === null ? "Not decided" : value === 0 ? "Free" : `$${value.toFixed(2)} / mo`;

export function AdminPlansPage() {
  const [plans, setPlans] = useStoredState<PlanDraft[]>(PLANS_KEY, SEED_PLANS);
  const [search, setSearch] = React.useState("");
  const [editing, setEditing] = React.useState<PlanDraft | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<PlanDraft | null>(null);

  const needle = search.trim().toLowerCase();
  const rows = plans.filter((p) => !needle || p.name.toLowerCase().includes(needle));

  const columns: ListColumn<PlanDraft>[] = [
    {
      id: "name",
      header: "Plan",
      required: true,
      cell: (p) => <StackedCell primary={p.name} secondary={p.description || undefined} />,
    },
    { id: "price", header: "Price", className: "w-36", cell: (p) => money(p.priceMonthly) },
    {
      id: "quota",
      header: "Quota",
      className: "hidden w-48 md:table-cell",
      cell: (p) => (
        <StackedCell
          primary={p.pagesPerMonth === null ? "No monthly page quota" : `${p.pagesPerMonth.toLocaleString("en-US")} pages / mo`}
          secondary={`Max file ${p.maxFileMb} MB`}
        />
      ),
    },
    {
      id: "status",
      header: "Status",
      className: "w-28",
      cell: (p) => <StatusDot tone={p.status === "active" ? "success" : "neutral"}>{p.status === "active" ? "Active" : "Draft"}</StatusDot>,
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-12",
      cell: (p) => (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.name}`} />}>
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => setEditing(p)}>
              <PencilLine className="size-4" />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={p.status === "active"} onClick={() => setDeleting(p)}>
              <Trash2 className="size-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <PageHeader
          className="pb-0"
          title={
            <span className="flex items-center gap-2">
              Plans <DraftBadge />
            </span>
          }
          description="Plan catalog for when pricing is approved. Nothing here changes what workspaces pay or can use."
          actions={
            <>
              <LogSearch value={search} onChange={setSearch} placeholder="Search plans" />
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" />
                New plan
              </Button>
            </>
          }
        />
        <MissingApiNotice
          title="Pricing not decided · billing API missing"
          description="Plans are saved in this browser only. Prices, quotas and plan assignment need an approved pricing decision and backend enforcement."
          endpoints={["GET/POST /api/v1/admin/plans", "PATCH/DELETE /api/v1/admin/plans/{id}"]}
        />
        <ListTable
          columns={columns}
          rows={rows}
          rowKey={(p) => p.id}
          rowLabel={(p) => p.name}
          density="compact"
          onRowClick={(p) => setEditing(p)}
          emptyTitle={search ? "No matching plans" : "No plans"}
          emptyDescription={search ? undefined : "Create a draft plan to start the catalog."}
        />
      </div>

      <PlanDialog
        key={editing === "new" ? "new" : (editing?.id ?? "closed")}
        plan={editing}
        existingNames={plans.filter((p) => editing === "new" || p.id !== editing?.id).map((p) => p.name.toLowerCase())}
        onOpenChange={(open) => !open && setEditing(null)}
        onSave={(plan) => {
          const exists = plans.some((p) => p.id === plan.id);
          setPlans(exists ? plans.map((p) => (p.id === plan.id ? plan : p)) : [...plans, plan]);
          toast.success(exists ? `Saved “${plan.name}” (draft)` : `Created “${plan.name}” (draft)`);
          setEditing(null);
        }}
      />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>The draft is removed from this browser. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleting) return;
                setPlans(plans.filter((p) => p.id !== deleting.id));
                toast.success(`Deleted “${deleting.name}”`);
                setDeleting(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  );
}

function PlanDialog({
  plan,
  existingNames,
  onOpenChange,
  onSave,
}: {
  plan: PlanDraft | "new" | null;
  existingNames: string[];
  onOpenChange: (open: boolean) => void;
  onSave: (plan: PlanDraft) => void;
}) {
  const initial = plan && plan !== "new" ? plan : null;
  const [name, setName] = React.useState(initial?.name ?? "");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [price, setPrice] = React.useState(initial?.priceMonthly == null ? "" : String(initial.priceMonthly));
  const [pages, setPages] = React.useState(initial?.pagesPerMonth == null ? "" : String(initial.pagesPerMonth));
  const [maxFile, setMaxFile] = React.useState(String(initial?.maxFileMb ?? 20));
  const [touched, setTouched] = React.useState(false);

  const errors = {
    name: !name.trim()
      ? "Name is required."
      : existingNames.includes(name.trim().toLowerCase())
        ? "A plan with this name already exists."
        : null,
    price: price.trim() && !(Number(price) >= 0 && Number(price) <= 100000) ? "Enter 0 or a positive amount." : null,
    pages: pages.trim() && !(Number.isInteger(Number(pages)) && Number(pages) > 0) ? "Enter a whole number above 0." : null,
    maxFile: !(Number(maxFile) > 0 && Number(maxFile) <= 500) ? "Enter a size between 1 and 500 MB." : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  return (
    <Dialog open={!!plan} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (invalid) return;
            onSave({
              id: initial?.id ?? `plan-${Date.now().toString(36)}`,
              name: name.trim(),
              description: description.trim(),
              priceMonthly: price.trim() ? Number(price) : null,
              pagesPerMonth: pages.trim() ? Number(pages) : null,
              maxFileMb: Number(maxFile),
              status: initial?.status ?? "draft",
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{initial ? "Edit plan" : "New plan"}</DialogTitle>
            <DialogDescription>Saved as a draft in this browser. It isn&apos;t offered to customers.</DialogDescription>
          </DialogHeader>
          <Field data-invalid={touched && !!errors.name}>
            <FieldLabel htmlFor="plan-name">Name</FieldLabel>
            <Input id="plan-name" value={name} maxLength={60} onChange={(e) => setName(e.currentTarget.value)} autoFocus />
            {touched && errors.name ? <FieldError>{errors.name}</FieldError> : null}
          </Field>
          <Field>
            <FieldLabel htmlFor="plan-description">Description</FieldLabel>
            <Textarea
              id="plan-description"
              value={description}
              maxLength={200}
              rows={2}
              onChange={(e) => setDescription(e.currentTarget.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field data-invalid={touched && !!errors.price}>
              <FieldLabel htmlFor="plan-price">Price (USD / mo)</FieldLabel>
              <Input id="plan-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.currentTarget.value)} placeholder="Not decided" />
              {touched && errors.price ? <FieldError>{errors.price}</FieldError> : null}
            </Field>
            <Field data-invalid={touched && !!errors.pages}>
              <FieldLabel htmlFor="plan-pages">Pages / month</FieldLabel>
              <Input id="plan-pages" inputMode="numeric" value={pages} onChange={(e) => setPages(e.currentTarget.value)} placeholder="No quota" />
              {touched && errors.pages ? <FieldError>{errors.pages}</FieldError> : null}
            </Field>
            <Field data-invalid={touched && !!errors.maxFile}>
              <FieldLabel htmlFor="plan-file">Max file (MB)</FieldLabel>
              <Input id="plan-file" inputMode="numeric" value={maxFile} onChange={(e) => setMaxFile(e.currentTarget.value)} />
              {touched && errors.maxFile ? <FieldError>{errors.maxFile}</FieldError> : null}
            </Field>
          </div>
          <FieldDescription>Leave price empty while pricing is undecided.</FieldDescription>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{initial ? "Save draft" : "Create draft"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
