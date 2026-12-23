/**
 * Wire format helpers. The API speaks snake_case (API_DESIGN.md §Conventions)
 * and the app camelCase; `Wire<T>` is the snake_case type of an app type.
 */

type Snake<S extends string> = S extends `${infer Head}${infer Tail}`
  ? Tail extends Uncapitalize<Tail>
    ? `${Lowercase<Head>}${Snake<Tail>}`
    : `${Lowercase<Head>}_${Snake<Tail>}`
  : S;

export type Wire<T> = T extends (infer Item)[]
  ? Wire<Item>[]
  : T extends object
    ? { [K in keyof T as K extends string ? (string extends K ? K : Snake<K>) : K]: Wire<T[K]> }
    : T;

/** Their keys are data (field names on a document), not property names. */
const DATA_KEYS = new Set(["extracted_fields", "corrected_fields", "extractedFields", "correctedFields", "fields"]);

const toCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const toSnake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function convert(value: unknown, rename: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => convert(item, rename));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [rename(key), DATA_KEYS.has(key) ? item : convert(item, rename)]),
  );
}

export function fromWire<T>(value: unknown): T {
  return convert(value, toCamel) as T;
}

export function toWire<T>(value: T): Wire<T> {
  return convert(value, toSnake) as Wire<T>;
}
