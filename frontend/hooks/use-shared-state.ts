"use client"

import { useStoredState } from "@/hooks/use-stored-state"
import { useRemoteState } from "@/lib/api/remote-state"
import { RUNTIME } from "@/lib/config/runtime"

/**
 * A setting everyone sees: kept by the API, or in this browser while there is
 * no API. The mode never changes at run time, so neither does the hook.
 */
export const useSharedState: typeof useStoredState =
  RUNTIME.mode === "http" ? useRemoteState : useStoredState
