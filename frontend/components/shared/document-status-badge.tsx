"use client";

import type { OcrStatus } from "@/lib/types";
import { useT } from "@/lib/preferences";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";
import {
  Check,
  Clock,
  CircleAlert,
  X,
} from "lucide-react";

/**
 * One status mapping utility for every screen (Documents table/grid, OCR
 * workspace, extraction queue, document detail). `synced`-style storage
 * metadata is intentionally not conflated with OCR success (spec §5.4).
 */

const TONE: Record<OcrStatus, string> = {
  not_processed: "border-transparent bg-muted text-muted-foreground",
  queued: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
  processing: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
  needs_review: "border-transparent bg-amber-500/15 text-amber-800 dark:text-amber-300",
  completed: "border-transparent bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  failed: "border-transparent bg-red-500/15 text-red-700 dark:text-red-300",
};

const ICON: Record<OcrStatus, React.ReactNode> = {
  not_processed: <X className="size-3" />,
  queued: <Clock className="size-3" />,
  processing: <Spinner className="size-3" />,
  needs_review: <CircleAlert className="size-3" />,
  completed: <Check className="size-3" />,
  failed: <CircleAlert className="size-3" />,
};

export function DocumentStatusBadge({
  status,
  className,
}: {
  status: OcrStatus;
  className?: string;
}) {
  const t = useT();
  return (
    <Badge variant="outline" className={cn("gap-1 font-normal", TONE[status], className)}>
      {ICON[status]}
      {t(`status.${status}`)}
    </Badge>
  );
}

