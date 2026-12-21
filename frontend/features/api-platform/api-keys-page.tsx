"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  CircleAlert,
  Copy,
  Ellipsis,
  KeyRound,
  ListFilter,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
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
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { formatDate, formatRelative } from "@/lib/formatters";
import type { ApiKeyCreateResult, ApiKeySummary } from "@/lib/types";
import {
  LogTable,
  StackedCell,
  StatusDot,
  type LogColumn,
} from "@/features/logs/log-table";

/**
 * API keys (API › API keys): the shared bordered list table with a key
 * tile, owner, last used and expiry, plus a per-row ⋯ menu for copy prefix,
 * rotate and revoke. Create-once demo flow: the full secret is shown exactly
 * once and is an obviously fake `demo_…` token.
 */

type StatusFilter = "active" | "all" | "revoked";

export function ApiKeysPage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const keysQuery = useMockQuery(() => getApi().keys.list(), [version, refreshKey]);
  // Keys belong to the signed-in demo user — used for the Owner column.
  const sessionQuery = useMockQuery(() => getApi().auth.getSession(), [version]);
  const owner = sessionQuery.data?.user.name ?? "You";

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("active");
  // Name + Owner + Last used + Expires match the reference layout; Created
  // and Scopes are opt-in from View.
  const [hidden, setHidden] = React.useState<Set<string>>(
    () => new Set(["created", "scopes"]),
  );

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
      setLabelError("Key name cannot be empty.");
      return;
    }
    if (trimmed.length > 64) {
      setLabelError("Key name must be 64 characters or fewer.");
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

  const copyText = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied to the clipboard.`);
    } catch {
      toast.error("Copy failed — select the text manually.");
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

  const allKeys = keysQuery.data ?? [];
  const activeCount = allKeys.filter((k) => k.status === "active").length;
  const rows = allKeys
    .filter((k) => statusFilter === "all" || k.status === statusFilter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const columns: LogColumn<ApiKeySummary>[] = [
    {
      id: "name",
      header: "Name",
      required: true,
      cell: (key) => (
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground">
            <KeyRound className="size-4" />
          </span>
          <StackedCell
            primary={<span className="font-medium">{key.label}</span>}
            secondary={<span className="font-mono">{key.prefix}…</span>}
          />
        </span>
      ),
    },
    {
      id: "owner",
      header: "Owner",
      className: "w-1/5",
      cell: () => <span className="block truncate text-muted-foreground">{owner}</span>,
    },
    {
      id: "lastUsed",
      header: "Last used",
      className: "w-1/5 whitespace-nowrap text-muted-foreground",
      cell: (key) => (key.lastUsedAt ? formatRelative(key.lastUsedAt) : "Never"),
    },
    {
      id: "created",
      header: "Created",
      className: "w-36 whitespace-nowrap text-muted-foreground",
      cell: (key) => formatDate(key.createdAt),
    },
    {
      id: "scopes",
      header: "Scopes",
      className: "w-48",
      cell: (key) => (
        <span className="block truncate font-mono text-xs text-muted-foreground" title={key.scopes.join(", ")}>
          {key.scopes.join(", ")}
        </span>
      ),
    },
    {
      id: "expires",
      header: "Expires",
      className: "w-1/5 whitespace-nowrap",
      cell: (key) =>
        key.status === "revoked" ? (
          <StatusDot tone="danger" colorText>
            Revoked
          </StatusDot>
        ) : (
          <span className="text-muted-foreground">No expiry</span>
        ),
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-16",
      cell: (key) => (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${key.label}`} />
            }
          >
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => void copyText(key.prefix, "Key prefix")}>
              <Copy className="size-3.5" />
              Copy prefix
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={key.status === "revoked" || rotating === key.id}
              onClick={() => void rotate(key)}
            >
              <RefreshCw className="size-3.5" />
              Rotate key
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={key.status === "revoked"}
              onClick={() => setRevokeTarget(key)}
            >
              <Trash2 className="size-3.5" />
              Revoke key
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          title={
            <>
              API keys{" "}
              <span className="font-normal text-muted-foreground tabular-nums">
                {keysQuery.data ? activeCount : ""}
              </span>
            </>
          }
          description="Manage keys for the SmartOCR developer API."
          actions={
            <>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" aria-label="View options" />}>
                  <ListFilter className="size-4" />
                  View
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Show</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={statusFilter}
                      onValueChange={(value) => setStatusFilter(value as StatusFilter)}
                    >
                      <DropdownMenuRadioItem value="active">Active keys</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="revoked">Revoked keys</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="all">All keys</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Columns</DropdownMenuLabel>
                    {columns
                      .filter((column) => column.header)
                      .map((column) => (
                        <DropdownMenuCheckboxItem
                          key={column.id}
                          disabled={column.required}
                          checked={!hidden.has(column.id)}
                          onCheckedChange={(checked) => {
                            const next = new Set(hidden);
                            if (checked) next.delete(column.id);
                            else next.add(column.id);
                            setHidden(next);
                          }}
                        >
                          {column.header}
                        </DropdownMenuCheckboxItem>
                      ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                Create API key
              </Button>
            </>
          }
        />
        <LogTable
          variant="flat"
          columns={columns}
          rows={rows}
          rowKey={(key) => key.id}
          hidden={hidden}
          loading={keysQuery.loading}
          error={keysQuery.error}
          onRetry={() => setRefreshKey((k) => k + 1)}
          rowClassName={(key) => (key.status === "revoked" ? "opacity-60" : undefined)}
          emptyTitle={statusFilter === "revoked" ? "No revoked keys" : "No API keys yet"}
          emptyDescription={
            statusFilter === "revoked"
              ? "Keys you revoke will appear here."
              : "Create a key to call the SmartOCR API from your own app."
          }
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
            <FieldLabel htmlFor="key-label">Name</FieldLabel>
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
              {creating ? "Creating…" : "Create API key"}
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
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Keep this token private — anyone with it can act on your behalf.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs">
              {issued?.oneTimeSecret}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => issued && void copyText(issued.oneTimeSecret, "Token")}
            >
              <Copy className="size-4" />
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
