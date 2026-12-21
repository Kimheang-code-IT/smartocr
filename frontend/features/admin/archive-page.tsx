"use client";

import * as React from "react";
import { toast } from "sonner";
import { createColumnHelper } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { HugeiconsIcon } from "@hugeicons/react";
import { ArchiveRestoreIcon, DeleteThrowIcon, Folder01Icon } from "@hugeicons/core-free-icons";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useApiMutation, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { formatBytes, formatDateTime } from "@/lib/formatters";
import type { FileSystemItem, Folder } from "@/lib/types";
import { fileExtension } from "@/lib/formatters";

/**
 * Archive (Administration module, ERPNext "deleted documents" style):
 * lists every trashed folder + document from the shared store and offers
 * Restore / Delete permanently — reusing the documents repository so counts
 * stay consistent across the app.
 */

const columnHelper = createColumnHelper<FileSystemItem>();

function isFolderItem(item: FileSystemItem): item is Folder {
  return item.kind === "folder";
}

export function ArchivePage() {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const archiveQuery = useMockQuery(() => getApi().admin.listArchive(), [version, refreshKey]);
  const { pending, run } = useApiMutation();

  const [kindFilter, setKindFilter] = React.useState("all");
  const [deleteTarget, setDeleteTarget] = React.useState<FileSystemItem | null>(null);

  const rows = React.useMemo(() => {
    let list = [...(archiveQuery.data ?? [])];
    if (kindFilter !== "all") list = list.filter((item) => item.kind === kindFilter);
    return list.sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? ""));
  }, [archiveQuery.data, kindFilter]);

  const restore = async (item: FileSystemItem) => {
    const ok = await run(() => getApi().documents.restore([item.id]));
    if (ok !== undefined) toast.success(`"${item.name}" restored`);
  };

  const deletePermanently = async () => {
    if (!deleteTarget) return;
    const ok = await run(() => getApi().documents.removePermanently([deleteTarget.id]));
    if (ok !== undefined) {
      toast.success(`"${deleteTarget.name}" deleted permanently`);
      setDeleteTarget(null);
    }
  };

  const columns = React.useMemo<DataTableColumns<FileSystemItem>>(
    () => [
      columnHelper.accessor("name", {
        header: "Item",
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2.5">
            <HugeiconsIcon
              icon={isFolderItem(row.original) ? Folder01Icon : ArchiveRestoreIcon}
              strokeWidth={2}
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0">
              <span className="block truncate font-medium">{row.original.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {isFolderItem(row.original)
                  ? "Folder"
                  : `${fileExtension(row.original.name)} · ${formatBytes(row.original.sizeBytes)}`}
              </span>
            </span>
          </div>
        ),
        meta: { headerName: "Item" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("kind", {
        header: "Type",
        cell: (info) => (
          <Badge variant="outline" className="border-transparent bg-slate-500/15 font-normal capitalize">
            {info.getValue()}
          </Badge>
        ),
        meta: { searchable: false, headerName: "Type" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("trashedAt", {
        header: "Archived",
        cell: (info) => (
          <span className="whitespace-nowrap text-xs">{info.getValue() ? formatDateTime(info.getValue()) : "—"}</span>
        ),
        meta: { searchable: false, headerName: "Archived" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("updatedAt", {
        header: "Last modified",
        cell: (info) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {formatDateTime(info.getValue())}
          </span>
        ),
        meta: { searchable: false, headerName: "Last modified", headerClassName: "hidden lg:table-cell", cellClassName: "hidden lg:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "Actions",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => void restore(item)}
              >
                <HugeiconsIcon icon={ArchiveRestoreIcon} strokeWidth={2} className="size-3.5" />
                Restore
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-700 dark:text-red-300"
                disabled={pending}
                onClick={() => setDeleteTarget(item)}
              >
                <HugeiconsIcon icon={DeleteThrowIcon} strokeWidth={2} className="size-3.5" />
                Delete
              </Button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending],
  );

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-4">
          <h1 className="text-lg font-semibold">Archive</h1>
          <p className="text-sm text-muted-foreground">
            Archived (trashed) folders and documents. Restore puts them back where they were; deletion is permanent.
          </p>
        </div>
        <DataTable<FileSystemItem>
          data={rows}
          columns={columns}
          loading={archiveQuery.loading}
          error={archiveQuery.error}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          searchPlaceholder="Search archived items by name…"
          filters={
            <Select value={kindFilter} onValueChange={(v) => setKindFilter(v ?? "all")}>
              <SelectTrigger className="w-full sm:w-36" aria-label="Filter by type">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="folder">Folders</SelectItem>
                <SelectItem value="file">Documents</SelectItem>
              </SelectContent>
            </Select>
          }
          activeFilterCount={kindFilter !== "all" ? 1 : 0}
          onFiltersReset={() => setKindFilter("all")}
          density="compact"
          rowId={(item) => item.id}
          emptyTitle="Archive is empty"
          emptyDescription="Trashed folders and documents appear here. Nothing has been archived yet."
        />
      </div>

      {/* Delete permanently confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.name}” permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              Deleted items are gone from the demo workspace immediately and cannot be
              restored. Consider restoring the item instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void deletePermanently()}>
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  );
}
