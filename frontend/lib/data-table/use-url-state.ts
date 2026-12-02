"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { TableQuery } from "@/lib/data-table/query-engine";
import { buildQueryParams, parseTableQuery } from "@/lib/data-table/adapters";
import type { TableConfig } from "@/lib/data-table/schema";

/**
 * URL synchronization for search, filters, sorting and pagination.
 *
 * State is seeded from the URL on first render and written back (replace,
 * no history spam) on change. Sensitive filter values can be excluded per
 * config via `features.sensitiveFilters` (they stay in component state only).
 */

export function isSensitiveFilter(config: TableConfig, filterId: string): boolean {
  return config.features.sensitiveFilters?.includes(filterId) ?? false;
}

function queryFromUrl(
  searchParams: URLSearchParams,
  config: TableConfig,
): Partial<TableQuery> {
  const parsed = parseTableQuery(searchParams, config);
  // Sensitive filter values never leave the URL.
  for (const filter of config.filters) {
    if (isSensitiveFilter(config, filter.id)) delete parsed.filters[filter.id];
  }
  return parsed;
}

export function useUrlTableQuery(config: TableConfig): Partial<TableQuery> {
  const searchParams = useSearchParams();
  // Seed state once from the URL at mount via the lazy initializer — refs must
  // not be read during render.
  const [initial] = React.useState(
    () => queryFromUrl(new URLSearchParams(searchParams.toString()), config),
  );
  return initial;
}

export function useUrlSync(
  config: TableConfig,
  query: TableQuery,
): void {
  const router = useRouter();
  const searchParams = useSearchParams();

  const serialize = React.useCallback(() => {
    if (!config.features.urlSync) return null;
    const params = buildQueryParams(query, config);
    for (const filter of config.filters) {
      if (isSensitiveFilter(config, filter.id)) {
        params.delete(`filters.${filter.id}`);
        params.delete(`filters.${filter.id}.from`);
        params.delete(`filters.${filter.id}.to`);
        params.delete(`filters.${filter.id}.min`);
        params.delete(`filters.${filter.id}.max`);
      }
    }
    return params.toString();
  }, [config, query]);

  const serialized = serialize();
  const lastRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (serialized == null) return;
    if (lastRef.current === null) {
      // First render: adopt whatever the URL already contains.
      lastRef.current = serialized;
      return;
    }
    if (serialized === lastRef.current) return;
    lastRef.current = serialized;
    const url = serialized
      ? `${window.location.pathname}?${serialized}`
      : window.location.pathname;
    router.replace(url, { scroll: false });
    void searchParams;
  }, [serialized, router, searchParams]);
}
