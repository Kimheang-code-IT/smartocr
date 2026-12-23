import type { Api } from "@/lib/api/contracts";
import { getDataVersion } from "@/lib/api/data-version";
import { clearProblem } from "@/lib/problem";
import type { ApiMode } from "@/lib/config/runtime";

/**
 * Wraps a transport that loads on demand, and remembers what it answered:
 * the same read asked twice is one request, and a page opened again shows at
 * once. Any change (and the data version) clears it.
 */

type Method = (...args: unknown[]) => Promise<unknown>;
type Entry = { promise: Promise<unknown>; at: number };

const CACHED_SERVICES = new Set([
  "documents", "ocr", "assistant", "keys", "workspaces", "reports", "billing", "admin", "platform",
]);
/** Polled while a job runs, so it must always ask. */
const NEVER_CACHED = new Set(["ocr.getJob"]);
const IS_READ = /^(get|list|search)/;

/** Other people change data too. The sample data only changes here. */
const MAX_AGE_MS: Record<ApiMode, number> = { http: 30_000, mock: Number.POSITIVE_INFINITY };
const MAX_ENTRIES = 300;

const entries = new Map<string, Entry>();
let entriesVersion = 0;
const settled = new WeakMap<Promise<unknown>, { value: unknown }>();

/** Another account must never see what the last one loaded. */
export function clearApiCache(): void {
  entries.clear();
}

export function settledValue<T>(promise: Promise<T>): T | undefined {
  return settled.get(promise)?.value as T | undefined;
}

/** One shared promise per key until something changes. */
export function remember<T>(key: string, load: () => Promise<T>, maxAgeMs = Number.POSITIVE_INFINITY): Promise<T> {
  if (entriesVersion !== getDataVersion() || entries.size >= MAX_ENTRIES) {
    entries.clear();
    entriesVersion = getDataVersion();
  }
  const hit = entries.get(key);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.promise as Promise<T>;
  const promise = load();
  entries.set(key, { promise, at: Date.now() });
  promise.then(
    (value) => settled.set(promise, { value }),
    () => {
      // Errors are never remembered.
      if (entries.get(key)?.promise === promise) entries.delete(key);
    },
  );
  return promise;
}

export function createCachedApi(mode: ApiMode, load: () => Promise<Api>): Api {
  let loading: Promise<Api> | undefined;
  const transport = () => {
    loading ??= load().catch((error: unknown) => {
      loading = undefined; // offline while downloading: try again next time
      throw error;
    });
    return loading;
  };
  if (typeof window !== "undefined") transport().catch(() => {});

  const service = (name: string) =>
    new Proxy({} as Record<string, Method>, {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        const id = `${name}.${method}`;
        const read = IS_READ.test(method);
        const call: Method = async (...args) => {
          const api = (await transport()) as unknown as Record<string, Record<string, Method>>;
          return api[name][method](...args);
        };
        target[method] ??= !read
          ? async (...args) => {
              try {
                const result = await call(...args);
                clearProblem();
                return result;
              } finally {
                clearApiCache();
              }
            }
          : CACHED_SERVICES.has(name) && !NEVER_CACHED.has(id)
            ? (...args) => remember(`${id}:${JSON.stringify(args)}`, () => call(...args), MAX_AGE_MS[mode])
            : call;
        return target[method];
      },
    });

  const services = new Map<string, Record<string, Method>>();
  return new Proxy({} as Api, {
    get(_target, name) {
      if (name === "mode") return mode;
      if (typeof name !== "string" || name === "then") return undefined;
      let found = services.get(name);
      if (!found) services.set(name, (found = service(name)));
      return found;
    },
  });
}
