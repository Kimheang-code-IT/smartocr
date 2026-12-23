import { NextResponse, type NextRequest } from "next/server"

import { ROLE_COOKIE, parseSessionRole, resolveRedirect } from "@/lib/auth-routing"

/**
 * Next.js Proxy (formerly middleware): sends visitors to the right page before
 * anything renders. Routing only, NOT access control; see lib/auth-routing.ts.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const role = parseSessionRole(request.cookies.get(ROLE_COOKIE)?.value)
  const target = resolveRedirect(pathname, search, role)
  return target ? NextResponse.redirect(new URL(target, request.url)) : NextResponse.next()
}

export const config = {
  // Pages only. "api/" keeps its slash so /api-platform pages are still covered.
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
}
