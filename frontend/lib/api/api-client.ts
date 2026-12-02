"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import { httpApi } from "@/lib/api/adapters/http-adapter";
import { getDataVersion, subscribeData } from "@/lib/mock/db";
import type { Api } from "@/lib/api/contracts";
import { MockApiError } from "@/lib/types";

/**
 * Single injected API provider (spec §12.1).
 *
 * `getApi()` returns the active transport. The mock adapter is the default;
 * switching to FastAPI later means flipping the constant here only — no
 * screen ever imports fixtures or the mock adapter directly.
 */

const USE_MOCK = true; // Frontend-only milestone (spec §1). Flip after FastAPI exists.

const mockApi = createMockApi();

export function getApi(): Api {
  return USE_MOCK ? mockApi : httpApi;
}

export function apiMode(): "mock" | "http" {
  return USE_MOCK ? "mock" : "http";
}

// ── Shared-store reactivity ────────────────────────────────────────────────

/** Re-renders the calling component after any mock repository mutation. */
export function useDataVersion(): number {
  return useSyncExternalStore(subscribeData, getDataVersion, getDataVersion);
}

export function errorMessageOf(error: unknown): string {
  if (error instanceof MockApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong in the demo. Try again.";
}

export function errorCodeOf(error: unknown): string | undefined {
  return error instanceof MockApiError ? error.code : undefined;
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
