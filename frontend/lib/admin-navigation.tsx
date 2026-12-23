import type { ReactNode } from "react"
import {
  Activity,
  BadgeDollarSign,
  Building2,
  ChartNoAxesColumn,
  CreditCard,
  Gauge,
  LayoutDashboard,
  LifeBuoy,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react"
import { ROUTES } from "@/lib/config/env"

/**
 * Admin portal navigation — separate from the workspace nav (lib/navigation).
 * Only rendered inside the platform-admin layout, so regular users never
 * receive these entries (nav, command palette or breadcrumbs).
 */

export type AdminNavItem = { id: string; title: string; url: string; icon: ReactNode }
export type AdminNavSection = { id: string; label: string; items: AdminNavItem[] }

const icon = (Icon: typeof Users) => <Icon />

export const ADMIN_NAV: AdminNavSection[] = [
  {
    id: "platform",
    label: "Platform",
    items: [
      { id: "overview", title: "Overview", url: ROUTES.admin, icon: icon(LayoutDashboard) },
      { id: "users", title: "Users", url: ROUTES.adminUsers, icon: icon(Users) },
      { id: "workspaces", title: "Workspaces", url: ROUTES.adminWorkspaces, icon: icon(Building2) },
      { id: "roles", title: "Roles & Permissions", url: ROUTES.adminRoles, icon: icon(ShieldCheck) },
    ],
  },
  {
    id: "billing",
    label: "Subscriptions & Billing",
    items: [
      { id: "plans", title: "Plans", url: ROUTES.adminPlans, icon: icon(BadgeDollarSign) },
      { id: "subscriptions", title: "Subscriptions", url: ROUTES.adminSubscriptions, icon: icon(Gauge) },
      { id: "payments", title: "Payments & Invoices", url: ROUTES.adminPayments, icon: icon(CreditCard) },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    items: [
      { id: "usage", title: "Usage & Quotas", url: ROUTES.adminUsage, icon: icon(ChartNoAxesColumn) },
      { id: "system", title: "System Health", url: ROUTES.adminSystem, icon: icon(Activity) },
      { id: "audit", title: "Audit Logs", url: ROUTES.adminAuditLogs, icon: icon(ScrollText) },
      { id: "support", title: "Customer Support", url: ROUTES.adminSupport, icon: icon(LifeBuoy) },
    ],
  },
  {
    id: "configuration",
    label: "Configuration",
    items: [{ id: "settings", title: "Settings", url: ROUTES.adminSettings, icon: icon(Settings) }],
  },
]

/** Overview only matches /admin exactly; every other item matches nested paths. */
export function isAdminItemActive(item: AdminNavItem, pathname: string): boolean {
  if (item.url === ROUTES.admin) return pathname === ROUTES.admin
  return pathname === item.url || pathname.startsWith(`${item.url}/`)
}

export function adminPageTitle(pathname: string): string {
  for (const section of ADMIN_NAV) {
    const item = section.items.find((entry) => isAdminItemActive(entry, pathname))
    if (item) return item.title
  }
  return "Administration"
}
