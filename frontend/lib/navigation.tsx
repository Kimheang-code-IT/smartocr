import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ComputerTerminalIcon,
  DashboardSpeed01Icon,
  Folder01Icon,
  HelpCircleIcon,
  Key01Icon,
  ChartAnalysisIcon,
  Settings05Icon,
  UserAccountIcon,
  ShieldUserIcon,
  ArchiveIcon,
  HistoryIcon,
  File02Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { ROUTES } from "@/lib/config/env";

/**
 * Centralized, typed navigation + route metadata (spec §3/§11).
 *
 * Top-level navigation is intentionally FLAT (no nested submenus): five main
 * links plus a System group. Route titles here drive the dynamic header
 * breadcrumbs; components never keep their own nav arrays.
 */

export type SidebarNavItem =
  | {
      kind: "link";
      id: string;
      title: string;
      url: string;
      icon: ReactNode;
      /** Prefix/pathname matching for active highlighting on nested routes. */
      activePrefix?: string;
    }
  | {
      kind: "action";
      id: string;
      title: string;
      icon: ReactNode;
      /** Handled by the sidebar component (Settings dialog). */
      action: "settings";
    };

export const MAIN_NAV_ITEMS: SidebarNavItem[] = [
  {
    kind: "link",
    id: "dashboard",
    title: "Dashboard",
    url: ROUTES.dashboard,
    icon: <HugeiconsIcon icon={DashboardSpeed01Icon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "ocr",
    title: "OCR Workspace",
    url: ROUTES.ocr,
    icon: <HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "documents",
    title: "Documents",
    url: ROUTES.documents,
    icon: <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} />,
    activePrefix: ROUTES.documents,
  },
  {
    kind: "link",
    id: "api-keys",
    title: "API Keys",
    url: ROUTES.apiKeys,
    icon: <HugeiconsIcon icon={Key01Icon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "api-usage",
    title: "API Usage",
    url: ROUTES.apiUsage,
    icon: <HugeiconsIcon icon={ChartAnalysisIcon} strokeWidth={2} />,
  },
];

export const SYSTEM_GROUP_LABEL = "System";

export const SYSTEM_NAV_ITEMS: SidebarNavItem[] = [
  {
    kind: "action",
    id: "settings",
    title: "Settings",
    icon: <HugeiconsIcon icon={Settings05Icon} strokeWidth={2} />,
    action: "settings",
  },
  {
    kind: "link",
    id: "help",
    title: "Help & Support",
    url: ROUTES.help,
    icon: <HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} />,
  },
];

export const ADMIN_GROUP_LABEL = "Administration";

export const MODULE_GROUP_LABEL = "Modules";

export const MODULE_NAV_ITEMS: SidebarNavItem[] = [
  {
    kind: "link",
    id: "quotations",
    title: "Quotations",
    url: ROUTES.quotations,
    icon: <HugeiconsIcon icon={File02Icon} strokeWidth={2} />,
    activePrefix: ROUTES.quotations,
  },
  {
    kind: "link",
    id: "directory",
    title: "Team Members",
    url: ROUTES.directory,
    icon: <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} />,
    activePrefix: ROUTES.directory,
  },
  {
    kind: "link",
    id: "system-logs",
    title: "Audit Trail",
    url: ROUTES.systemLogs,
    icon: <HugeiconsIcon icon={HistoryIcon} strokeWidth={2} />,
    activePrefix: ROUTES.systemLogs,
  },
];

export const ADMIN_NAV_ITEMS: SidebarNavItem[] = [
  {
    kind: "link",
    id: "admin-users",
    title: "User Management",
    url: ROUTES.adminUsers,
    icon: <HugeiconsIcon icon={UserAccountIcon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "admin-roles",
    title: "Roles & Permissions",
    url: ROUTES.adminRoles,
    icon: <HugeiconsIcon icon={ShieldUserIcon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "admin-archive",
    title: "Archive",
    url: ROUTES.adminArchive,
    icon: <HugeiconsIcon icon={ArchiveIcon} strokeWidth={2} />,
  },
  {
    kind: "link",
    id: "admin-audit-logs",
    title: "Audit Logs",
    url: ROUTES.adminAuditLogs,
    icon: <HugeiconsIcon icon={HistoryIcon} strokeWidth={2} />,
  },
];

/** True when `pathname` points at this item's route (incl. nested pages). */
export function isNavItemActive(
  item: Extract<SidebarNavItem, { kind: "link" }>,
  pathname: string,
): boolean {
  if (item.activePrefix) return pathname.startsWith(item.activePrefix);
  if (item.url === ROUTES.dashboard) return pathname === ROUTES.dashboard;
  return pathname === item.url || pathname.startsWith(`${item.url}/`);
}

// ── Dynamic breadcrumb metadata (spec §11) ─────────────────────────────────

export type BreadcrumbSegment = {
  label: string;
  href?: string;
  /** Rendered with ellipsis/truncation on narrow screens. */
  truncate?: boolean;
};

const STATIC_ROUTE_TITLES: Record<string, string> = {
  [ROUTES.dashboard]: "Dashboard",
  [ROUTES.ocr]: "OCR Workspace",
  [ROUTES.documents]: "Documents",
  [ROUTES.apiKeys]: "API Keys",
  [ROUTES.apiUsage]: "API Usage",
  [ROUTES.help]: "Help & Support",
  [ROUTES.extraction]: "Processing History",
  [ROUTES.adminUsers]: "User Management",
  [ROUTES.adminRoles]: "Roles & Permissions",
  [ROUTES.adminArchive]: "Archive",
  [ROUTES.adminAuditLogs]: "Audit Logs",
};

export function routeTitle(pathname: string): string | undefined {
  return STATIC_ROUTE_TITLES[pathname];
}

/** Build header breadcrumbs for the current route + query context. */
export function buildBreadcrumbs(
  pathname: string,
  context?: {
    /** Documents folder path (folder id → name chain). */
    folderPath?: { id: string; name: string }[];
    /** Open document name for /documents/[documentId]. */
    documentName?: string;
    /** Help & Support deep-link section (?section=api-documentation). */
    helpSection?: string | null;
  },
): BreadcrumbSegment[] {
  const segments: BreadcrumbSegment[] = [{ label: "Home", href: ROUTES.dashboard }];

  if (pathname.startsWith(ROUTES.documents)) {
    segments.push({ label: "Documents", href: ROUTES.documents });
    if (pathname.startsWith(`${ROUTES.documents}/`)) {
      segments.push({
        label: context?.documentName ?? "Document",
        truncate: true,
      });
    } else if (context?.folderPath?.length) {
      for (const folder of context.folderPath) {
        segments.push({
          label: folder.name,
          href: `${ROUTES.documents}?folderId=${folder.id}`,
          truncate: true,
        });
      }
    }
    return segments;
  }

  if (pathname.startsWith(ROUTES.help)) {
    segments.push({ label: "Help & Support", href: ROUTES.help });
    if (context?.helpSection === "api-documentation") {
      segments.push({ label: "API Documentation" });
    }
    return segments;
  }

  const title = routeTitle(pathname);
  if (title) segments.push({ label: title });
  else segments.push({ label: "SmartOCR" });
  return segments;
}

/** Help & Support section ids (shared by page + breadcrumb). */
export const HELP_SECTIONS = [
  { id: "getting-started", title: "Getting Started" },
  { id: "ocr-workspace-guide", title: "OCR Workspace Guide" },
  { id: "document-management", title: "Document Management" },
  { id: "api-documentation", title: "API Documentation" },
  { id: "faq", title: "FAQ" },
  { id: "support", title: "Support" },
] as const;
