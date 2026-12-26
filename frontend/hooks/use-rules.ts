"use client"

import { useWorkspaceState } from "@/hooks/use-workspace-state"
import { DEFAULT_WORKSPACE_ID } from "@/lib/mock/active-workspace"
import { RULES_KEY, SEED_RULES, type Rule } from "@/lib/rules"
import { useSession } from "@/lib/session"

const NO_RULES: Rule[] = []

/** The open workspace's rules. The examples belong to the sample workspace only. */
export function useRules(): [Rule[], (rules: Rule[]) => void] {
  const { session } = useSession()
  return useWorkspaceState<Rule[]>(RULES_KEY, session?.workspace?.id === DEFAULT_WORKSPACE_ID ? SEED_RULES : NO_RULES)
}
