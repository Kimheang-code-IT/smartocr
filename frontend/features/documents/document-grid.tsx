"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Checkbox } from "@/components/ui/checkbox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreVerticalCircle01Icon, Folder01Icon, File02Icon } from "@hugeicons/core-free-icons";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, formatRelative } from "@/lib/formatters";
import { ROUTES } from "@/lib/config/env";
import { ContextMenuItems, ItemMenuItems, useItemActions } from "@/features/documents/item-menu";
import type { FileSystemItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Grid view (spec §5.1.5): same filtered/sorted data and the same actions as
 * the list view; switching views never resets the folder or selection.
 */
export function DocumentGrid({
  items,
  selected,
  onToggleSelect,
  onPreview,
  onRename,
  onMove,
  onTrash,
  onDestroyForever,
  onAfterMutate,
  trashed,
}: {
  items: FileSystemItem[];
  selected: Set<string>;
  onToggleSelect: (id: string, checked: boolean) => void;
  onPreview: (item: FileSystemItem) => void;
  onRename: (item: FileSystemItem) => void;
  onMove: (items: FileSystemItem[]) => void;
  onTrash: (items: FileSystemItem[]) => void;
  onDestroyForever: (items: FileSystemItem[]) => void;
  onAfterMutate: () => void;
  trashed?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {items.map((item) => (
        <GridCard
          key={item.id}
          item={item}
          checked={selected.has(item.id)}
          onToggleSelect={onToggleSelect}
          onPreview={onPreview}
          onRename={onRename}
          onMove={onMove}
          onTrash={onTrash}
          onDestroyForever={onDestroyForever}
          onAfterMutate={onAfterMutate}
          trashed={trashed}
        />
      ))}
    </div>
  );
}

function GridCard({
  item,
  checked,
  onToggleSelect,
  onPreview,
  onRename,
  onMove,
  onTrash,
  onDestroyForever,
  onAfterMutate,
  trashed,
}: {
  item: FileSystemItem;
  checked: boolean;
  onToggleSelect: (id: string, checked: boolean) => void;
  onPreview: (item: FileSystemItem) => void;
  onRename: (item: FileSystemItem) => void;
  onMove: (items: FileSystemItem[]) => void;
  onTrash: (items: FileSystemItem[]) => void;
  onDestroyForever: (items: FileSystemItem[]) => void;
  onAfterMutate: () => void;
  trashed?: boolean;
}) {
  const isFolder = item.kind === "folder";
  const doc = item.kind === "file" ? item : undefined;
  const router = useRouter();
  const actions = useItemActions({
    item,
    trashed,
    onPreview: doc ? () => onPreview(item) : undefined,
    onRename: () => onRename(item),
    onMove: () => onMove([item]),
    onTrash: () => onTrash([item]),
    onDestroyForever: () => onDestroyForever([item]),
    onAfterMutate,
  });

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            className={cn(
              "group relative flex flex-col gap-2 rounded-xl border bg-card p-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring",
              checked && "border-primary bg-primary/5",
            )}
            onDoubleClick={() => {
              if (trashed) return;
              if (isFolder) router.push(`${ROUTES.documents}?folderId=${item.id}`);
              else onPreview(item);
            }}
          />
        }
      >
        <div className="flex items-start gap-2">
          <Checkbox
            checked={checked}
            onCheckedChange={(c) => onToggleSelect(item.id, c === true)}
            aria-label={`Select ${item.name}`}
            className="mt-0.5"
          />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="ml-auto opacity-0 transition-opacity group-hover:opacity-100 group-data-focus-visible:opacity-100 aria-expanded:opacity-100"
                  aria-label={`Actions for ${item.name}`}
                />
              }
            >
              <HugeiconsIcon icon={MoreVerticalCircle01Icon} strokeWidth={2} className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <ItemMenuItems actions={actions} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex min-h-[64px] flex-col items-center justify-center gap-1.5 py-1">
          {isFolder ? (
            <Link
              href={`${ROUTES.documents}?folderId=${item.id}`}
              className="flex flex-col items-center gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-10 text-amber-500 dark:text-amber-400" />
            </Link>
          ) : (
            <button
              type="button"
              className="flex flex-col items-center gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onPreview(item)}
            >
              <HugeiconsIcon icon={File02Icon} strokeWidth={2} className="hidden size-10 text-muted-foreground" />
              <FileTypeIcon mimeType={doc?.mimeType} name={doc?.name} className="size-10" />
            </button>
          )}
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-medium" lang="und" title={item.name}>
            {item.name}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {isFolder ? "Folder" : formatBytes(doc?.sizeBytes ?? 0)} · {formatRelative(item.updatedAt)}
          </p>
        </div>
        {doc ? <DocumentStatusBadge status={doc.ocrStatus} className="w-fit text-[10px]" /> : null}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ContextMenuItems actions={actions} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
