import type { OcrStatus } from "@/lib/types";
import { OCR_STATUS_LABEL } from "@/lib/formatters";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Tick02Icon,
  Loading03Icon,
  Clock01Icon,
  Alert02Icon,
  MultiplicationSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

/**
 * One status mapping utility for every screen (Documents table/grid, OCR
 * workspace, extraction queue, document detail). `synced`-style storage
 * metadata is intentionally not conflated with OCR success (spec §5.4).
 */

const TONE: Record<OcrStatus, string> = {
  not_processed: "border-transparent bg-muted text-muted-foreground",
  queued: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
  processing: "border-transparent bg-blue-500/15 text-blue-700 dark:text-blue-300",
  needs_review: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
  completed: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  failed: "border-transparent bg-red-500/15 text-red-700 dark:text-red-300",
};

const ICON: Record<OcrStatus, React.ReactNode> = {
  not_processed: <HugeiconsIcon icon={MultiplicationSignIcon} strokeWidth={2} className="size-3" />,
  queued: <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} className="size-3" />,
  processing: <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-3 animate-spin" />,
  needs_review: <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3" />,
  completed: <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-3" />,
  failed: <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3" />,
};

export function DocumentStatusBadge({
  status,
  className,
}: {
  status: OcrStatus;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn("gap-1 font-normal", TONE[status], className)}>
      {ICON[status]}
      {OCR_STATUS_LABEL[status]}
    </Badge>
  );
}
