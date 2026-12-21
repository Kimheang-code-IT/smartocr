"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { httpApi } from "@/lib/api/adapters/http-adapter";
import { getDataVersion, notifyDataChanged, subscribeData } from "@/lib/mock/db";
import type { Api } from "@/lib/api/contracts";
import { ApiHttpError } from "@/lib/api/http-client";
import { RUNTIME, type ApiMode } from "@/lib/config/runtime";
import { MockApiError } from "@/lib/types";

/**
 * Single injected API provider (spec §12.1).
 *
 * `getApi()` returns the transport chosen by `lib/config/runtime.ts`: the
 * in-browser mock in development (or an explicit demo build), otherwise the
 * FastAPI HTTP adapter. No screen imports fixtures or adapters directly, and
 * a failed HTTP request is never retried against mock data.
 */

const api: Api = RUNTIME.mode === "mock" ? createMockApi() : httpApi;

export function getApi(): Api {
  return api;
}

export function apiMode(): ApiMode {
  return RUNTIME.mode;
}

// ── Shared-store reactivity ────────────────────────────────────────────────

/** Re-renders the calling component after any mock repository mutation. */
export function useDataVersion(): number {
  return useSyncExternalStore(subscribeData, getDataVersion, getDataVersion);
}

/**
 * Re-runs every `useMockQuery` (in both modes — the version counter is a
 * plain client-side signal). Used when display settings change so dates and
 * numbers re-render in the new format.
 */
export function refreshQueries(): void {
  notifyDataChanged();
}

export function errorMessageOf(error: unknown): string {
  if (error instanceof ApiHttpError) {
    // The reference lets support find the request in server logs.
    return error.requestId ? `${error.message} (ref ${error.requestId})` : error.message;
  }
  if (error instanceof MockApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}

export function errorCodeOf(error: unknown): string | undefined {
  if (error instanceof ApiHttpError || error instanceof MockApiError) return error.code;
  return undefined;
}

/** HTTP status of a failed call (401, 403, 404…), when known. */
export function errorStatusOf(error: unknown): number | undefined {
  if (error instanceof ApiHttpError || error instanceof MockApiError) return error.status;
  return undefined;
}

export type MockQueryState<T> = {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
};

/**
 * Small typed query hook over the mock repository (no TanStack Query in this
 * project yet). Re-runs whenever the shared store version changes, so every
 * mutation is reflected in Documents, OCR, Dashboard and Reports alike.
 */
export function useMockQuery<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
): MockQueryState<T> {
  const version = useDataVersion();
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const fetcherRef = useRef(fetcher);

  // Keep the latest fetcher without re-running the query on identity changes.
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    let alive = true;
    fetcherRef
      .current()
      .then((data) => {
        if (alive) setState({ data, error: undefined });
      })
      .catch((error: unknown) => {
        if (alive) setState({ data: undefined, error: errorMessageOf(error) });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);

  // Loading is derived: a pending refresh keeps showing previous data.
  const loading = state.data === undefined && state.error === undefined;
  return { data: state.data, error: state.error, loading };
}

/** Stable async callback wrapper for mutations with pending/error state. */
export function useApiMutation(): {
  pending: boolean;
  error: string | undefined;
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
} {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setPending(true);
    setError(undefined);
    try {
      return await fn();
    } catch (err) {
      setError(errorMessageOf(err));
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);

  return { pending, error, run };
}
