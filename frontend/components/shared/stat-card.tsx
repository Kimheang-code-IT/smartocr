import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** Compact dashboard/report metric card (spec §3.1: no huge stat strips). */
export function StatCard({
  label,
  value,
  hint,
  icon,
  className,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  className?: string;
  tone?: "default" | "warning" | "danger" | "success";
}) {
  return (
    <Card className={cn("py-3", className)}>
      <CardContent className="flex items-center gap-3 px-3">
        {icon ? (
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            {icon}
          </div>
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <p
            className={cn(
              "text-xl font-semibold tabular-nums",
              tone === "warning" && "text-amber-600 dark:text-amber-400",
              tone === "danger" && "text-red-600 dark:text-red-400",
              tone === "success" && "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {value}
          </p>
          {hint ? <p className="truncate text-[11px] text-muted-foreground">{hint}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}

/** Consistent page header with title, description and trailing actions. */
export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      {children}
    </div>
  );
}
