"use client";

import * as React from "react";
import { ArrowRight, Settings } from "lucide-react";
import { toast } from "sonner";

import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { downloadTextFile, toCsv } from "@/lib/formatters";
import type { AuditChange, AuditLogEntry, AuditSeverity } from "@/lib/types";
import {
  ExportButton,
  formatLogTime,
  inRange,
  LogSearch,
  LogTable,
  RangeMenu,
  RefreshButton,
  StackedCell,
  StatusDot,
  ViewMenu,
  type LogColumn,
  type LogRange,
  type LogTone,
} from "@/features/logs/log-table";

/**
 * Logs › Audit (Administration module): chronological record of who changed
 * what — seeded trail + every admin mutation performed in the demo is
 * appended by the mock service.
 */

/** Past-tense label and dot colour for each audit verb. */
const ACTION: Record<string, { label: string; tone: LogTone }> = {
  Create: { label: "Created", tone: "success" },
  Start: { label: "Started", tone: "success" },
  Review: { label: "Reviewed", tone: "info" },
  Update: { label: "Updated", tone: "info" },
  Archive: { label: "Archived", tone: "warning" },
  Cancel: { label: "Cancelled", tone: "warning" },
  Disable: { label: "Disabled", tone: "warning" },
  Enable: { label: "Enabled", tone: "success" },
  Fail: { label: "Failed", tone: "danger" },
  Revoke: { label: "Revoked", tone: "danger" },
  Delete: { label: "Deleted", tone: "danger" },
};

const SEVERITY: Record<AuditSeverity, { label: string; className: string }> = {
  info: { label: "Info", className: "text-muted-foreground" },
  warning: { label: "Warning", className: "text-amber-700 dark:text-amber-400" },
  critical: { label: "Critical", className: "text-red-700 dark:text-red-400" },
};

const isSystem = (entry: AuditLogEntry) =>
  entry.userId === "system" || entry.userName.toLowerCase() === "system";

/** Audit row + the actor's email resolved from the workspace user list. */
type AuditRow = AuditLogEntry & { actorEmail?: string };

/**
 * "Field  value" or "Field  old → new" for a single change; a list of
 * field names ("Name, Scopes +1") for several; `details` when absent.
 */
function ChangeCell({ entry }: { entry: AuditRow }) {
  const changes: AuditChange[] = entry.changes ?? [];
  if (changes.length === 0) {
    return (
      <span className="line-clamp-2 text-muted-foreground" lang="und">
        {entry.details}
      </span>
    );
  }
  const [first] = changes;
  if (changes.length === 1 && (first.to != null || first.from != null)) {
    return (
      <span className="flex min-w-0 items-center gap-2 whitespace-nowrap" title={entry.details}>
        <span className="text-muted-foreground">{first.field}</span>
        {first.from != null ? (
          <>
            <span className="max-w-32 truncate">{first.from}</span>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
          </>
        ) : null}
        <span className="max-w-40 truncate" lang="und">
          {first.to ?? "None"}
        </span>
      </span>
    );
  }
  const shown = changes.slice(0, 3).map((change) => change.field);
  const extra = changes.length - shown.length;
  return (
    <span className="block truncate text-muted-foreground" title={entry.details}>
      {shown.join(", ")}
      {extra > 0 ? ` +${extra}` : ""}
    </span>
  );
}

const COLUMNS: LogColumn<AuditRow>[] = [
  {
    id: "time",
    header: "Time",
    required: true,
    className: "w-44 whitespace-nowrap tabular-nums text-muted-foreground",
    cell: (entry) => formatLogTime(entry.at),
  },
  {
    id: "action",
    header: "Action",
    className: "w-36",
    cell: (entry) => {
      const action = ACTION[entry.action] ?? { label: entry.action, tone: "neutral" };
      return <StatusDot tone={action.tone}>{action.label}</StatusDot>;
    },
  },
  {
    id: "resource",
    header: "Resource",
    className: "w-72 max-w-72",
    cell: (entry) =>
      entry.resource ? (
        <span lang="und">
          <StackedCell primary={entry.resource} secondary={entry.doctype} />
        </span>
      ) : (
        <span className="whitespace-nowrap">{entry.doctype}</span>
      ),
  },
  {
    id: "change",
    header: "Change",
    className: "max-w-md",
    cell: (entry) => <ChangeCell entry={entry} />,
  },
  {
    id: "severity",
    header: "Severity",
    className: "w-28",
    cell: (entry) => (
      <span className={SEVERITY[entry.severity].className}>
        {SEVERITY[entry.severity].label}
      </span>
    ),
  },
  {
    id: "changedBy",
    header: "Changed by",
    className: "w-64",
    cell: (entry) => (
      <span className="flex min-w-0 items-center gap-2.5">
        {isSystem(entry) ? (
          <Settings className="size-5 shrink-0 text-muted-foreground" />
        ) : (
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground uppercase">
            {entry.userName.trim()[0] ?? "U"}
          </span>
        )}
        <span className="truncate" title={entry.userName}>
          {isSystem(entry) ? "System" : (entry.actorEmail ?? entry.userName)}
        </span>
      </span>
    ),
  },
];

/**
 * `workspace` → Logs › Audit inside the workspace (admin service).
 * `platform`  → admin portal; goes through the guarded platform service.
 */
export function AuditLogsPage({ scope = "workspace" }: { scope?: "workspace" | "platform" }) {
  const version = useDataVersion();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const query = useMockQuery(async (): Promise<AuditRow[]> => {
    const api = getApi();
    const service = scope === "platform" ? api.platform : api.admin;
    const [entries, users] = await Promise.all([
      service.listAuditLogs(),
      service.listUsers().catch(() => []),
    ]);
    const emailById = new Map(users.map((user) => [user.id, user.email]));
    return entries.map((entry) => ({ ...entry, actorEmail: emailById.get(entry.userId) }));
  }, [version, refreshKey, scope]);

  const [search, setSearch] = React.useState("");
  const [range, setRange] = React.useState<LogRange>("all");
  // Severity stays available from View, hidden by default like the reference.
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set(["severity"]));
  const deferredSearch = React.useDeferredValue(search);

  const rows = React.useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();
    return (query.data ?? [])
      .filter((entry) => inRange(entry.at, range))
      .filter(
        (entry) =>
          !needle ||
          [
            entry.userName,
            entry.actorEmail,
            entry.resource,
            entry.doctype,
            entry.details,
            entry.action,
          ].some((field) => field?.toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [query.data, range, deferredSearch]);

  const oldest = query.data?.reduce<string | null>(
    (min, entry) => (!min || entry.at < min ? entry.at : min),
    null,
  );

  const exportCsv = () => {
    const csv = toCsv([
      ["time", "action", "resource", "type", "change", "severity", "changed_by"],
      ...rows.map((entry) => [
        entry.at,
        entry.action,
        entry.resource ?? "",
        entry.doctype,
        entry.details,
        entry.severity,
        entry.actorEmail ?? entry.userName,
      ]),
    ]);
    downloadTextFile("audit-log.csv", csv, "text/csv");
    toast.success(`Exported ${rows.length} audit entr${rows.length === 1 ? "y" : "ies"}.`);
  };

  return (
    <AppPageLayout scroll="fill">
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          title={scope === "platform" ? "Audit logs" : "Audit"}
          description={
            oldest
              ? `${scope === "platform" ? "Platform and workspace" : "Workspace"} changes. Complete history from ${new Intl.DateTimeFormat("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "UTC",
                }).format(new Date(oldest))}. Earlier history may be partial.`
              : "Workspace changes — documents, OCR runs, users and roles."
          }
          actions={
            <>
              <LogSearch
                value={search}
                onChange={setSearch}
                placeholder="Search people and resources"
              />
              <ViewMenu columns={COLUMNS} hidden={hidden} onHiddenChange={setHidden} />
              <RangeMenu value={range} onChange={setRange} />
              <ExportButton onClick={exportCsv} />
              <RefreshButton
                label="Refresh audit log"
                spinning={query.loading}
                onClick={() => setRefreshKey((key) => key + 1)}
              />
            </>
          }
        />
        <LogTable
          columns={COLUMNS}
          rows={rows}
          rowKey={(entry) => entry.id}
          hidden={hidden}
          loading={query.loading}
          error={query.error}
          onRetry={() => setRefreshKey((key) => key + 1)}
          emptyTitle={search || range !== "all" ? "No matching entries" : "No audit entries"}
          emptyDescription={
            search || range !== "all"
              ? "Try a different search or a wider date range."
              : "Workspace activity will appear here as it happens."
          }
        />
      </div>
    </AppPageLayout>
  );
}
