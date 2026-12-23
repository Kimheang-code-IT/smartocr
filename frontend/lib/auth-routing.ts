import { ROUTES } from "@/lib/config/env"
import { isPlatformAdmin } from "@/lib/permissions"
import type { User } from "@/lib/types"

/**
 * Where a visitor belongs, by role. Shared by proxy.ts (server redirects) and
 * the client guards, so both always agree.
 *
 * The role cookie is only a routing HINT written by the browser: it holds no
 * identity or token and anyone can edit it. It must never grant access. The
 * layouts re-check the real session, and the API must authorize every request.
 */

export const ROLE_COOKIE = "smartocr_role"
const ROLE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30

/** "platform" = admin portal, "workspace" = everyone else. */
export type SessionRole = "platform" | "workspace"

export function sessionRoleOf(user: Pick<User, "platformRole" | "disabled">): SessionRole {
  return isPlatformAdmin(user) ? "platform" : "workspace"
}

export function parseSessionRole(value: string | undefined): SessionRole | null {
  return value === "platform" || value === "workspace" ? value : null
}

/** Keeps the hint in step with the session; `null` removes it. */
export function writeRoleCookie(role: SessionRole | null): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : ""
  document.cookie = `${ROLE_COOKIE}=${role ?? ""}; Path=/; Max-Age=${role ? ROLE_COOKIE_MAX_AGE : 0}; SameSite=Lax${secure}`
}

export function homeRouteForRole(role: SessionRole): string {
  return role === "platform" ? ROUTES.admin : ROUTES.dashboard
}

const isUnder = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`)

/** Pages only signed-out visitors need. */
export function isGuestPath(pathname: string): boolean {
  return pathname === ROUTES.login || pathname === ROUTES.signup
}

/** `next` as a same-site path, or null (blocks open redirects such as "//host"). */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next?.startsWith("/")) return null
  try {
    // Parse like the browser does: it drops tabs/newlines and reads "\" as "/".
    const base = "http://same-site.invalid"
    const url = new URL(next, base)
    if (url.origin !== base || url.pathname.startsWith("//")) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}

/** Landing page after sign-in: `next` when the role may open it, else the role's home. */
export function routeAfterLogin(role: SessionRole, next?: string | null): string {
  const target = safeNextPath(next)
  const home = homeRouteForRole(role)
  if (!target) return home
  const pathname = target.split(/[?#]/)[0]
  if (pathname === ROUTES.root || isGuestPath(pathname)) return home
  if (role !== "platform" && isUnder(pathname, ROUTES.admin)) return home
  return target
}

/** Redirect target for a page request, or null to let it through. */
export function resolveRedirect(pathname: string, search: string, role: SessionRole | null): string | null {
  if (isGuestPath(pathname)) {
    return role ? routeAfterLogin(role, new URLSearchParams(search).get("next")) : null
  }
  if (pathname === ROUTES.forgotPassword) return null
  if (pathname === ROUTES.root) return role ? homeRouteForRole(role) : ROUTES.login
  if (!role) return `${ROUTES.login}?next=${encodeURIComponent(pathname + search)}`
  // A workspace user on /admin gets the portal's 403 page, not a silent redirect.
  return null
}
