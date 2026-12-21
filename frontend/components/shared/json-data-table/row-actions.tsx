"use client";

import * as React from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getIcon } from "@/lib/data-table/registries";
import { hasPermission, useDataTablePermission } from "@/lib/data-table/permissions";
import type { TableConfig } from "@/lib/data-table/schema";

/**
 * Configuration-driven row action menus and bulk-action runner.
 * Permissions gate visibility; destructive actions REQUIRE confirmation;
 * double submissions are prevented with a pending lock.
 */

export type RowActionsMenuProps = {
  config: TableConfig;
  row: Record<string, unknown>;
  disabled?: boolean;
  onAction: (
    handlerId: string,
    payload: { row?: Record<string, unknown>; rows?: Record<string, unknown>[] },
  ) => void;
};

export function RowActionsMenu({ config, row, disabled, onAction }: RowActionsMenuProps) {
  const [confirmAction, setConfirmAction] = React.useState<TableConfig["rowActions"][number] | null>(null);
  const [pending, setPending] = React.useState(false);
  const actions = config.rowActions.filter((action) => hasPermission(action.permission));
  if (!actions.length) return null;

  const run = (action: TableConfig["rowActions"][number]) => {
    if (pending) return; // Prevent duplicate submissions.
    if (action.destructive && !action.confirmation) {
      // Schema default is false, but destructive actions must confirm.
      setConfirmAction({ ...action, confirmation: true });
      return;
    }
    if (action.confirmation) {
      setConfirmAction(action);
      return;
    }
    onAction(action.handler, { row });
  };

  const confirmedRun = async () => {
    if (!confirmAction) return;
    setPending(true);
    try {
      await onAction(confirmAction.handler, { row });
    } finally {
      setPending(false);
      setConfirmAction(null);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Row actions"
              disabled={disabled}
            />
          }
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          {actions.map((action) => {
            const Icon = action.icon ? getIcon(action.icon) : undefined;
            return (
              <DropdownMenuItem
                key={action.id}
                className={action.destructive ? "text-destructive focus:text-destructive" : undefined}
                onSelect={() => run(action)}
              >
                {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
                {action.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={confirmAction != null}
        onOpenChange={(open) => !open && !pending && setConfirmAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.confirmationTitle ?? `Confirm: ${confirmAction?.label ?? "action"}`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.confirmationMessage ??
                `This will apply "${confirmAction?.label ?? "the action"}" to the selected record. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={confirmAction?.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void confirmedRun();
              }}
            >
              {pending ? "Working…" : (confirmAction?.label ?? "Confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export type BulkActionsBarProps = {
  config: TableConfig;
  selectedRows: Record<string, unknown>[];
  onAction: (
    handlerId: string,
    payload: { row?: Record<string, unknown>; rows?: Record<string, unknown>[] },
  ) => void;
  onClearSelection: () => void;
};

export function BulkActionsBar({
  config,
  selectedRows,
  onAction,
  onClearSelection,
}: BulkActionsBarProps) {
  const [confirmAction, setConfirmAction] = React.useState<TableConfig["bulkActions"][number] | null>(null);
  const [pending, setPending] = React.useState(false);
  const actions = config.bulkActions.filter((action) => hasPermission(action.permission));
  if (!actions.length) return null;

  const run = (action: TableConfig["bulkActions"][number]) => {
    if (pending) return;
    if (action.confirmation || action.destructive) {
      setConfirmAction(action);
      return;
    }
    onAction(action.handler, { rows: selectedRows });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-1.5 md:px-4">
        <span className="text-xs font-medium">{selectedRows.length} selected</span>
        {actions.map((action) => {
          const Icon = action.icon ? getIcon(action.icon) : undefined;
          return (
            <Button
              key={action.id}
              size="sm"
              variant={action.destructive ? "destructive" : "outline"}
              disabled={pending}
              onClick={() => run(action)}
            >
              {Icon ? <Icon className="size-3.5" aria-hidden="true" /> : null}
              {action.label}
            </Button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={onClearSelection}>
          Clear
        </Button>
      </div>

      <AlertDialog
        open={confirmAction != null}
        onOpenChange={(open) => !open && !pending && setConfirmAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.confirmationTitle ?? `Confirm: ${confirmAction?.label ?? "action"}`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.confirmationMessage ??
                `This will apply "${confirmAction?.label ?? "the action"}" to ${selectedRows.length} record(s). This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={confirmAction?.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                setPending(true);
                try {
                  onAction(confirmAction!.handler, { rows: selectedRows });
                } finally {
                  setPending(false);
                  setConfirmAction(null);
                }
              }}
            >
              {confirmAction?.label ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Gate helper used by the root component for whole-table permissions. */
export function useTablePermissionGate(config: TableConfig): boolean {
  // Every required permission must be granted.
  return config.permissions.require.every((permission) => hasPermission(permission));
}

// Re-exported so consumers only need one import for permission utilities.
export { useDataTablePermission };
