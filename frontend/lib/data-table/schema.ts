import { z } from "zod";

/**
 * JSON DataTable configuration schema (Zod).
 *
 * JSON files contain serializable data ONLY — icons, renderers, formatters,
 * adapters, option sources, aggregates and action handlers are referenced by
 * registered identifiers and resolved through the registries in
 * `lib/data-table/registries.tsx`. Unknown identifiers are rejected here.
 */

// ── Primitives ─────────────────────────────────────────────────────────────

export const zIconName = z.string().min(1); // resolved against the icon registry
export const zPermission = z.string().min(1); // resolved by the permission resolver

export const zVariant = z.enum([
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
]);

// ── Header ─────────────────────────────────────────────────────────────────

const zHeaderAction = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  icon: zIconName.optional(),
  variant: zVariant.default("secondary"),
  /** "button" (default) or "dropdown" (renders a menu of items). */
  type: z.enum(["button", "dropdown"]).default("button"),
  /** Registered action-handler identifier (button or every dropdown item). */
  handler: z.string().min(1).optional(),
  /** Dropdown items (type="dropdown" only). */
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        icon: zIconName.optional(),
        handler: z.string().min(1),
        permission: zPermission.optional(),
        destructive: z.boolean().default(false),
      }),
    )
    .optional(),
  /** Navigate target template, e.g. "/quotations/new" or "/quotations/{id}". */
  href: z.string().optional(),
  permission: zPermission.optional(),
  disabled: z.boolean().default(false),
});

export const zHeader = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  /** Sidebar toggle shown next to the title (ERPNext-style). */
  showSidebarToggle: z.boolean().default(true),
  actions: z.array(zHeaderAction).default([]),
});

// ── Data source ────────────────────────────────────────────────────────────

export const zDataSource = z.object({
  mode: z.enum(["server", "client"]).default("server"),
  /** Registered data-adapter identifier ("rest", "mock-client", …). */
  adapter: z.string().min(1),
  /** Server mode: endpoint called with the shared query-builder params. */
  endpoint: z.string().optional(),
  /** Client mode: registered demo dataset identifier. */
  dataset: z.string().optional(),
  /** Row identifier key (also used for "{id}" href templates). */
  rowId: z.string().default("id"),
});

// ── Permissions ────────────────────────────────────────────────────────────

export const zPermissions = z.object({
  /** Whole-table gating: resolver must grant every listed permission. */
  require: z.array(zPermission).default([]),
});

// ── Features / layout ──────────────────────────────────────────────────────

export const zFeatures = z.object({
  rowSelection: z.boolean().default(false),
  columnVisibility: z.boolean().default(true),
  columnResizing: z.boolean().default(true),
  columnPinning: z.boolean().default(false),
  stickyHeader: z.boolean().default(true),
  stickyFooter: z.boolean().default(true),
  /** Persist visibility/order/width/pageSize per user+table (localStorage). */
  persistPreferences: z.boolean().default(false),
  /** Mirror search/filters/sorting/pagination into the URL. */
  urlSync: z.boolean().default(true),
  /** Row click navigation target template ("/quotations/{id}"). */
  rowHref: z.string().optional(),
  /** Filter ids whose values must never appear in the URL. */
  sensitiveFilters: z.array(z.string()).default([]),
});

export const zLayout = z.object({
  density: z.enum(["compact", "default"]).default("compact"),
  /** Max body height in px before vertical scrolling (0 = fill page). */
  /** 0 = unbounded table height (consumer checks `> 0`). */
  maxHeight: z.number().int().min(0).default(0),
  striped: z.boolean().default(false),
});

// ── Search ─────────────────────────────────────────────────────────────────

export const zSearch = z.object({
  enabled: z.boolean().default(true),
  placeholder: z.string().default("Search..."),
  debounceMs: z.number().int().min(0).max(3000).default(350),
  /** Restrict server/engine search to these keys; empty = all keys. */
  fields: z.array(z.string()).default([]),
});

// ── Filters ────────────────────────────────────────────────────────────────

const zFilterOption = z.object({
  label: z.string(),
  value: z.string(),
});

export const FILTER_TYPES = [
  "select",
  "status",
  "multi-select",
  "boolean",
  "date",
  "date-range",
  "number-range",
  "async-select",
] as const;

export const zFilter = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(FILTER_TYPES),
  /** Static options (select/status/multi-select). */
  options: z.array(zFilterOption).optional(),
  /** Registered async options-source id (async-select). */
  optionsSource: z.string().optional(),
  /** Placeholder override (defaults to label). */
  placeholder: z.string().optional(),
  /** Enforce date-range validity (from ≤ to). */
  validateRange: z.boolean().default(true),
});

// ── Columns ────────────────────────────────────────────────────────────────

export const COLUMN_TYPES = [
  "text",
  "number",
  "currency",
  "percentage",
  "date",
  "datetime",
  "boolean",
  "status",
  "badge",
  "link",
  "avatar",
  "image",
  "email",
  "phone",
  "custom",
] as const;

export const zColumn = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(COLUMN_TYPES).default("text"),
  /** Registered named formatter applied before the default renderer. */
  formatter: z.string().optional(),
  /** "custom" type: registered renderer id. */
  renderer: z.string().optional(),
  sortable: z.boolean().default(false),
  align: z.enum(["left", "center", "right"]).default("left"),
  width: z.number().int().positive().optional(),
  minWidth: z.number().int().positive().optional(),
  maxWidth: z.number().int().positive().optional(),
  pinned: z.enum(["left", "right"]).optional(),
  hidden: z.boolean().default(false),
  /** Currency field for multi-currency rows ("currency" type). */
  currencyField: z.string().optional(),
  /** Link target template ("/quotations/{id}") for the "link" type. */
  href: z.string().optional(),
  /** Status/badge tone mapping value → registered badge tone id. */
  tones: z.record(z.string(), z.string()).optional(),
});

// ── Actions ────────────────────────────────────────────────────────────────

export const zRowAction = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  icon: zIconName.optional(),
  handler: z.string().min(1),
  permission: zPermission.optional(),
  destructive: z.boolean().default(false),
  /** Require confirmation (mandatory true for destructive actions). */
  confirmation: z.boolean().default(false),
  confirmationTitle: z.string().optional(),
  confirmationMessage: z.string().optional(),
});

export const zBulkAction = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  icon: zIconName.optional(),
  handler: z.string().min(1),
  permission: zPermission.optional(),
  destructive: z.boolean().default(false),
  confirmation: z.boolean().default(true),
  confirmationTitle: z.string().optional(),
  confirmationMessage: z.string().optional(),
});

// ── Summary ────────────────────────────────────────────────────────────────

export const AGGREGATE_OPERATIONS = ["sum", "avg", "min", "max", "count"] as const;

export const zAggregate = z.object({
  column: z.string().min(1),
  operation: z.enum(AGGREGATE_OPERATIONS),
  /** Optional named formatter id for the summary cell. */
  format: z.string().optional(),
  /** For multi-currency rows: group totals by this row field. */
  currencyField: z.string().optional(),
});

export const zSummary = z.object({
  enabled: z.boolean().default(false),
  showRecordCount: z.boolean().default(true),
  /** "filtered": whole filtered dataset (server-provided in server mode). */
  scope: z.enum(["filtered", "page"]).default("filtered"),
  aggregates: z.array(zAggregate).default([]),
});

// ── Pagination / sorting / empty state ─────────────────────────────────────

export const zPagination = z.object({
  enabled: z.boolean().default(true),
  defaultPageSize: z
    .number()
    .int()
    .positive()
    .default(20)
    .refine((n) => [10, 20, 50, 100].includes(n), {
      message: "defaultPageSize must be one of 10, 20, 50, 100",
    }),
  pageSizeOptions: z
    .array(z.number().int().positive())
    .default([10, 20, 50, 100]),
});

export const zSorting = z.object({
  default: z
    .array(z.object({ field: z.string(), direction: z.enum(["asc", "desc"]) }))
    .default([]),
});

export const zEmptyState = z.object({
  title: z.string().default("No records found"),
  description: z.string().default("Try adjusting the search or filters."),
  noResultsTitle: z.string().default("No matching records"),
  noResultsDescription: z.string().default("No records match the current search or filters."),
});

// ── Root ───────────────────────────────────────────────────────────────────

export const zTableConfig = z.object({
  id: z.string().min(1),
  header: zHeader,
  dataSource: zDataSource,
  permissions: zPermissions.default({ require: [] }),
  features: zFeatures.prefault({}),
  search: zSearch.prefault({}),
  filters: z.array(zFilter).default([]),
  columns: z.array(zColumn).min(1),
  rowActions: z.array(zRowAction).default([]),
  bulkActions: z.array(zBulkAction).default([]),
  summary: zSummary.prefault({}),
  pagination: zPagination.prefault({}),
  sorting: zSorting.prefault({}),
  layout: zLayout.prefault({}),
  emptyState: zEmptyState.prefault({}),
});

export type TableConfigInput = z.input<typeof zTableConfig>;
export type TableConfig = z.output<typeof zTableConfig>;

/** Human-readable validation error (configuration authoring aid). */
export function formatConfigIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "(root)";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

/**
 * Validate a raw JSON configuration. Registry identifier checks (icons,
 * renderers, formatters, handlers, adapters, option sources, aggregates) run
 * in `validateRegistryUsage` from registries.tsx so this module stays
 * registry-agnostic.
 */
export function parseTableConfig(raw: unknown): TableConfig {
  return zTableConfig.parse(raw);
}
