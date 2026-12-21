"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  createColumnHelper,
  
} from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  TrashIcon,
  Cancel01Icon,
  Upload01Icon,
  Add01Icon,
  SortByDown01Icon,
  ArrowUp01Icon,
  ArrowDown01Icon,
  GridViewIcon,
  ListViewIcon,
  MoreVerticalCircle01Icon,
  Folder01Icon,
  Alert02Icon,
} from "@hugeicons/core-free-icons";
import { DocumentsFilterMenu } from "@/features/documents/filter-menu";
import { DocumentGrid } from "@/features/documents/document-grid";
import { NewFolderDialog, RenameDialog, MoveDialog } from "@/features/documents/dialogs";
import { UploadDialog } from "@/features/documents/upload-dialog";
import { DocumentPreviewSheet } from "@/features/documents/preview-sheet";
import { ItemMenuItems, useItemActions } from "@/features/documents/item-menu";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { EmptyState } from "@/components/shared/states";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { CATEGORY_LABEL, formatBytes, formatRelative } from "@/lib/formatters";
import type {
  FileBrowserQuery,
  FileSystemItem,
  Folder,
  Preferences,
} from "@/lib/types";
import type { RowSelectionState } from "@tanstack/react-table";
import {
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

/**
 * Google Drive-like Documents browser (spec §5/§12) on the shared DataTable
 * in SERVER mode: the central mock repository paginates/sorts/filters via
 * `queryFileSystem`, and the same data feeds the grid view. Every action
 * mutates the shared store so dashboard/reports/OCR reflect the change.
 */

const PAGE_SIZE = 10;
const columnHelper = createColumnHelper<FileSystemItem>();

function modifiedRange(modified: DocumentsFilterState["modified"]): { from?: string; to?: string } {
  if (modified === "any") return {};
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (modified === "today") return { from: iso(now), to: iso(now) };
  const days = modified === "week" ? 7 : 30;
  return { from: iso(new Date(now.getTime() - days * 86_400_000)), to: iso(now) };
}

export type DocumentsFilterState = {
  type?: FileBrowserQuery["type"];
  ownerId?: string;
  source?: FileBrowserQuery["source"];
  ocrStatus?: FileBrowserQuery["ocrStatus"];
  modified: "any" | "today" | "week" | "month";
};

const EMPTY_FILTERS: DocumentsFilterState = { modified: "any" };

export function DocumentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const version = useDataVersion();
  const folderId = searchParams.get("folderId") || null;
  const trashed = searchParams.get("trashed") === "1";
  const openUploadOnMount = searchParams.get("upload") === "1";

  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput);
  const [filters, setFilters] = React.useState<DocumentsFilterState>(EMPTY_FILTERS);
  const [sortBy, setSortBy] = React.useState<FileBrowserQuery["sortBy"]>("name");
  const [sortDirection, setSortDirection] = React.useState<FileBrowserQuery["sortDirection"]>("asc");
  const [page, setPage] = React.useState(1);
  const [viewOverride, setViewOverride] = React.useState<"list" | "grid" | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  const [newFolderOpen, setNewFolderOpen] = React.useState(false);
  const [uploadOpen, setUploadOpen] = React.useState(openUploadOnMount);
  const [renameItem, setRenameItem] = React.useState<FileSystemItem | null>(null);
  const [moveItems, setMoveItems] = React.useState<FileSystemItem[]>([]);
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [confirmTrash, setConfirmTrash] = React.useState<FileSystemItem[] | null>(null);
  const [confirmDestroy, setConfirmDestroy] = React.useState<FileSystemItem[] | null>(null);

  const prefs = useMockQuery(() => getApi().preferences.get(), []);
  const users = useMockQuery(() => getApi().auth.listUsers(), []);
  const ownersById = React.useMemo(
    () => new Map((users.data ?? []).map((u) => [u.id, u.name])),
    [users.data],
  );

  // View preference is derived until the user explicitly toggles (no effect).
  const view: "list" | "grid" = viewOverride ?? prefs.data?.defaultDocumentsView ?? "list";
  const viewMode = trashed ? "list" : view;

  // Re-open the upload dialog whenever the ?upload=1 param reappears.
  const uploadParam = openUploadOnMount;
  const [uploadParamSeen, setUploadParamSeen] = React.useState(uploadParam);
  if (uploadParam !== uploadParamSeen) {
    setUploadParamSeen(uploadParam);
    setUploadOpen(uploadParam);
  }

  // Reset selection + page whenever the browsing context changes (spec §5.4).
  const range = modifiedRange(filters.modified);
  const queryKey = JSON.stringify({
    folderId, trashed, search, filters, sortBy, sortDirection,
  });
  const [lastResetKey, setLastResetKey] = React.useState(queryKey);
  if (queryKey !== lastResetKey) {
    setLastResetKey(queryKey);
    setSelected(new Set());
    setPage(1);
  }

  const query: FileBrowserQuery = {
    parentId: trashed ? (folderId ?? null) : folderId,
    search: search.trim() || undefined,
    type: filters.type,
    ownerId: filters.ownerId,
    source: filters.source,
    ocrStatus: filters.ocrStatus,
    modifiedFrom: range.from,
    modifiedTo: range.to,
    sortBy,
    sortDirection,
    page,
    pageSize: PAGE_SIZE,
    includeTrashed: trashed,
  };

  const listing = useMockQuery(() => getApi().documents.list(query), [JSON.stringify(query), version]);
  const pathQuery = useMockQuery(() => getApi().documents.getPath(folderId), [folderId, version]);

  const items = listing.data?.items ?? [];
  const activeFilterCount =
    (filters.type ? 1 : 0) +
    (filters.ownerId ? 1 : 0) +
    (filters.source ? 1 : 0) +
    (filters.ocrStatus ? 1 : 0) +
    (filters.modified !== "any" ? 1 : 0);

  const onRowSelectionChange = (state: RowSelectionState) => {
    setSelected(new Set(Object.keys(state).filter((id) => state[id])));
  };

  const selectedItems = items.filter((i) => selected.has(i.id));

  const changeView = async (next: "list" | "grid") => {
    setViewOverride(next);
    if (prefs.data) {
      const nextPrefs: Preferences = { ...prefs.data, defaultDocumentsView: next };
      try {
        await getApi().preferences.set(nextPrefs);
      } catch {
        // Preference persistence is best-effort in the demo.
      }
    }
  };

  // Dialog-opening callbacks (used by the table columns, grid and dialogs).
  // Dialog-opening callbacks. Mutations bump the shared store version, so
  // queries refresh automatically; stale selections are pruned by deriving
  // rowSelection from the current items (no effect needed).
  const rowSelection: RowSelectionState = Object.fromEntries(
    [...selected]
      .filter((id) => items.some((i) => i.id === id))
      .map((id) => [id, true]),
  );
  const afterMutate = () => {};
  const openPreview = (item: FileSystemItem) => setPreviewId(item.id);
  const openRename = (item: FileSystemItem) => setRenameItem(item);
  const openMove = (items: FileSystemItem[]) => setMoveItems(items);
  const queueTrash = (items: FileSystemItem[]) => setConfirmTrash(items);
  const queueDestroy = (items: FileSystemItem[]) => setConfirmDestroy(items);

  const setFiltersAndReset = (next: DocumentsFilterState) => {
    setFilters(next);
    setPage(1);
  };

  const onSortingChange = (updater: unknown) => {
    const next = updater as { id: string; desc: boolean }[];
    if (next.length === 0) {
      setSortBy("name");
      setSortDirection("asc");
      return;
    }
    const first = next[0]!;
    setSortBy(first.id as FileBrowserQuery["sortBy"]);
    setSortDirection(first.desc ? "desc" : "asc");
  };

  // Columns (React Compiler memoizes this automatically in app code that it
  // can compile; the grid/table re-render cheaply otherwise).
  const columns: DataTableColumns<FileSystemItem> = [
    columnHelper.accessor("name", {
        header: "Name",
        cell: ({ row }) => {
          const item = row.original;
          const isFolder = item.kind === "folder";
          const doc = item.kind === "file" ? item : undefined;
          if (isFolder) {
            return (
              <Link
                href={`${ROUTES.documents}?folderId=${item.id}`}
                className="flex min-w-0 max-w-[340px] items-center gap-2 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                lang="und"
                title={item.name}
              >
                <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate font-medium">{item.name}</span>
              </Link>
            );
          }
          return (
            <span className="flex min-w-0 max-w-[340px] items-center gap-2" lang="und" title={item.name}>
              <FileTypeIcon mimeType={doc?.mimeType} name={doc?.name} className="size-4 shrink-0" />
              <span className="truncate">{item.name}</span>
              {doc && doc.ocrStatus === "failed" ? (
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3.5 shrink-0 text-red-500" />
              ) : null}
            </span>
          );
        },
        meta: { headerName: "Name" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => ownersById.get(row.ownerId) ?? row.ownerId, {
        id: "owner",
        header: "Owner",
        enableSorting: false,
        meta: { headerName: "Owner", headerClassName: "hidden md:table-cell", cellClassName: "hidden md:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => (row.kind === "folder" ? "Folder" : CATEGORY_LABEL[row.category] ?? row.category), {
        id: "category",
        header: "Type",
        meta: { headerName: "Type", headerClassName: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("updatedAt", {
        header: "Modified",
        cell: (info) => (
          <span className="whitespace-nowrap text-xs" title={formatRelative(info.getValue())}>
            {formatRelative(info.getValue())}
          </span>
        ),
        meta: { headerName: "Modified", headerClassName: "hidden lg:table-cell", cellClassName: "hidden lg:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => (row.kind === "file" ? row.sizeBytes : -1), {
        id: "sizeBytes",
        header: "Size",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs">
            {row.original.kind === "file" ? formatBytes(row.original.sizeBytes) : "—"}
          </span>
        ),
        meta: { headerName: "Size", headerClassName: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => (row.kind === "file" ? row.ocrStatus : ""), {
        id: "ocrStatus",
        header: "OCR status",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.kind === "file" ? (
            <DocumentStatusBadge status={row.original.ocrStatus} className="text-[10px]" />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
        meta: { searchable: false, headerName: "OCR status" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => (
          <DocumentRowActions
            item={row.original}
            onPreview={openPreview}
            onRename={openRename}
            onMove={openMove}
            onTrash={queueTrash}
            onDestroyForever={queueDestroy}
            onAfterMutate={afterMutate}
          />
        ),
      }),
  ];

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col">
        {trashed ? (
          <div className="flex flex-wrap items-center gap-2 pb-3">
            <Badge variant="outline" className="gap-1 font-normal">
              <HugeiconsIcon icon={TrashIcon} strokeWidth={2} className="size-3.5" />
              Trash view
            </Badge>
            <Button variant="ghost" size="sm" onClick={() => router.push(ROUTES.documents)}>
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-4" />
              Back to my files
            </Button>
          </div>
        ) : null}

        <DataTable<FileSystemItem>
          data={items}
          columns={columns}
          loading={listing.loading}
          error={listing.error}
          onRefresh={afterMutate}
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder={trashed ? "Search trash…" : "Search this folder"}
          filters={
            trashed ? undefined : (
              <DocumentsFilterMenu
                filters={filters}
                onFiltersChange={setFiltersAndReset}
                owners={users.data ?? []}
                activeFilterCount={activeFilterCount}
              />
            )
          }
          activeFilterCount={activeFilterCount}
          onFiltersReset={() => setFiltersAndReset(EMPTY_FILTERS)}
          banner={
            selectedItems.length > 0 ? (
              <BulkActionsBar
                count={selectedItems.length}
                trashed={trashed}
                onClear={() => setSelected(new Set())}
                onMove={() => setMoveItems(selectedItems)}
                onTrash={() => setConfirmTrash(selectedItems)}
                onRestore={() => {
                  void (async () => {
                    try {
                      await getApi().documents.restore(selectedItems.map((i) => i.id));
                      toast.success(`Restored ${selectedItems.length} item(s)`);
                      afterMutate();
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Restore failed.");
                    }
                  })();
                }}
                onDestroyForever={() => setConfirmDestroy(selectedItems)}
              />
            ) : null
          }
          enableColumnVisibility={false}
          enableRowSelection={!trashed}
          rowSelection={rowSelection}
          onRowSelectionChange={onRowSelectionChange}
          sorting={[{ id: sortBy, desc: sortDirection === "desc" }]}
          onSortingChange={onSortingChange}
          manualSorting
          manualPagination
          pageCount={listing.data?.totalPages ?? 1}
          total={listing.data?.total}
          pagination={{ pageIndex: page - 1, pageSize: PAGE_SIZE }}
          onPaginationChange={(p) => setPage(Math.max(1, p.pageIndex + 1))}
          rowId={(item) => item.id}
          density="compact"
          emptyTitle={
            trashed
              ? "Trash is empty"
              : search
                ? "No files match your search"
                : activeFilterCount > 0
                  ? "No files match these filters"
                  : folderId
                    ? "This folder is empty"
                    : "Welcome to My Documents"
          }
          emptyDescription={
            trashed
              ? "Deleted items appear here and can be restored or removed forever."
              : search || activeFilterCount > 0
                ? "Try different keywords or clear some filters."
                : "Create a folder or upload a document to get started."
          }
          onRowClick={(item) => {
            if (trashed) return;
            if (item.kind === "folder") {
              router.push(`${ROUTES.documents}?folderId=${item.id}`);
            } else {
              setPreviewId(item.id);
            }
          }}
          toolbarActions={
            <>
              {!trashed ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button />}>
                    <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4" />
                    New
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onSelect={() => setNewFolderOpen(true)}>
                      <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4" />
                      New folder
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setUploadOpen(true)}>
                      <HugeiconsIcon icon={Upload01Icon} strokeWidth={2} className="size-4" />
                      Upload files
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {!trashed && folderId && pathQuery.data && pathQuery.data.length > 0 ? (
                <FolderActionsMenu
                  folder={pathQuery.data[pathQuery.data.length - 1]!}
                  onRenameFolder={(folder) => setRenameItem(folder)}
                  onTrashFolder={(folder) => setConfirmTrash([folder])}
                />
              ) : null}              {!trashed ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="outline" aria-label="Sort" />}>
                    <HugeiconsIcon icon={SortByDown01Icon} strokeWidth={2} className="size-4" />
                    <span className="hidden sm:inline">Sort</span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem
                      onSelect={() => {
                        setSortBy("name");
                        setSortDirection(sortDirection === "asc" ? "desc" : "asc");
                      }}
                    >
                      <HugeiconsIcon icon={sortDirection === "asc" ? ArrowUp01Icon : ArrowDown01Icon} strokeWidth={2} className="size-4" />
                      Name ({sortDirection === "asc" ? "A–Z" : "Z–A"})
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setSortBy("updatedAt");
                        setSortDirection(sortDirection === "asc" ? "desc" : "asc");
                      }}
                    >
                      Modified first / last
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setSortBy("name");
                        setSortDirection("asc");
                      }}
                    >
                      Reset sorting
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {!trashed ? (
                <div className="flex items-center rounded-lg border p-0.5" role="group" aria-label="View mode">
                  <Button
                    variant={viewMode === "list" ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label="List view"
                    aria-pressed={viewMode === "list"}
                    onClick={() => void changeView("list")}
                  >
                    <HugeiconsIcon icon={ListViewIcon} strokeWidth={2} className="size-4" />
                  </Button>
                  <Button
                    variant={viewMode === "grid" ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label="Grid view"
                    aria-pressed={viewMode === "grid"}
                    onClick={() => void changeView("grid")}
                  >
                    <HugeiconsIcon icon={GridViewIcon} strokeWidth={2} className="size-4" />
                  </Button>
                </div>
              ) : null}
              <Button variant="outline" onClick={() => router.push(`${ROUTES.documents}?trashed=1`)} aria-pressed={trashed}>
                <HugeiconsIcon icon={TrashIcon} strokeWidth={2} className="size-4" />
                <span className="hidden sm:inline">Trash</span>
              </Button>
            </>
          }
        />

        {viewMode === "grid" && !listing.loading && !listing.error ? (
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto pt-3">
            {items.length === 0 ? (
              <EmptyState
                icon={<HugeiconsIcon icon={Upload01Icon} strokeWidth={2} className="size-8" />}
                title="No items to show in grid view"
                description="Switch to list view for filters, or upload documents."
              />
            ) : (
              <DocumentGrid
                items={items}
                selected={selected}
                onToggleSelect={(id, checked) => {
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (checked) next.add(id);
                    else next.delete(id);
                    return next;
                  });
                }}
                onPreview={(item) => setPreviewId(item.id)}
                onRename={setRenameItem}
                onMove={setMoveItems}
                onTrash={setConfirmTrash}
                onDestroyForever={setConfirmDestroy}
                onAfterMutate={afterMutate}
                trashed={trashed}
              />
            )}
          </div>
        ) : null}
      </div>

      {/* Dialogs */}
      <NewFolderDialog
        open={newFolderOpen}
        onOpenChange={setNewFolderOpen}
        parentId={folderId}
        onCreated={() => afterMutate()}
      />
      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        parentId={folderId}
        defaultAutoRun={prefs.data?.ocrAutoRunOnUpload ?? false}
      />
      <RenameDialog item={renameItem} onOpenChange={(open) => !open && setRenameItem(null)} onRenamed={afterMutate} />
      <MoveDialog items={moveItems} onOpenChange={(open) => !open && setMoveItems([])} onMoved={afterMutate} />
      <DocumentPreviewSheet documentId={previewId} onOpenChange={(open) => !open && setPreviewId(null)} />

      <AlertDialog open={!!confirmTrash} onOpenChange={(open) => !open && setConfirmTrash(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Move {confirmTrash?.length === 1 ? `"${confirmTrash[0]?.name}"` : `${confirmTrash?.length} items`} to trash?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Trashed items disappear from the normal browser and can be restored from the
              Trash view. Folder contents are hidden together with the folder.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void (async () => {
                  if (!confirmTrash) return;
                  try {
                    await getApi().documents.trash(confirmTrash.map((i) => i.id));
                    toast.success(`Moved ${confirmTrash.length} item(s) to trash`);
                    afterMutate();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Move to trash failed.");
                  } finally {
                    setConfirmTrash(null);
                  }
                })();
              }}
            >
              Move to trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmDestroy} onOpenChange={(open) => !open && setConfirmDestroy(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete forever?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the mock record(s) and their OCR job history. It cannot
              be undone (local records only).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep in trash</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void (async () => {
                  if (!confirmDestroy) return;
                  try {
                    await getApi().documents.removePermanently(confirmDestroy.map((i) => i.id));
                    toast.success(`Deleted ${confirmDestroy.length} item(s) forever`);
                    afterMutate();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Delete failed.");
                  } finally {
                    setConfirmDestroy(null);
                  }
                })();
              }}
            >
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  );
}

/** Current-folder actions (moved from the former in-page breadcrumb). */
function FolderActionsMenu({
  folder,
  onRenameFolder,
  onTrashFolder,
}: {
  folder: Folder;
  onRenameFolder: (folder: Folder) => void;
  onTrashFolder: (folder: Folder) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Actions for folder ${folder.name}`} />
        }
      >
        <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-4" />
        <span className="hidden sm:inline max-w-[140px] truncate">{folder.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => onRenameFolder(folder)}>Rename folder</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => onTrashFolder(folder)}>
          Move folder to trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Row kebab menu wired to the page-level dialog callbacks. */
function DocumentRowActions({
  item,
  onPreview,
  onRename,
  onMove,
  onTrash,
  onDestroyForever,
  onAfterMutate,
}: {
  item: FileSystemItem;
  onPreview: (item: FileSystemItem) => void;
  onRename: (item: FileSystemItem) => void;
  onMove: (items: FileSystemItem[]) => void;
  onTrash: (items: FileSystemItem[]) => void;
  onDestroyForever: (items: FileSystemItem[]) => void;
  onAfterMutate: () => void;
}) {
  const actions = useItemActions({
    item,
    onPreview: item.kind === "file" ? () => onPreview(item) : undefined,
    onRename: () => onRename(item),
    onMove: () => onMove([item]),
    onTrash: () => onTrash([item]),
    onDestroyForever: () => onDestroyForever([item]),
    onAfterMutate,
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${item.name}`} />
        }
      >
        <HugeiconsIcon icon={MoreVerticalCircle01Icon} strokeWidth={2} className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <ItemMenuItems actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BulkActionsBar({
  count,
  onClear,
  onMove,
  onTrash,
  onRestore,
  onDestroyForever,
  trashed,
}: {
  count: number;
  onClear: () => void;
  onMove: () => void;
  onTrash: () => void;
  onRestore?: () => void;
  onDestroyForever?: () => void;
  trashed?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-primary/5 px-3 py-2">
      <Badge variant="secondary">{count} selected</Badge>
      {trashed ? (
        <>
          <Button size="sm" variant="outline" onClick={onRestore}>
            Restore
          </Button>
          <Button size="sm" variant="destructive" onClick={onDestroyForever}>
            Delete forever
          </Button>
        </>
      ) : (
        <>
          <Button size="sm" variant="outline" onClick={onMove}>
            Move
          </Button>
          <Button size="sm" variant="outline" disabled title="Bulk download is limited to individual file downloads from the preview menu.">
            Download
          </Button>
          <Button size="sm" variant="destructive" onClick={onTrash}>
            Trash
          </Button>
        </>
      )}
      <Button size="sm" variant="ghost" className="ml-auto" onClick={onClear}>
        Clear selection
      </Button>
    </div>
  );
}
