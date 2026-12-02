"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  EyeIcon,
  Edit02Icon,
  MoveToIcon,
  Copy01Icon,
  Download01Icon,
  TrashIcon,
  Recycle01Icon,
  Delete02Icon,
  ComputerTerminalIcon,
  RoboticIcon,
  ExternalLinkIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { ROUTES } from "@/lib/config/env";
import { OCR_STATUS_LABEL } from "@/lib/formatters";
import type { Document, FileSystemItem } from "@/lib/types";
import { useAssistant } from "@/components/assistant/assistant-context";
import { getApi } from "@/lib/api/api-client";

/**
 * One source of truth for item actions (spec §5.2 row menus): shown in the
 * kebab DropdownMenu, the right-click ContextMenu and the grid card menus.
 * Folders get a different set than files; trashed items get restore/destroy.
 */

export type ItemMenuAction = {
  id: string;
  label: string;
  icon: React.ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
};

/** Download the stable demo fixture (or the session object URL) as a file. */
export async function downloadDocument(doc: Document): Promise<void> {
  const source = doc.localObjectUrl ?? doc.previewFixtureUrl;
  if (!source) {
    toast.error(`No downloadable file is attached to "${doc.name}".`);
    return;
  }
  try {
    const response = await fetch(source);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = doc.name;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch {
    toast.error(`Download failed for "${doc.name}".`);
  }
}

export function useItemActions(options: {
  item: FileSystemItem;
  trashed?: boolean;
  onPreview?: () => void;
  onRename?: () => void;
  onMove?: () => void;
  /** Opens a confirmation dialog in the page for trash / delete-forever. */
  onTrash?: () => void;
  onDestroyForever?: () => void;
  onAfterMutate?: () => void;
}) {
  const { item, trashed, onPreview, onRename, onMove, onTrash, onDestroyForever, onAfterMutate } = options;
  const router = useRouter();
  const { openAssistant } = useAssistant();

  const isFolder = item.kind === "folder";
  const doc = item.kind === "file" ? item : undefined;
  const busy = doc ? ["queued", "processing"].includes(doc.ocrStatus) : false;

  const mutate = React.useCallback(
    async (fn: () => Promise<unknown>, successMessage?: string) => {
      try {
        await fn();
        if (successMessage) toast.success(successMessage);
        onAfterMutate?.();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Action failed in the demo.");
      }
    },
    [onAfterMutate],
  );

  const api = getApi();
  const actions: ItemMenuAction[] = React.useMemo(() => {
    if (trashed) {
      return [
        {
          id: "restore",
          label: "Restore",
          icon: <HugeiconsIcon icon={Recycle01Icon} strokeWidth={2} className="size-4" />,
          onSelect: () =>
            void mutate(
              () => api.documents.restore([item.id]),
              `Restored "${item.name}"`,
            ),
        },
        {
          id: "destroy",
          label: "Delete forever",
          icon: <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-4" />,
          destructive: true,
          onSelect: onDestroyForever,
        },
      ];
    }

    const common: ItemMenuAction[] = [
      {
        id: "open",
        label: "Open",
        icon: <HugeiconsIcon icon={ExternalLinkIcon} strokeWidth={2} className="size-4" />,
        onSelect: () =>
          isFolder
            ? router.push(`${ROUTES.documents}?folderId=${item.id}`)
            : router.push(ROUTES.documentDetail(item.id)),
      },
      {
        id: "rename",
        label: "Rename",
        icon: <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} className="size-4" />,
        onSelect: onRename,
      },
      {
        id: "move",
        label: "Move…",
        icon: <HugeiconsIcon icon={MoveToIcon} strokeWidth={2} className="size-4" />,
        onSelect: onMove,
      },
      {
        id: "copy",
        label: "Make a copy",
        icon: <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-4" />,
        onSelect: () =>
          void mutate(
            () => api.documents.copy(item.id, item.parentId),
            `Copy of "${item.name}" created`,
          ),
      },
      {
        id: "trash",
        label: "Move to trash",
        icon: <HugeiconsIcon icon={TrashIcon} strokeWidth={2} className="size-4" />,
        destructive: true,
        separatorBefore: true,
        onSelect: onTrash,
      },
    ];

    if (isFolder) return common;

    const fileActions: ItemMenuAction[] = [
      ...(onPreview
        ? [
            {
              id: "preview",
              label: "Preview",
              icon: <HugeiconsIcon icon={EyeIcon} strokeWidth={2} className="size-4" />,
              onSelect: onPreview,
            },
          ]
        : []),
      {
        id: "run-ocr",
        label: busy ? `OCR ${OCR_STATUS_LABEL[doc?.ocrStatus ?? "not_processed"]}` : "Run OCR",
        icon: <HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-4" />,
        disabled: busy,
        onSelect: () =>
          void mutate(
            () => api.ocr.start(item.id),
            `OCR queued for "${item.name}"`,
          ),
      },
      {
        id: "ocr-workspace",
        label: "Open in OCR Workspace",
        icon: <HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} className="size-4" />,
        onSelect: () => router.push(`${ROUTES.ocr}?documentId=${item.id}`),
      },
      {
        id: "download",
        label: "Download",
        icon: <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-4" />,
        onSelect: () => void downloadDocument(doc!),
      },
      {
        id: "ask-ai",
        label: "Ask AI about this",
        icon: <HugeiconsIcon icon={RoboticIcon} strokeWidth={2} className="size-4" />,
        onSelect: () => openAssistant({ documentId: item.id, documentName: item.name }),
      },
      ...common,
    ];
    return fileActions;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.name, trashed, busy, doc?.ocrStatus, isFolder]);

  return actions;
}

export function ItemMenuItems({ actions }: { actions: ItemMenuAction[] }) {
  return (
    <>
      {actions.map((action, index) => (
        <React.Fragment key={action.id}>
          {action.separatorBefore && index > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem
            disabled={action.disabled}
            variant={action.destructive ? "destructive" : "default"}
            onSelect={action.onSelect}
          >
            {action.icon}
            {action.label}
          </DropdownMenuItem>
        </React.Fragment>
      ))}
    </>
  );
}

export function ContextMenuItems({ actions }: { actions: ItemMenuAction[] }) {
  return (
    <>
      {actions.map((action, index) => (
        <React.Fragment key={action.id}>
          {action.separatorBefore && index > 0 ? <ContextMenuSeparator /> : null}
          <ContextMenuItem
            disabled={action.disabled}
            variant={action.destructive ? "destructive" : "default"}
            onSelect={action.onSelect}
          >
            {action.icon}
            {action.label}
          </ContextMenuItem>
        </React.Fragment>
      ))}
    </>
  );
}
