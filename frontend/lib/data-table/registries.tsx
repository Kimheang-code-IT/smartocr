import * as React from "react";
import {
  ArrowDown,
  ArrowUpDown,
  ArrowUp,
  Ban,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleAlert,
  Columns3,
  Download,
  Ellipsis,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPercentage,
  getFormatSettings,
} from "@/lib/data-table/format";
import type { FilterValue, TableQueryResult, TableQuery, TableSummary } from "@/lib/data-table/query-engine";
import type { TableConfig } from "@/lib/data-table/schema";

// Re-exports so components can resolve every capability from one registry
// module (consumed by components/shared/json-data-table/table-footer.tsx).
export { formatCurrency, formatNumber } from "@/lib/data-table/format";

/**
 * DataTable registries.
 *
 * JSON configuration files reference capabilities by identifier; everything
 * executable lives here. Unknown identifiers produce clear configuration
 * validation errors — never silent fallbacks. Extend via the exported
 * `register…` functions (see docs/data-table.md).
 */

export class ConfigError extends Error {
  constructor(message: string) {
    super(`[DataTable config] ${message}`);
    this.name = "ConfigError";
  }
}

// ── Icons (Lucide) ─────────────────────────────────────────────────────────

const builtInIcons: Record<string, LucideIcon> = {
  RefreshCw,
  RotateCcw,
  Ellipsis,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Ban,
  Search,
  X,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Columns3,
  ExternalLink,
  CircleAlert,
  ShieldCheck,
  Download,
  FileSpreadsheet,
  FileText,
};

const iconRegistry = new Map<string, LucideIcon>(Object.entries(builtInIcons));

export function registerIcons(icons: Record<string, LucideIcon>): void {
  for (const [name, icon] of Object.entries(icons)) iconRegistry.set(name, icon);
}

export function getIcon(name: string): LucideIcon {
  const icon = iconRegistry.get(name);
  if (!icon) throw new ConfigError(`Unknown icon "${name}". Register it via registerIcons().`);
  return icon;
}

// ── Named formatters (value → display string) ──────────────────────────────

export type NamedFormatter = (value: unknown, row: Record<string, unknown>) => string;

const builtInFormatters: Record<string, NamedFormatter> = {
  tradeDirection: (value) =>
    typeof value === "string" && value.toUpperCase() === "IMPORT" ? "Import" : "Export",
  uppercase: (value) => (value == null ? "" : String(value).toUpperCase()),
  lowercase: (value) => (value == null ? "" : String(value).toLowerCase()),
  titleCase: (value) =>
    value == null
      ? ""
      : value
          .toString()
          .replace(/[-_]/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
};

const formatterRegistry = new Map<string, NamedFormatter>(Object.entries(builtInFormatters));

export function registerFormatters(formatters: Record<string, NamedFormatter>): void {
  for (const [name, fn] of Object.entries(formatters)) formatterRegistry.set(name, fn);
}

export function getFormatter(name: string): NamedFormatter {
  const fn = formatterRegistry.get(name);
  if (!fn) throw new ConfigError(`Unknown formatter "${name}". Register it via registerFormatters().`);
  return fn;
}

// ── Badge tones (value → tone class) ───────────────────────────────────────

const builtInTones: Record<string, string> = {
  neutral: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-transparent",
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-transparent",
  info: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-transparent",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-transparent",
  danger: "bg-red-500/15 text-red-700 dark:text-red-300 border-transparent",
};

const toneRegistry = new Map<string, string>(Object.entries(builtInTones));

export function registerBadgeTones(tones: Record<string, string>): void {
  for (const [name, cls] of Object.entries(tones)) toneRegistry.set(name, cls);
}

export function getBadgeTone(name: string): string {
  return toneRegistry.get(name) ?? toneRegistry.get("neutral")!;
}

// ── Cell renderers ─────────────────────────────────────────────────────────

export type CellRendererContext = {
  value: unknown;
  row: Record<string, unknown>;
  column: TableConfig["columns"][number];
  /** Render children with truncation + native tooltip. */
  truncate: (node: React.ReactNode) => React.ReactNode;
};

export type CellRenderer = (ctx: CellRendererContext) => React.ReactNode;

function truncateNode(node: React.ReactNode): React.ReactNode {
  if (node == null || node === "" || node === false) return node;
  return (
    <span className="block max-w-full truncate" title={typeof node === "string" ? node : undefined}>
      {node}
    </span>
  );
}

function statusTone(ctx: CellRendererContext, fallback: string): string {
  const raw = String(ctx.value ?? "");
  const mapped = ctx.column.tones?.[raw];
  return getBadgeTone(mapped ?? fallback);
}

const builtInRenderers: Record<string, CellRenderer> = {
  text: (ctx) => ctx.truncate(ctx.value == null ? "" : String(ctx.value)),
  number: (ctx) => {
    const num = Number(ctx.value);
    return <span className="tabular-nums">{Number.isFinite(num) ? formatNumber(num) : "—"}</span>;
  },
  currency: (ctx) => {
    const num = Number(ctx.value);
    if (!Number.isFinite(num)) return <span>—</span>;
    const currency =
      (ctx.column.currencyField ? String(ctx.row[ctx.column.currencyField] ?? "") : "") || undefined;
    return <span className="tabular-nums">{formatCurrency(num, currency)}</span>;
  },
  percentage: (ctx) => {
    const num = Number(ctx.value);
    return <span className="tabular-nums">{Number.isFinite(num) ? formatPercentage(num) : "—"}</span>;
  },
  date: (ctx) => <span className="whitespace-nowrap">{ctx.value ? formatDate(String(ctx.value)) : "—"}</span>,
  datetime: (ctx) => (
    <span className="whitespace-nowrap">{ctx.value ? formatDateTime(String(ctx.value)) : "—"}</span>
  ),
  boolean: (ctx) => <Badge variant="outline" className={getBadgeTone("neutral")}>{ctx.value ? "Yes" : "No"}</Badge>,
  status: (ctx) => {
    const raw = String(ctx.value ?? "—");
    return (
      <Badge variant="outline" className={statusTone(ctx, "neutral")}>
        {raw}
      </Badge>
    );
  },
  badge: (ctx) => (
    <Badge variant="outline" className={getBadgeTone(String(ctx.column.tones?.[String(ctx.value)] ?? "neutral"))}>
      {ctx.value == null ? "—" : String(ctx.value)}
    </Badge>
  ),
  link: (ctx) => {
    if (ctx.value == null || ctx.value === "") return <span>—</span>;
    const href = ctx.column.href?.replaceAll("{id}", String(ctx.row.id ?? "")) ?? "#";
    return (
      <a
        href={href}
        className="block max-w-full truncate font-medium underline-offset-4 hover:underline"
        title={String(ctx.value)}
      >
        {String(ctx.value)}
      </a>
    );
  },
  avatar: (ctx) => {
    const name = String(ctx.value ?? "");
    const initials = name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase();
    return (
      <span className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-[10px] font-medium text-sidebar-primary-foreground">
          {initials || "—"}
        </span>
        <span className="truncate">{name}</span>
      </span>
    );
  },
  image: (ctx) =>
    ctx.value ? (
      // eslint-disable-next-line @next/next/no-img-element -- demo adapter URLs
      <img src={String(ctx.value)} alt="" className="size-7 rounded-md object-cover" />
    ) : (
      <span>—</span>
    ),
  email: (ctx) =>
    ctx.value ? (
      <a href={`mailto:${String(ctx.value)}`} className="block max-w-full truncate underline-offset-4 hover:underline">
        {String(ctx.value)}
      </a>
    ) : (
      <span>—</span>
    ),
  phone: (ctx) =>
    ctx.value ? (
      <a href={`tel:${String(ctx.value)}`} className="block max-w-full truncate underline-offset-4 hover:underline">
        {String(ctx.value)}
      </a>
    ) : (
      <span>—</span>
    ),
};

const rendererRegistry = new Map<string, CellRenderer>(Object.entries(builtInRenderers));

export function registerCellRenderers(renderers: Record<string, CellRenderer>): void {
  for (const [name, fn] of Object.entries(renderers)) rendererRegistry.set(name, fn);
}

export function getCellRenderer(type: string, customId?: string): CellRenderer {
  if (type === "custom") {
    if (!customId) throw new ConfigError(`Column type "custom" requires a "renderer" identifier.`);
    const fn = rendererRegistry.get(customId);
    if (!fn) throw new ConfigError(`Unknown custom renderer "${customId}". Register it via registerCellRenderers().`);
    return fn;
  }
  const fn = rendererRegistry.get(type);
  if (!fn) throw new ConfigError(`Unknown column type "${type}".`);
  return fn;
}

/** Resolve a column's display string (formatter applied when configured). */
export function formatCellValue(
  value: unknown,
  row: Record<string, unknown>,
  column: TableConfig["columns"][number],
): string {
  const raw = column.formatter ? getFormatter(column.formatter)(value, row) : value;
  if (raw == null) return "";
  if (typeof raw === "number") return String(raw);
  return String(raw);
}

// ── Aggregates ─────────────────────────────────────────────────────────────

export type AggregateFn = (values: number[]) => number;

const builtInAggregates: Record<string, AggregateFn> = {
  sum: (values) => values.reduce((a, b) => a + b, 0),
  avg: (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0),
  min: (values) => (values.length ? Math.min(...values) : 0),
  max: (values) => (values.length ? Math.max(...values) : 0),
  count: (values) => values.length,
};

const aggregateRegistry = new Map<string, AggregateFn>(Object.entries(builtInAggregates));

export function registerAggregates(aggregates: Record<string, AggregateFn>): void {
  for (const [name, fn] of Object.entries(aggregates)) aggregateRegistry.set(name, fn);
}

export function getAggregate(name: string): AggregateFn {
  const fn = aggregateRegistry.get(name);
  if (!fn) throw new ConfigError(`Unknown aggregate "${name}". Register it via registerAggregates().`);
  return fn;
}

// ── Action handlers ────────────────────────────────────────────────────────

export type ActionPayload = {
  row?: Record<string, unknown>;
  /** Selected rows (bulk actions). */
  rows?: Record<string, unknown>[];
  href?: string;
  /** Triggers a table data refresh (e.g. after a successful mutation). */
  refresh: () => void;
  /** Whether this action will change data (guards double submissions). */
  toast: {
    success: (message: string, description?: string) => void;
    error: (message: string, description?: string) => void;
    info: (message: string, description?: string) => void;
  };
};

export type ActionHandler = (payload: ActionPayload) => void | Promise<void>;

const builtInHandlers: Record<string, ActionHandler> = {
  refresh: ({ refresh }) => refresh(),
  navigate: ({ href }) => {
    if (href) window.location.assign(href);
  },
  view: ({ row, toast }) =>
    toast.info(`Demo: view ${row?.id ?? "record"}`, "Wire a real handler via registerActionHandlers()."),
  edit: ({ row, toast }) =>
    toast.info(`Demo: edit ${row?.id ?? "record"}`, "Wire a real handler via registerActionHandlers()."),
  delete: ({ row, toast }) =>
    toast.info(`Demo: delete ${row?.id ?? "record"}`, "Wire a real handler via registerActionHandlers()."),
  exportExcel: ({ toast }) => toast.info("Demo: export Excel", "Wire a real handler via registerActionHandlers()."),
  exportPdf: ({ toast }) => toast.info("Demo: export PDF", "Wire a real handler via registerActionHandlers()."),
};

const handlerRegistry = new Map<string, ActionHandler>(Object.entries(builtInHandlers));

export function registerActionHandlers(handlers: Record<string, ActionHandler>): void {
  for (const [name, fn] of Object.entries(handlers)) handlerRegistry.set(name, fn);
}

export function getActionHandler(name: string): ActionHandler {
  const fn = handlerRegistry.get(name);
  if (!fn) throw new ConfigError(`Unknown action handler "${name}". Register it via registerActionHandlers().`);
  return fn;
}

// ── Async option sources (async-select filters) ────────────────────────────

export type FilterOption = { label: string; value: string };

export type OptionSource = () => Promise<FilterOption[]>;

const optionSourceRegistry = new Map<string, OptionSource>();

export function registerOptionSources(sources: Record<string, OptionSource>): void {
  for (const [name, fn] of Object.entries(sources)) optionSourceRegistry.set(name, fn);
}

export function getOptionSource(name: string): OptionSource {
  const fn = optionSourceRegistry.get(name);
  if (!fn) throw new ConfigError(`Unknown options source "${name}". Register it via registerOptionSources().`);
  return fn;
}

// ── Data adapters ──────────────────────────────────────────────────────────

export type FetchParams = TableQuery & { signal: AbortSignal };

export type DataAdapter = (
  config: TableConfig,
  params: FetchParams,
) => Promise<TableQueryResult<Record<string, unknown>>>;

const adapterRegistry = new Map<string, DataAdapter>();

export function registerDataAdapter(name: string, adapter: DataAdapter): void {
  adapterRegistry.set(name, adapter);
}

export function getDataAdapter(name: string): DataAdapter {
  const fn = adapterRegistry.get(name);
  if (!fn) throw new ConfigError(`Unknown data adapter "${name}". Register it via registerDataAdapter().`);
  return fn;
}

// ── Registry usage validation (config authoring safety) ────────────────────

/** Validate every registry identifier used by a config; throws ConfigError. */
export function validateRegistryUsage(config: TableConfig): void {
  const tryGet = (kind: string, fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      if (error instanceof ConfigError) throw error;
      throw new ConfigError(`Invalid ${kind}: ${String(error)}`);
    }
  };

  for (const action of config.header.actions) {
    if (action.type === "button" && !action.handler) {
      throw new ConfigError(`Header action "${action.id}" (type button) requires a "handler".`);
    }
    if (action.icon) tryGet(`icon "${action.icon}"`, () => getIcon(action.icon!));
    if (action.handler) {
      tryGet(`handler "${action.handler}"`, () => getActionHandler(action.handler!));
    }
    for (const item of action.items ?? []) {
      if (item.icon) tryGet(`icon "${item.icon}"`, () => getIcon(item.icon!));
      tryGet(`handler "${item.handler}"`, () => getActionHandler(item.handler));
    }
  }
  for (const filter of config.filters) {
    if (filter.optionsSource) {
      tryGet(`options source "${filter.optionsSource}"`, () => getOptionSource(filter.optionsSource!));
    }
  }
  for (const column of config.columns) {
    if (column.formatter) tryGet(`formatter "${column.formatter}"`, () => getFormatter(column.formatter!));
    if (column.renderer) {
      tryGet(`renderer "${column.renderer}"`, () => getCellRenderer(column.type, column.renderer));
    }
    for (const tone of Object.values(column.tones ?? {})) {
      if (!toneRegistry.has(tone)) {
        throw new ConfigError(`Unknown badge tone "${tone}". Register it via registerBadgeTones().`);
      }
    }
  }
  for (const action of config.rowActions) {
    if (action.icon) tryGet(`icon "${action.icon}"`, () => getIcon(action.icon!));
    tryGet(`handler "${action.handler}"`, () => getActionHandler(action.handler));
  }
  for (const action of config.bulkActions) {
    if (action.icon) tryGet(`icon "${action.icon}"`, () => getIcon(action.icon!));
    tryGet(`handler "${action.handler}"`, () => getActionHandler(action.handler));
  }
  for (const aggregate of config.summary.aggregates) {
    tryGet(`aggregate "${aggregate.operation}"`, () => getAggregate(aggregate.operation));
  }
  tryGet(`adapter "${config.dataSource.adapter}"`, () =>
    getDataAdapter(config.dataSource.adapter),
  );
}

export type { FilterValue, TableQueryResult, TableQuery, TableSummary };
