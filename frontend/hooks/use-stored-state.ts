"use client"

import * as React from "react"

/**
 * localStorage as an external store (React-Compiler-safe): every hook that
 * reads the same key re-renders when any of them writes, across tabs too.
 * Used for demo-only settings until the backend persists them.
 */

const STORED_STATE_EVENT = "smartocr:stored-state"
const snapshotCache = new Map<string, { raw: string; value: unknown }>()

function readStored<T>(key: string, fallback: T): T {
  let raw = ""
  try {
    raw = window.localStorage.getItem(key) ?? ""
  } catch {
    return fallback
  }
  if (raw === "") return fallback
  const hit = snapshotCache.get(key)
  if (hit && hit.raw === raw) return hit.value as T
  let value: unknown = fallback
  try {
    value = JSON.parse(raw)
  } catch {
    value = fallback
  }
  snapshotCache.set(key, { raw, value })
  return value as T
}

function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private-mode storage: the value lasts for this session only.
  }
  window.dispatchEvent(new Event(STORED_STATE_EVENT))
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(STORED_STATE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(STORED_STATE_EVENT, callback)
  }
}

export function useStoredState<T>(key: string, fallback: T): [T, (value: T) => void] {
  const value = React.useSyncExternalStore(
    subscribe,
    () => readStored(key, fallback),
    () => fallback
  )
  return [value, (next: T) => writeStored(key, next)]
}
