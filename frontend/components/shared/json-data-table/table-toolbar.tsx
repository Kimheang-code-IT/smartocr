"use client";

import * as React from "react";
import {
  Calendar,
  ChevronDown,
  Columns3,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getOptionSource, type FilterOption } from "@/lib/data-table/registries";
import type { FilterValue } from "@/lib/data-table/query-engine";
import type { TableConfig } from "@/lib/data-table/schema";
import { cn } from "@/lib/utils";

/**
 * Configuration-driven table toolbar: search input, single/multi-select
 * filters, searchable dropdowns, date & number ranges, boolean and status
 * filters, reset and column-visibility controls. Only controls enabled in
 * the JSON configuration are rendered.
 */

export type TableToolbarProps = {
  config: TableConfig;
  searchInput: string;
  onSearchInput: (value: string) => void;
  filters: Record<string, FilterValue>;
  onFilterChange: (id: string, value: FilterValue) => void;
  onFiltersReset: () => void;
  activeFilterCount: number;
  columnVisibility: Record<string, boolean>;
  onColumnVisibilityChange: (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => void;
};

export function TableToolbar(props: TableToolbarProps) {
  const { config } = props;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 md:px-4">
      {config.search.enabled ? (
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={props.searchInput}
            onChange={(e) => props.onSearchInput(e.currentTarget.value)}
            placeholder={config.search.placeholder}
            aria-label={config.search.placeholder}
            className="h-9 pr-8 pl-8"
          />
          {props.searchInput ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              className="absolute top-1/2 right-1.5 -translate-y-1/2"
              onClick={() => props.onSearchInput("")}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {config.filters.map((filter) => (
          <FilterControl
            key={filter.id}
            filter={filter}
            value={props.filters[filter.id]}
            onChange={(value) => props.onFilterChange(filter.id, value)}
          />
        ))}

        {props.activeFilterCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={props.onFiltersReset}
            aria-label="Reset filters"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset
          </Button>
        ) : null}

        {config.features.columnVisibility ? (
          <ColumnVisibilityMenu
            config={config}
            columnVisibility={props.columnVisibility}
            onColumnVisibilityChange={props.onColumnVisibilityChange}
          />
        ) : null}
      </div>
    </div>
  );
}

// ── Filter controls ────────────────────────────────────────────────────────

function FilterControl({
  filter,
  value,
  onChange,
}: {
  filter: TableConfig["filters"][number];
  value: FilterValue | undefined;
  onChange: (value: FilterValue) => void;
}) {
  switch (filter.type) {
    case "select":
    case "status":
      return (
        <SingleSelectFilter
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
          placeholder={filter.placeholder ?? filter.label}
          ariaLabel={filter.label}
          options={filter.options ?? []}
        />
      );
    case "async-select":
      return (
        <AsyncSelectFilter
          sourceId={filter.optionsSource ?? ""}
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
          placeholder={filter.placeholder ?? filter.label}
          ariaLabel={filter.label}
        />
      );
    case "multi-select":
      return (
        <MultiSelectFilter
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
          label={filter.label}
          options={filter.options ?? []}
        />
      );
    case "boolean":
      return (
        <SingleSelectFilter
          value={value === undefined ? "" : String(value === true)}
          onChange={(v) => onChange(v === "" ? null : v === "true")}
          placeholder={filter.placeholder ?? filter.label}
          ariaLabel={filter.label}
          options={[
            { label: "Yes", value: "true" },
            { label: "No", value: "false" },
          ]}
        />
      );
    case "date":
      return (
        <Input
          type="date"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.currentTarget.value || null)}
          aria-label={filter.label}
          className="h-9 w-40"
        />
      );
    case "date-range": {
      const range = (value ?? {}) as { from?: string; to?: string };
      const invalid =
        filter.validateRange && range.from && range.to && range.from > range.to;
      return (
        <div
          className={cn(
            "flex items-center gap-1 rounded-md border bg-transparent shadow-xs h-9 px-1",
            invalid && "border-destructive",
          )}
          aria-label={filter.label}
        >
          <Input
            type="date"
            value={range.from ?? ""}
            max={range.to || undefined}
            onChange={(e) => onChange({ ...range, from: e.currentTarget.value || undefined })}
            aria-label={`${filter.label} from`}
            className="h-8 w-[7.25rem] border-0 bg-transparent px-1.5 shadow-none"
          />
          <span className="text-xs text-muted-foreground">—</span>
          <Input
            type="date"
            value={range.to ?? ""}
            min={range.from || undefined}
            onChange={(e) => onChange({ ...range, to: e.currentTarget.value || undefined })}
            aria-label={`${filter.label} to`}
            className="h-8 w-[7.25rem] border-0 bg-transparent px-1.5 shadow-none"
          />
          <Calendar className="mr-1 size-4 text-muted-foreground" aria-hidden="true" />
        </div>
      );
    }
    case "number-range": {
      const range = (value ?? {}) as { min?: number; max?: number };
      const invalid = range.min != null && range.max != null && range.min > range.max;
      return (
        <div
          className={cn(
            "flex items-center gap-1 rounded-md border bg-transparent shadow-xs h-9 px-1",
            invalid && "border-destructive",
          )}
          aria-label={filter.label}
        >
          <Input
            type="number"
            value={range.min ?? ""}
            onChange={(e) =>
              onChange({
                ...range,
                min: e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value),
              })
            }
            aria-label={`${filter.label} minimum`}
            placeholder="Min"
            className="h-8 w-16 border-0 bg-transparent px-1.5 shadow-none"
          />
          <span className="text-xs text-muted-foreground">—</span>
          <Input
            type="number"
            value={range.max ?? ""}
            onChange={(e) =>
              onChange({
                ...range,
                max: e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value),
              })
            }
            aria-label={`${filter.label} maximum`}
            placeholder="Max"
            className="h-8 w-16 border-0 bg-transparent px-1.5 shadow-none"
          />
        </div>
      );
    }
    default:
      return null;
  }
}

function SingleSelectFilter({
  value,
  onChange,
  placeholder,
  ariaLabel,
  options,
}: {
  value: string;
  onChange: (value: FilterValue) => void;
  placeholder: string;
  ariaLabel: string;
  options: { label: string; value: string }[];
}) {
  return (
    <Select value={value || undefined} onValueChange={(v) => onChange(v ?? null)}>
      <SelectTrigger className="h-9 w-auto min-w-36" aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
        {value ? (
          <>
            <div className="my-1 border-t" role="separator" />
            <SelectItem value="none">
              <span className="text-muted-foreground">Clear</span>
            </SelectItem>
          </>
        ) : null}
      </SelectContent>
    </Select>
  );
}

function MultiSelectFilter({
  value,
  onChange,
  label,
  options,
}: {
  value: string[];
  onChange: (value: FilterValue) => void;
  label: string;
  options: { label: string; value: string }[];
}) {
  const summary =
    value.length === 0
      ? label
      : value.length === 1
        ? (options.find((o) => o.value === value[0])?.label ?? value[0])
        : `${label} · ${value.length}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn("h-9", value.length > 0 && "border-primary/50 text-primary")}
            aria-label={`${label} filter`}
          />
        }
      >
        <span className="max-w-44 truncate">{summary}</span>
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 w-56 overflow-y-auto">
        {options.map((option) => {
          const checked = value.includes(option.value);
          return (
            <DropdownMenuCheckboxItem
              key={option.value}
              checked={checked}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(checked) => {
                const next = checked
                  ? [...value, option.value]
                  : value.filter((v) => v !== option.value);
                onChange(next);
              }}
            >
              {option.label}
            </DropdownMenuCheckboxItem>
          );
        })}
        {value.length > 0 ? (
          <DropdownMenuCheckboxItem
            checked={false}
            onSelect={(event) => {
              event.preventDefault();
              onChange(null);
            }}
          >
            <span className="text-muted-foreground">Clear selection</span>
          </DropdownMenuCheckboxItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AsyncSelectFilter({
  sourceId,
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  sourceId: string;
  value: string;
  onChange: (value: FilterValue) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  const [options, setOptions] = React.useState<FilterOption[] | null>(null);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    getOptionSource(sourceId)()
      .then((options) => {
        if (alive) {
          setOptions(options);
          setError(false);
        }
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [sourceId]);

  if (error) {
    return <span className="text-xs text-destructive">Failed to load {ariaLabel}</span>;
  }
  return (
    <SingleSelectFilter
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      options={options ?? []}
    />
  );
}

function ColumnVisibilityMenu({
  config,
  columnVisibility,
  onColumnVisibilityChange,
}: {
  config: TableConfig;
  columnVisibility: Record<string, boolean>;
  onColumnVisibilityChange: (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="icon" aria-label="Toggle columns" className="h-9" />}
      >
        <Columns3 className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
        {config.columns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.key}
            checked={columnVisibility[column.key] !== false}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => {
              onColumnVisibilityChange((prev) => ({ ...prev, [column.key]: checked }));
            }}
          >
            {column.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
