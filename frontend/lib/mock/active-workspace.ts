import type { Id } from "@/lib/types";

/** Which workspace is open in the sample data. Apart from db.ts so pages don't load all of it. */

export const DEFAULT_WORKSPACE_ID = "ws-demo";

export const active: { id: Id } = { id: DEFAULT_WORKSPACE_ID };

/** localStorage key for a setting that each workspace keeps separately. */
export function workspaceKey(key: string): string {
  return active.id === DEFAULT_WORKSPACE_ID ? key : `${key}:${active.id}`;
}
