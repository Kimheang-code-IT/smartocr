"use client"

import { useStoredState } from "@/hooks/use-stored-state"
import { useDataVersion } from "@/lib/api/api-client"
import { workspaceKey } from "@/lib/mock/db"

/** `useStoredState` with a separate value for each workspace. */
export function useWorkspaceState<T>(key: string, fallback: T): [T, (value: T) => void] {
  useDataVersion() // re-read when the open workspace changes
  return useStoredState(workspaceKey(key), fallback)
}
