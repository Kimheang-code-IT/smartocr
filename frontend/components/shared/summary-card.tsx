"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  MoreVerticalCircle01Icon,
  ExternalLinkIcon,
  RefreshIcon,
  ChartBarBigIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

/**
 * Dashboard summary + chart cards (dashboard redesign):
 * - SummaryCard: metric tile with title, big value and a "…" menu
 *   (View all / Refresh) like common SaaS dashboards.
 * - ChartCard: card with title, period selector and the same "…" menu.
 */

export function SummaryCard({
  title,
  value,
  hint,
  children,
  onViewAll,
  onRefresh,
  className,
}: {
  title: string;
  value: React.ReactNode;
  hint?: string;
  /** Optional extra content under the value (e.g. progress bars). */
  children?: React.ReactNode;
  onViewAll?: () => void;
  onRefresh?: () => void;
  className?: string;
}) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 pt-3 pb-1">
        <span className="truncate text-sm font-medium">{title}</span>
        {onViewAll || onRefresh ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-xs" aria-label={`${title} actions`} />}
            >
              <HugeiconsIcon icon={MoreVerticalCircle01Icon} strokeWidth={2} className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onViewAll ? (
                <DropdownMenuItem onSelect={onViewAll}>
                  <HugeiconsIcon icon={ExternalLinkIcon} strokeWidth={2} className="size-4" />
                  View all
                </DropdownMenuItem>
              ) : null}
              {onRefresh ? (
                <DropdownMenuItem onSelect={onRefresh}>
                  <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-4" />
                  Refresh
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
        {children}
      </CardContent>
    </Card>
  );
}

export function ChartCard({
  title,
  period,
  onPeriodChange,
  periodOptions,
  onViewAll,
  onRefresh,
  children,
  className,
}: {
  title: string;
  period?: string;
  onPeriodChange?: (value: string) => void;
  periodOptions?: { value: string; label: string }[];
  onViewAll?: () => void;
  onRefresh?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b px-4 py-3">
        <span className="truncate text-sm font-semibold">{title}</span>
        <div className="flex items-center gap-1.5">
          {periodOptions && onPeriodChange ? (
            <Select value={period} onValueChange={(v) => onPeriodChange(v ?? periodOptions[0].value)}>
              <SelectTrigger size="sm" className="w-32" aria-label={`${title} period`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periodOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {onViewAll || onRefresh ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon-sm" aria-label={`${title} actions`} />}
              >
                <HugeiconsIcon icon={MoreVerticalCircle01Icon} strokeWidth={2} className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onViewAll ? (
                  <DropdownMenuItem onSelect={onViewAll}>
                    <HugeiconsIcon icon={ExternalLinkIcon} strokeWidth={2} className="size-4" />
                    View all
                  </DropdownMenuItem>
                ) : null}
                {onRefresh ? (
                  <DropdownMenuItem onSelect={onRefresh}>
                    <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-4" />
                    Refresh
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="px-4 py-4">{children}</CardContent>
    </Card>
  );
}

/** "No data to display." empty state used inside chart cards. */
export function ChartEmptyState({ label = "No data to display." }: { label?: string }) {
  return (
    <div className="flex h-full min-h-56 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted">
        <HugeiconsIcon icon={ChartBarBigIcon} strokeWidth={2} className="size-4" />
      </span>
      {label}
    </div>
  );
}

/** Vertical bar chart body with value axis + category labels (CSS only). */
export function CategoryBarChart({
  items,
  maxOverride,
}: {
  items: { label: string; value: number }[];
  maxOverride?: number;
}) {
  const max = Math.max(maxOverride ?? 0, ...items.map((i) => i.value), 1);
  return (
    <div className="flex h-56 flex-col">
      <div className="flex flex-1 items-end gap-2">
        <span className="shrink-0 self-start pb-1 text-[10px] text-muted-foreground tabular-nums">
          {max}
        </span>
        <div className="flex h-full flex-1 items-end gap-3">
          {items.map((item) => (
            <div
              key={item.label}
              className="flex h-full flex-1 flex-col justify-end"
              title={`${item.label}: ${item.value}`}
            >
              {item.value > 0 ? (
                <div
                  className="w-full rounded-t-sm bg-primary/80"
                  style={{ height: `${(item.value / max) * 100}%` }}
                />
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">0</span>
        <div className="flex flex-1 gap-3">
          {items.map((item) => (
            <span key={item.label} className="flex-1 truncate text-center text-[10px] text-muted-foreground">
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Stacked daily bar chart (submitted/completed/failed) with legend. */
export function DailyJobsChart({
  days,
  maxOverride,
}: {
  days: { date: string; submitted: number; completed: number; failed: number }[];
  maxOverride?: number;
}) {
  const max = Math.max(maxOverride ?? 0, ...days.map((d) => d.submitted), 1);
  return (
    <div className="flex flex-col">
      <div className="flex h-44 items-end gap-1">
        {days.map((day) => (
          <div
            key={day.date}
            className="flex h-full flex-1 flex-col justify-end"
            title={`${day.date}: ${day.submitted} submitted, ${day.completed} completed, ${day.failed} failed`}
          >
            <div className="flex h-full items-end gap-0.5">
              <div
                className="flex-1 rounded-t-sm bg-emerald-500/70"
                style={{ height: `${(day.completed / max) * 100}%` }}
              />
              <div
                className="flex-1 rounded-t-sm bg-red-500/70"
                style={{ height: `${(day.failed / max) * 100}%` }}
              />
              <div
                className="flex-1 rounded-t-sm bg-primary/50"
                style={{ height: `${(Math.max(0, day.submitted - day.completed - day.failed) / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-emerald-500/70" /> completed</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-red-500/70" /> failed</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary/50" /> review/queued</span>
      </div>
    </div>
  );
}
