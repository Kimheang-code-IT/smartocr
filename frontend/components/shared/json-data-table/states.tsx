"use client";

import * as React from "react";
import { CircleAlert, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Reusable table states: loading skeletons, background-refresh hint, API /
 * network failure with retry, empty data, no search results and permission
 * denied. All states preserve the surrounding layout and filters.
 */

export function TableSkeleton({ rows = 8, columns = 6 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          {Array.from({ length: columns }, (_, j) => (
            <Skeleton
              key={j}
              className="h-4 flex-1"
              style={{ maxWidth: j === 0 ? "220px" : undefined }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function RefreshingIndicator({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="absolute inset-x-0 top-0 z-20 flex justify-center" role="status" aria-live="polite">
      <span className="rounded-b-md bg-primary/10 px-3 py-0.5 text-[11px] text-primary">
        Refreshing…
      </span>
    </div>
  );
}

export function TableErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
      <p className="text-sm font-medium">Failed to load data</p>
      <p className="max-w-sm text-xs text-muted-foreground">{message}</p>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function TableEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-6 py-16 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

export function PermissionDeniedState({ permission }: { permission: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-6 py-16 text-center">
      <ShieldInline />
      <p className="text-sm font-medium">Permission required</p>
      <p className="max-w-sm text-xs text-muted-foreground">
        This table requires the permission <code className="font-mono">{permission}</code>.
      </p>
    </div>
  );
}

function ShieldInline() {
  return <ShieldCheck className="size-8 text-muted-foreground" aria-hidden="true" />;
}

export function ConfigErrorState({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className={cn(
        "m-6 rounded-xl border border-destructive/40 bg-destructive/5 p-6",
        "flex flex-col items-center gap-2 text-center",
      )}
    >
      <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
      <p className="text-sm font-semibold">Invalid table configuration</p>
      <p className="max-w-2xl whitespace-pre-wrap font-mono text-xs text-muted-foreground">
        {message}
      </p>
    </div>
  );
}
