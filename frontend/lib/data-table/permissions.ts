import * as React from "react";

/**
 * DataTable permission management.
 *
 * Configuration only references permission strings; the resolver is provided
 * by the application (session/role based). The demo default grants everything
 * but is explicitly labelled. Real deployments MUST enforce authorization on
 * the backend as well — hiding buttons is presentation, not security.
 */

export type PermissionResolver = (permission: string) => boolean;

const DEMO_RESOLVER: PermissionResolver = () => true;

let resolver: PermissionResolver = DEMO_RESOLVER;

export function setDataTablePermissionResolver(next: PermissionResolver): void {
  resolver = next;
}

export function resetDataTablePermissions(): void {
  resolver = DEMO_RESOLVER;
}

/** Resolve a permission string against the active resolver. */
export function useDataTablePermission(permission: string | undefined): boolean {
  return React.useMemo(() => {
    if (!permission) return true; // No permission configured → allowed.
    return resolver(permission);
  }, [permission]);
}

export function hasPermission(permission: string | undefined): boolean {
  if (!permission) return true;
  return resolver(permission);
}
