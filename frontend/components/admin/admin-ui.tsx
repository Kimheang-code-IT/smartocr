"use client";

import * as React from "react";
import { toast } from "sonner";
import { PlugZap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { errorMessageOf } from "@/lib/api/api-client";
import { PLATFORM_ROLE_LABEL } from "@/lib/permissions";
import type { PlatformRole, User } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Small building blocks shared by the admin portal pages.
 * Rule for every page: real (mock-store) numbers are shown as data; anything
 * the backend does not provide yet is shown as "Not connected", never faked.
 */

/** "This needs a backend API" callout listing the proposed endpoints. */
export function MissingApiNotice({
  title = "Not connected",
  description,
  endpoints,
  className,
}: {
  title?: string;
  description: React.ReactNode;
  /** Proposed (not implemented) endpoints, e.g. "GET /api/v1/admin/plans". */
  endpoints?: string[];
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-dashed bg-muted/30 p-4", className)} role="note">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <PlugZap className="size-4" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
          {endpoints?.length ? (
            <div className="pt-1">
              <p className="text-xs text-muted-foreground">Missing backend API (proposed, not implemented):</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {endpoints.map((endpoint) => (
                  <li key={endpoint}>
                    <code className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px]">
                      {endpoint}
                    </code>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Amber pill used next to titles of browser-only drafts. */
export function DraftBadge({ children = "Draft · this browser only" }: { children?: React.ReactNode }) {
  return (
    <Badge
      variant="outline"
      className="border-amber-500/30 bg-amber-500/10 font-normal text-amber-700 dark:text-amber-400"
    >
      {children}
    </Badge>
  );
}

export function PlatformRoleBadge({ role }: { role: PlatformRole | null | undefined }) {
  if (!role) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        role === "super_admin"
          ? "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300"
          : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
      )}
    >
      {PLATFORM_ROLE_LABEL[role]}
    </Badge>
  );
}

export function userStatus(user: User): "active" | "suspended" | "invited" {
  if (user.disabled) return "suspended";
  if (user.lastLoginAt === null) return "invited";
  return "active";
}

/**
 * Runs an admin mutation with loading state + success/error toasts.
 * Returns true on success so callers can close dialogs.
 */
export function useAdminAction() {
  const [pending, setPending] = React.useState<string | null>(null);
  const run = React.useCallback(
    async (key: string, fn: () => Promise<unknown>, success: string): Promise<boolean> => {
      setPending(key);
      try {
        await fn();
        toast.success(success);
        return true;
      } catch (error) {
        toast.error(errorMessageOf(error));
        return false;
      } finally {
        setPending(null);
      }
    },
    [],
  );
  return { pending, run };
}

/** Big-number tile; `value` null renders "Not connected" instead of a number. */
export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: React.ReactNode | null;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-4", className)}>
      <p className="truncate text-sm text-muted-foreground">{label}</p>
      {value === null ? (
        <p className="mt-1 text-base font-medium text-muted-foreground">Not connected</p>
      ) : (
        <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      )}
      {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function StatTileSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="h-4 w-24 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-7 w-16 animate-pulse rounded bg-muted" />
    </div>
  );
}

/** Section card with a title row (used on overview/system/usage). */
export function AdminCard({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/**
 * Daily OCR jobs: completed vs failed, grouped bars with a single y-axis,
 * hover titles per bar and a legend (two series). Pure CSS like the
 * dashboard charts so it follows the theme in light and dark mode.
 */
export function JobsByDayChart({
  days,
}: {
  days: { date: string; completed: number; failed: number }[];
}) {
  const max = Math.max(1, ...days.map((d) => Math.max(d.completed, d.failed)));
  const total = days.reduce((sum, d) => sum + d.completed + d.failed, 0);
  const label = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  if (total === 0) {
    return (
      <p className="flex h-44 items-center justify-center text-sm text-muted-foreground">
        No OCR jobs in this period.
      </p>
    );
  }
  return (
    <figure>
      <div className="flex h-44 items-end gap-1" role="img" aria-label={`OCR jobs per day, ${total} in total`}>
        <span className="self-start text-[10px] text-muted-foreground tabular-nums">{max}</span>
        {days.map((day) => (
          <div
            key={day.date}
            className="flex h-full flex-1 items-end justify-center gap-0.5"
            title={`${label(day.date)}: ${day.completed} completed, ${day.failed} failed`}
          >
            <div
              className="w-full max-w-3 rounded-t-[4px] bg-emerald-500/80"
              style={{ height: `${(day.completed / max) * 100}%` }}
            />
            <div
              className="w-full max-w-3 rounded-t-[4px] bg-red-500/80"
              style={{ height: `${(day.failed / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between pl-4 text-[10px] text-muted-foreground">
        <span>{label(days[0].date)}</span>
        <span>{label(days[days.length - 1].date)}</span>
      </div>
      <figcaption className="mt-2 flex gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-emerald-500/80" aria-hidden="true" /> Completed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-red-500/80" aria-hidden="true" /> Failed
        </span>
      </figcaption>
    </figure>
  );
}
