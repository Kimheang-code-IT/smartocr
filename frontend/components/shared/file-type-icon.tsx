import { HugeiconsIcon } from "@hugeicons/react";
import {
  Folder01Icon,
  FolderClosedIcon,
  Pdf02Icon,
  Image02Icon,
  File02Icon,
  Csv02Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { fileTypeBucket } from "@/lib/formatters";

/**
 * Distinguishes the SOURCE file type (pdf/png/csv…) from the classified OCR
 * category (invoice/receipt/form) — spec §5.1.8.
 */
export function FileTypeIcon({
  mimeType,
  name,
  folder = false,
  className,
}: {
  mimeType?: string;
  name?: string;
  folder?: boolean;
  className?: string;
}) {
  if (folder) {
    return (
      <HugeiconsIcon
        icon={FolderClosedIcon}
        strokeWidth={2}
        className={cn("size-4 text-amber-600 dark:text-amber-400", className)}
      />
    );
  }
  const bucket = fileTypeBucket({ mimeType: mimeType ?? "", name: name ?? "" });
  const icon =
    bucket === "pdf"
      ? Pdf02Icon
      : bucket === "image"
        ? Image02Icon
        : bucket === "spreadsheet"
          ? Csv02Icon
          : File02Icon;
  return (
    <HugeiconsIcon
      icon={icon}
      strokeWidth={2}
      className={cn(
        "size-4 text-muted-foreground",
        bucket === "pdf" && "text-red-500",
        bucket === "image" && "text-violet-500",
        bucket === "spreadsheet" && "text-emerald-600",
        className,
      )}
    />
  );
}

export { Folder01Icon };
