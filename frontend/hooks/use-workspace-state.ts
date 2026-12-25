"use client"

import { useSharedState } from "@/hooks/use-shared-state"
import { useDataVersion } from "@/lib/api/api-client"
import { RUNTIME } from "@/lib/config/runtime"
import { workspaceKey } from "@/lib/mock/active-workspace"

/** `useSharedState` with a separate value for each workspace. */
export function useWorkspaceState<T>(key: string, fallback: T): [T, (value: T) => void] {
  useDataVersion() // re-read when the open workspace changes
  // The API knows the open workspace from the session.
  return useSharedState(RUNTIME.mode === "http" ? key : workspaceKey(key), fallback)
}
