"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  createColumnHelper,
  
} from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { HugeiconsIcon } from "@hugeicons/react";
import { RefreshIcon, EyeIcon, Alert02Icon } from "@hugeicons/core-free-icons";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { DataTable, type DataTableColumns, type DataTableMeta } from "@/components/shared/data-table";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { formatDateTime, formatDuration, OCR_STATUS_LABEL } from "@/lib/formatters";
import type { Document, OcrJob, OcrStatus } from "@/lib/types";

/**
 * Extraction queue on the shared DataTable (spec §6/§12): search, status/
 * category/date filters, sorting and pagination in one reusable design.
 * Status filter persists in the URL (spec §8); data comes only from the
 * central mock repository.
 */

type JobRow = {
  job: OcrJob;
  doc?: Document;
};

const columnHelper = createColumnHelper<JobRow>();
const STATUS_OPTIONS = Object.keys(OCR_STATUS_LABEL) as OcrStatus[];


export function ExtractionQueuePage() {
  const version = useDataVersion();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const statusFilter = (searchParams.get("status") as OcrStatus | null) ?? "all";
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const jobsQuery = useMockQuery(() => getApi().ocr.listJobs(), [version, refreshKey]);
  const docsQuery = useMockQuery(() => getApi().documents.searchAll(""), [version, refreshKey]);
  const docsById = React.useMemo(
    () => new Map((docsQuery.data ?? []).map((d) => [d.id, d])),
    [docsQuery.data],
  );

  const rows = React.useMemo(() => {
    let list = (jobsQuery.data ?? []).map((job) => ({ job, doc: docsById.get(job.documentId) }));
    if (statusFilter !== "all") list = list.filter((r) => r.job.status === statusFilter);
    if (categoryFilter !== "all") {
      list = list.filter((r) => r.doc?.category === categoryFilter);
    }
    if (fromDate) list = list.filter((r) => r.job.createdAt.slice(0, 10) >= fromDate);
    if (toDate) list = list.filter((r) => r.job.createdAt.slice(0, 10) <= toDate);
    return list;
  }, [jobsQuery.data, docsById, statusFilter, categoryFilter, fromDate, toDate]);

  const retry = async (row: JobRow) => {
    try {
      await getApi().ocr.retry(row.job.id);
      toast.success(`Retry queued (attempt ${row.job.attempt + 1}).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Retry failed.");
    }
  };

  const setStatusFilter = (next: OcrStatus | "all") => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("status");
    else params.set("status", next);
    const query = params.toString();
    router.replace(query ? `${ROUTES.extraction}?${query}` : ROUTES.extraction, { scroll: false });
  };

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (categoryFilter !== "all" ? 1 : 0) +
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0);

  const filters = (
    <>
      <Select value={statusFilter} onValueChange={(v) => setStatusFilter((v ?? "all") as OcrStatus | "all")}>
        <SelectTrigger className="w-full sm:w-44" aria-label="Filter by status">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {STATUS_OPTIONS.map((status) => (
            <SelectItem key={status} value={status}>
              {OCR_STATUS_LABEL[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? "all")}>
        <SelectTrigger className="w-full sm:w-40" aria-label="Filter by category">
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All categories</SelectItem>
          {["invoice", "receipt", "form", "report", "other"].map((category) => (
            <SelectItem key={category} value={category} className="capitalize">
              {category}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="date"
        value={fromDate}
        max={toDate || undefined}
        onChange={(e) => setFromDate(e.currentTarget.value)}
        aria-label="Submitted from"
        className="w-full sm:w-36"
      />
      <Input
        type="date"
        value={toDate}
        min={fromDate || undefined}
        onChange={(e) => setToDate(e.currentTarget.value)}
        aria-label="Submitted to"
        className="w-full sm:w-36"
      />
    </>
  );

  const columns = React.useMemo<DataTableColumns<JobRow>>(
    () => [
      columnHelper.accessor("job.id", {
        header: "Job",
        cell: (info) => <span className="font-mono text-[11px]">{info.getValue()}</span>,
        meta: { headerName: "Job ID" } satisfies DataTableMeta,
      }),
      columnHelper.accessor((row) => row.doc?.name ?? "", {
        id: "file",
        header: "File",
        cell: ({ row }) =>
          row.original.doc ? (
            <Link
              href={ROUTES.documentDetail(row.original.doc.id)}
              className="block max-w-[240px] truncate rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              lang="und"
              title={row.original.doc.name}
            >
              {row.original.doc.name}
            </Link>
          ) : (
            <span className="text-muted-foreground italic">document deleted</span>
          ),
        meta: { headerName: "File" } satisfies DataTableMeta,
      }),
      columnHelper.accessor("job.createdAt", {
        header: "Submitted",
        cell: (info) => <span className="whitespace-nowrap text-xs">{formatDateTime(info.getValue())}</span>,
        meta: {
          headerClassName: "hidden md:table-cell",
          cellClassName: "hidden md:table-cell",
          headerName: "Submitted",
        } satisfies DataTableMeta,
      }),
      columnHelper.accessor("job.updatedAt", {
        header: "Updated",
        cell: (info) => <span className="whitespace-nowrap text-xs">{formatDateTime(info.getValue())}</span>,
        meta: {
          headerClassName: "hidden sm:table-cell",
          cellClassName: "hidden sm:table-cell",
          headerName: "Updated",
        } satisfies DataTableMeta,
      }),
      columnHelper.accessor("job.status", {
        header: "Status",
        cell: ({ row }) => <DocumentStatusBadge status={row.original.job.status} className="text-[10px]" />,
        meta: { searchable: false, headerName: "Status" } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "details",
        header: "Details",
        cell: ({ row }) =>
          row.original.job.errorMessage ? (
            <p className="flex max-w-[280px] items-start gap-1 text-[11px] text-red-600 dark:text-red-400">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="mt-0.5 size-3 shrink-0" />
              {row.original.job.errorMessage}
            </p>
          ) : row.original.job.durationMs ? (
            <p className="text-[11px] text-muted-foreground">
              Took {formatDuration(row.original.job.durationMs)}
            </p>
          ) : (
            <span className="text-[11px] text-muted-foreground">—</span>
          ),
        meta: {
          searchable: false,
          headerClassName: "hidden lg:table-cell",
          cellClassName: "hidden lg:table-cell",
          headerName: "Details",
        } satisfies DataTableMeta,
      }),
      columnHelper.display({
        id: "actions",
        header: "Actions",
        meta: { searchable: false, headerName: "Actions" } satisfies DataTableMeta,
        cell: ({ row }) => {
          const { job, doc } = row.original;
          const busy = ["queued", "processing"].includes(job.status);
          return (
            <div className="flex justify-end gap-1">
              {doc ? (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Open result document"
                  render={<Link href={ROUTES.documentDetail(doc.id)} />}
                >
                  <HugeiconsIcon icon={EyeIcon} strokeWidth={2} className="size-3.5" />
                </Button>
              ) : (
                <Button size="icon-xs" variant="ghost" disabled aria-label="Document deleted">
                  <HugeiconsIcon icon={EyeIcon} strokeWidth={2} className="size-3.5" />
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || job.status === "completed"}
                onClick={() => void retry(row.original)}
              >
                <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-3.5" />
                Retry
              </Button>
            </div>
          );
        },
      }),
    ],
    [],
  );

  return (
    <AppPageLayout>
      <DataTable<JobRow>
        data={rows}
        columns={columns}
        loading={jobsQuery.loading || docsQuery.loading}
        error={jobsQuery.error}
        onRefresh={() => setRefreshKey((k) => k + 1)}
        searchPlaceholder="Search jobs, files, errors…"
        filters={filters}
        activeFilterCount={activeFilterCount}
        onFiltersReset={() => {
          setStatusFilter("all");
          setCategoryFilter("all");
          setFromDate("");
          setToDate("");
        }}
        density="compact"
        rowId={(row) => row.job.id}
        emptyTitle={statusFilter === "all" ? "No jobs yet" : `No ${OCR_STATUS_LABEL[statusFilter as OcrStatus]} jobs`}
        emptyDescription={
          statusFilter === "all"
            ? "Run OCR from the Documents browser or the OCR Workspace to create simulated jobs."
            : "Try a different filter combination."
        }
        onRowClick={(row) => {
          if (row.doc) router.push(ROUTES.documentDetail(row.doc.id));
        }}
      />
    </AppPageLayout>
  );
}
