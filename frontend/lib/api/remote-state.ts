"use client";

import { useEffect, useSyncExternalStore } from "react";

import { showProblem } from "@/lib/problem";
import type { StoredSettingDto } from "@/lib/api/admin-contracts";
import { ApiHttpError, http, type HttpClient } from "@/lib/api/http-client";

/**
 * Settings kept by the API as one JSON value each: per workspace (rules,
 * models, billing details) or for the platform (plans, platform settings,
 * support tickets). The browser keeps the same keys in localStorage when
 * there is no API, see hooks/use-shared-state.ts.
 */

type Entry = {
  value: unknown;
  /** Version last read; null when nothing is stored or before loading. */
  version: number | null;
  status: "loading" | "ready" | "failed";
};

/** "smartocr.demo.billing.spendLimit.v1" → { scope: "workspace", name: "billing-spend-limit" } */
export function settingOf(key: string): { scope: "workspace" | "platform"; name: string } {
  const [, area, ...rest] = key.split(".");
  const name = rest
    .filter((part) => !/^v\d+$/.test(part))
    .join("-")
    .replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return { scope: area === "admin" ? "platform" : "workspace", name };
}

export function createRemoteState(client: HttpClient, onError: (message: string) => void) {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  // Writes to one key go out one after another, each with the latest version.
  const writes = new Map<string, Promise<void>>();
  let generation = 0;

  const publish = (key: string, entry: Entry) => {
    entries.set(key, entry);
    for (const listener of listeners) listener();
  };
  const path = (key: string) => {
    const { scope, name } = settingOf(key);
    // ADMIN_ENDPOINTS.workspaceSetting / platformSetting, spelled out to keep that list out of every page.
    return `/api/v1/${scope}-settings/${encodeURIComponent(name)}`;
  };
  const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

  async function load(key: string): Promise<void> {
    const started = generation;
    publish(key, { value: entries.get(key)?.value ?? null, version: null, status: "loading" });
    try {
      const dto = await client<StoredSettingDto>(path(key));
      if (started === generation) publish(key, { value: dto.value, version: dto.version, status: "ready" });
    } catch (error) {
      if (started !== generation) return;
      publish(key, { value: null, version: null, status: "failed" });
      onError(messageOf(error));
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** null = nothing stored (or not loaded yet): use the default. */
    read: (key: string): unknown => entries.get(key)?.value ?? null,
    ensure(key: string): void {
      const entry = entries.get(key);
      if (!entry || entry.status === "failed") void load(key);
    },
    /** Shows the value at once, and puts the stored one back if saving fails. */
    write(key: string, value: unknown): Promise<void> {
      const current = entries.get(key);
      if (current?.status !== "ready") {
        // Never overwrite something we haven't seen.
        onError("This page is still loading. Try again in a moment.");
        if (current?.status !== "loading") void load(key);
        return Promise.resolve();
      }
      const started = generation;
      publish(key, { ...current, value });
      const write = (writes.get(key) ?? Promise.resolve()).then(async () => {
        const version = entries.get(key)?.version ?? null;
        if (started !== generation) return;
        try {
          const dto = await client<StoredSettingDto>(path(key), { method: "PUT", body: { value, version } });
          const latest = entries.get(key);
          if (started === generation && latest) publish(key, { ...latest, version: dto.version });
        } catch (error) {
          if (started !== generation) return;
          onError(
            error instanceof ApiHttpError && error.status === 409
              ? "Someone else changed this at the same time. Your change wasn't saved."
              : `Couldn't save: ${messageOf(error)}`,
          );
          await load(key);
        }
      });
      writes.set(key, write);
      return write;
    },
    /** Another account or workspace: forget everything and load again. */
    reset(): void {
      generation += 1;
      const keys = [...entries.keys()];
      entries.clear();
      writes.clear();
      for (const listener of listeners) listener();
      if (listeners.size > 0) for (const key of keys) void load(key);
    },
  };
}

export const remoteState = createRemoteState(http, showProblem);

/** Same shape as `useStoredState`, kept by the API. */
export function useRemoteState<T>(key: string, fallback: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    remoteState.subscribe,
    () => remoteState.read(key),
    () => null,
  );
  useEffect(() => remoteState.ensure(key), [key]);
  return [(value as T | null) ?? fallback, (next) => void remoteState.write(key, next)];
}
