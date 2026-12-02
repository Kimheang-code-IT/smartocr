"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  createColumnHelper,
  
} from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Add01Icon, Alert02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { formatDateTime, formatRelative } from "@/lib/formatters";
import type { ApiKeyCreateResult, ApiKeySummary } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * API keys on the shared DataTable (spec §6/§12): create-once demo flow,
 * masked list, status/date filters, revoke and rotate. The full secret is
 * shown exactly once and is an obviously fake `demo_…` token.
 */

const columnHelper = createColumnHelper<ApiKeySummary>();

export function ApiKeysPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const keysQuery = useMockQuery(() => getApi().keys.list(), [version, refreshKey]);

  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createdFrom, setCreatedFrom] = React.useState("");
  const [createdTo, setCreatedTo] = React.useState("");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [label, setLabel] = React.useState("");
  const [labelError, setLabelError] = React.useState<string | undefined>(undefined);
  const [creating, setCreating] = React.useState(false);
  const [issued, setIssued] = React.useState<ApiKeyCreateResult | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<ApiKeySummary | null>(null);
  const [rotating, setRotating] = React.useState<string | null>(null);

  const create = async () => {
    const trimmed = label.trim();
    if (!trimmed) {
      setLabelError("Key label cannot be empty.");
      return;
    }
    if (trimmed.length > 64) {
      setLabelError("Key label must be 64 characters or fewer.");
      return;
    }
    setCreating(true);
    try {
      const result = await getApi().keys.create(trimmed);
      setIssued(result);
      setCreateOpen(false);
      setLabel("");
      setLabelError(undefined);
    } catch (error) {
      setLabelError(error instanceof Error ? error.message : "Key creation failed.");
    } finally {
      setCreating(false);
    }
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Token copied to the clipboard.");
    } catch {
      toast.error("Copy failed — select the token manually.");
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    try {
      await getApi().keys.revoke(revokeTarget.id);
      toast.success(`Key "${revokeTarget.label}" revoked`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Revoke failed.");
    } finally {
      setRevokeTarget(null);
    }
  };

  const rotate = async (key: ApiKeySummary) => {
    setRotating(key.id);
    try {
      const result = await getApi().keys.rotate(key.id);
      setIssued(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Rotate failed.");
    } finally {
      setRotating(null);
    }
  };

  const rows = React.useMemo(() => {
    let list = [...(keysQuery.data ?? [])];
    if (statusFilter !== "all") list = list.filter((k) => k.status === statusFilter);
    if (createdFrom) list = list.filter((k) => k.createdAt.slice(0, 10) >= createdFrom);
    if (createdTo) list = list.filter((k) => k.createdAt.slice(0, 10) <= createdTo);
    return list;
  }, [keysQuery.data, statusFilter, createdFrom, createdTo]);

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (createdFrom ? 1 : 0) + (createdTo ? 1 : 0);

  const columns = React.useMemo<DataTableColumns<ApiKeySummary>>(
    () => [
      columnHelper.accessor("label", {
        header: "Label",
        cell: (info) => <span className="font-medium">{info.getValue()}</span>,
        meta: { headerName: "Label" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("prefix", {
        header: "Key (masked)",
        cell: (info) => (
          <code className="rounded-md bg-muted px-1.5 py-0.5 text-xs">{info.getValue()}…</code>
        ),
        meta: { headerName: "Key (masked)" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("createdAt", {
        header: "Created",
        cell: (info) => (
          <span className="whitespace-nowrap text-xs">{formatDateTime(info.getValue())}</span>
        ),
        meta: { headerName: "Created" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.lastUsedAt ?? "", {
        id: "lastUsedAt",
        header: "Last used",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs">
            {row.original.lastUsedAt ? formatRelative(row.original.lastUsedAt) : "Never"}
          </span>
        ),
        meta: { headerName: "Last used" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => (
          <Badge
            variant="outline"
            className={cn(
              "border-transparent font-normal",
              info.getValue() === "active"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/15 text-red-700 dark:text-red-300",
            )}
          >
            {info.getValue()}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Status" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.scopes.join(", "), {
        id: "scopes",
        header: "Scopes",
        cell: (info) => <span className="font-mono text-[11px] text-muted-foreground">{info.getValue()}</span>,
        meta: { headerName: "Scopes", headerClassName: "hidden lg:table-cell", cellClassName: "hidden lg:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "Actions",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => {
          const key = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={key.status === "revoked" || rotating === key.id}
                onClick={() => void rotate(key)}
              >
                <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-3.5" />
                Rotate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={key.status === "revoked"}
                onClick={() => setRevokeTarget(key)}
              >
                Revoke
              </Button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col">
        <DataTable<ApiKeySummary>
          data={rows}
          columns={columns}
          loading={keysQuery.loading}
          error={keysQuery.error}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          toolbarActions={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4" />
              Create key
            </Button>
          }
          searchPlaceholder="Search keys by label, prefix, scopes…"
          filters={
            <>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Filter by status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="revoked">Revoked</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={createdFrom}
                max={createdTo || undefined}
                onChange={(e) => setCreatedFrom(e.currentTarget.value)}
                aria-label="Created from"
                className="w-full sm:w-36"
              />
              <Input
                type="date"
                value={createdTo}
                min={createdFrom || undefined}
                onChange={(e) => setCreatedTo(e.currentTarget.value)}
                aria-label="Created to"
                className="w-full sm:w-36"
              />
            </>
          }
          activeFilterCount={activeFilterCount}
          onFiltersReset={() => {
            setStatusFilter("all");
            setCreatedFrom("");
            setCreatedTo("");
          }}
          density="compact"
          rowId={(key) => key.id}
          emptyTitle="No API keys yet"
          emptyDescription="Create a key to start using the developer console."
        />
      </div>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Create API key</DialogTitle>
            <DialogDescription>
              The token is shown once during this dialog and stored masked afterwards.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="key-label">Key label</FieldLabel>
            <Input
              id="key-label"
              value={label}
              placeholder="e.g. Production client"
              aria-invalid={!!labelError}
              onChange={(e) => {
                setLabel(e.currentTarget.value);
                setLabelError(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void create();
              }}
              autoFocus
            />
            {labelError ? <FieldError>{labelError}</FieldError> : null}
            <FieldDescription>Default scopes: ocr:extract, jobs:read, usage:read.</FieldDescription>
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void create()} disabled={creating}>
              {creating ? "Creating…" : "Create key"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-time secret dialog */}
      <Dialog open={!!issued} onOpenChange={(open) => !open && setIssued(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Copy your token now</DialogTitle>
            <DialogDescription>
              For security, the full token is displayed only this once. Production keys
              are hashed server-side and never displayed again.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Keep this token private — anyone with it can act on your behalf.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs">
              {issued?.oneTimeSecret}
            </code>
            <Button size="sm" variant="outline" onClick={() => issued && void copySecret(issued.oneTimeSecret)}>
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-4" />
              Copy
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setIssued(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke confirmation */}
      <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke “{revokeTarget?.label}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Requests signed with this key would stop being accepted. Revocation here
              only updates the local record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void revoke()}>Revoke key</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  );
}
