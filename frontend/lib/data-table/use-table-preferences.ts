"use client";

import * as React from "react";
import type { ColumnPinningState, ColumnOrderState, VisibilityState } from "@tanstack/react-table";
import type { TableConfig } from "@/lib/data-table/schema";

/**
 * Per-user, per-table UI preferences (column visibility, order, width and
 * page size), persisted separately by table id. Config-gated via
 * `features.persistPreferences`.
 */

export type DataTablePreferences = {
  columnVisibility: VisibilityState;
  columnOrder: ColumnOrderState;
  columnWidths: Record<string, number>;
  pageSize?: number;
};

const EMPTY_PREFS: DataTablePreferences = {
  columnVisibility: {},
  columnOrder: [],
  columnWidths: {},
};

function storageKey(tableId: string): string {
  return `dt.prefs.${tableId}`;
}

export function readPreferences(tableId: string): DataTablePreferences {
  if (typeof window === "undefined") return { ...EMPTY_PREFS };
  try {
    const raw = window.localStorage.getItem(storageKey(tableId));
    if (!raw) return { ...EMPTY_PREFS };
    const parsed = JSON.parse(raw) as Partial<DataTablePreferences>;
    return {
      columnVisibility: parsed.columnVisibility ?? {},
      columnOrder: parsed.columnOrder ?? [],
      columnWidths: parsed.columnWidths ?? {},
      pageSize: parsed.pageSize,
    };
  } catch {
    return { ...EMPTY_PREFS };
  }
}

export function writePreferences(tableId: string, prefs: DataTablePreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(tableId), JSON.stringify(prefs));
  } catch {
    // Storage unavailable (private mode): preferences stay in memory only.
  }
}

export function useTablePreferences(
  config: TableConfig,
  pageSize: number,
): {
  prefs: DataTablePreferences;
  setVisibility: React.Dispatch<React.SetStateAction<VisibilityState>>;
  setOrder: React.Dispatch<React.SetStateAction<ColumnOrderState>>;
  setWidths: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setPageSize: (size: number) => void;
} {
  const persist = config.features.persistPreferences;
  const key = config.id;

  const [prefs, setPrefs] = React.useState<DataTablePreferences>(() =>
    persist ? readPreferences(key) : { ...EMPTY_PREFS },
  );

  // Reload preferences when the table id changes (config swap / navigation).
  // Adjusted-state-during-render pattern (react.dev/learn/you-might-not-need-an-effect).
  const [loadedKey, setLoadedKey] = React.useState(key);
  if (key !== loadedKey) {
    setLoadedKey(key);
    setPrefs(persist ? readPreferences(key) : { ...EMPTY_PREFS });
  }

  const save = React.useCallback(
    (next: DataTablePreferences) => {
      setPrefs(next);
      if (persist) writePreferences(key, next);
    },
    [key, persist],
  );

  const setVisibility = React.useCallback(
    (updater: React.SetStateAction<VisibilityState>) => {
      save({
        ...prefs,
        columnVisibility: typeof updater === "function" ? updater(prefs.columnVisibility) : updater,
      });
    },
    [prefs, save],
  );

  const setOrder = React.useCallback(
    (updater: React.SetStateAction<ColumnOrderState>) => {
      save({
        ...prefs,
        columnOrder: typeof updater === "function" ? updater(prefs.columnOrder) : updater,
      });
    },
    [prefs, save],
  );

  const setWidths = React.useCallback(
    (updater: React.SetStateAction<Record<string, number>>) => {
      save({
        ...prefs,
        columnWidths: typeof updater === "function" ? updater(prefs.columnWidths) : updater,
      });
    },
    [prefs, save],
  );

  const setPageSize = React.useCallback(
    (size: number) => {
      save({ ...prefs, pageSize: size });
    },
    [prefs, save],
  );

  return { prefs, setVisibility, setOrder, setWidths, setPageSize };
}
