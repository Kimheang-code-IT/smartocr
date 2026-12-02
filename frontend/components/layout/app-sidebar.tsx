"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  ChartAnalysisIcon,
  CommandIcon,
  ComputerTerminalIcon,
  DashboardSpeed01Icon,
  Folder01Icon,
  HelpCircleIcon,
  Key01Icon,
  Logout01Icon,
  Search01Icon,
  SquarePlusIcon,
  Tick02Icon,
  UnfoldMoreIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ROUTES } from "@/lib/config/env";
import { OCR_STATUS_LABEL, formatRelative } from "@/lib/formatters";
import {
  ADMIN_GROUP_LABEL,
  ADMIN_NAV_ITEMS,
  MAIN_NAV_ITEMS,
  MODULE_GROUP_LABEL,
  MODULE_NAV_ITEMS,
  SYSTEM_GROUP_LABEL,
  SYSTEM_NAV_ITEMS,
  isNavItemActive,
  type SidebarNavItem,
} from "@/lib/navigation";
import { useSession } from "@/lib/session";
import type { Document, OcrStatus } from "@/lib/types";
import { useSettings } from "./settings";

/**
 * Full sidebar system in one file:
 * - workspace switcher (fixed header)
 * - global document/page search (command palette, Ctrl/Cmd+K)
 * - navigation from `lib/navigation.tsx` (+ System group)
 * - logout action in the workspace switcher menu
 * - `collapsible="icon"` + SidebarRail for icon-only collapse
 */

const WORKSPACES = [
  { id: "smartocr-team", name: "SmartOCR Team", plan: "Workspace", available: true },
  { id: "personal", name: "Personal Sandbox", plan: "Workspace", available: true },
  { id: "thesis-prod", name: "Thesis Production", plan: "Not connected yet", available: false },
] as const;

const WORKSPACE_STORAGE_KEY = "smartocr.demo.workspace.v1";

function readStoredWorkspace(): string {
  if (typeof window === "undefined") return WORKSPACES[0].id;
  try {
    return window.localStorage.getItem(WORKSPACE_STORAGE_KEY) ?? WORKSPACES[0].id;
  } catch {
    return WORKSPACES[0].id;
  }
}

function SidebarWorkspaceSwitcher() {
  const { session, logout } = useSession();
  const [workspaceId, setWorkspaceId] = React.useState<string>(() => readStoredWorkspace());
  const workspace = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0];

  const select = (id: string, available: boolean) => {
    if (!available) {
      toast.info("This workspace is not connected yet.", {
        description: "Multi-workspace support arrives with the FastAPI backend.",
      });
      return;
    }
    setWorkspaceId(id);
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
    } catch {
      // Private-mode storage: keep the choice in memory for this session.
    }
  };

  const user = session?.user;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" title={workspace.name} />}
          >
            <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <HugeiconsIcon icon={CommandIcon} strokeWidth={2} className="size-4" />
            </div>
            <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{workspace.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {user ? user.email : "demo@smartocr.local"}
              </span>
            </div>
            <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} className="ml-auto shrink-0 size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64 min-w-(--sidebar-width)" side="bottom" align="start" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-2 px-2 py-1.5 text-xs font-normal text-muted-foreground">
                <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} className="size-3.5" />
                Workspaces
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuGroup>
              {WORKSPACES.map((w) => (
                <DropdownMenuItem
                  key={w.id}
                  disabled={!w.available}
                  className="gap-2"
                  onSelect={() => select(w.id, w.available)}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                    <HugeiconsIcon icon={CommandIcon} strokeWidth={2} className="size-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{w.name}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{w.plan}</span>
                  </span>
                  {w.id === workspace.id ? (
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-4 text-primary" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onSelect={() =>
                  toast.info("Workspace creation is not available yet.")
                }
              >
                <HugeiconsIcon icon={SquarePlusIcon} strokeWidth={2} className="size-4" />
                New workspace
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href={ROUTES.dashboard} />}>
                <HugeiconsIcon icon={CommandIcon} strokeWidth={2} className="size-4" />
                Open workspace home
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void logout()}>
              <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} className="size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

const OCR_BADGE_TONE: Record<OcrStatus, string> = {
  not_processed: "text-muted-foreground",
  queued: "text-blue-600 dark:text-blue-400",
  processing: "text-blue-600 dark:text-blue-400",
  needs_review: "text-amber-600 dark:text-amber-400",
  completed: "text-emerald-600 dark:text-emerald-400",
  failed: "text-red-600 dark:text-red-400",
};

const NAVIGATION_ACTIONS = [
  { label: "Dashboard", url: ROUTES.dashboard, icon: <HugeiconsIcon icon={DashboardSpeed01Icon} strokeWidth={2} className="size-4" /> },
  { label: "OCR Workspace", url: ROUTES.ocr, icon: <HugeiconsIcon icon={ComputerTerminalIcon} strokeWidth={2} className="size-4" /> },
  { label: "Documents", url: ROUTES.documents, icon: <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-4" /> },
  { label: "API Keys", url: ROUTES.apiKeys, icon: <HugeiconsIcon icon={Key01Icon} strokeWidth={2} className="size-4" /> },
  { label: "API Usage", url: ROUTES.apiUsage, icon: <HugeiconsIcon icon={ChartAnalysisIcon} strokeWidth={2} className="size-4" /> },
  { label: "Help & Support", url: ROUTES.help, icon: <HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} className="size-4" /> },
];

function SidebarSearch() {
  const [open, setOpen] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const router = useRouter();
  const { state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const version = useDataVersion();
  const debouncedSearch = useDebouncedValue(searchTerm, 200);
  const results = useMockQuery(
    () => getApi().documents.searchAll(debouncedSearch),
    [debouncedSearch, version],
  );

  // Global shortcut: Ctrl/Cmd + K (kept working from anywhere in the shell).
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navigate = React.useCallback(
    (url: string) => {
      setOpen(false);
      router.push(url);
    },
    [router],
  );

  const trigger = collapsed ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label="Search (Ctrl+K)" className="mx-auto" />
        }
      >
        <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4" />
      </TooltipTrigger>
      <TooltipContent side="right">
        <p>Search</p>
        <span className="ml-2 text-muted-foreground">Ctrl K</span>
      </TooltipContent>
    </Tooltip>
  ) : (
    <Button
      variant="outline"
      size="sm"
      className="w-full justify-start px-2.5 text-muted-foreground"
      onClick={() => setOpen(true)}
      aria-label="Search documents and pages"
    >
      <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4" />
      <span className="flex-1 text-left">Search…</span>
      <kbd className="pointer-events-none font-mono text-[10px] text-muted-foreground">
        Ctrl K
      </kbd>
    </Button>
  );

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>{trigger}</SidebarMenuItem>
      </SidebarMenu>

      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search documents and navigate">
        <div className="relative">
          <CommandInput
            placeholder="Search documents, folders and pages…"
            value={searchTerm}
            onValueChange={setSearchTerm}
          />
          {searchTerm ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2"
              onClick={() => setSearchTerm("")}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
            </Button>
          ) : null}
        </div>
        <CommandList>
          <CommandEmpty>
            {searchTerm
              ? `No results match “${searchTerm}”.`
              : "Type to search the workspace."}
          </CommandEmpty>
          <CommandGroup heading="Documents">
            {(results.data ?? []).map((doc: Document) => (
              <CommandItem
                key={doc.id}
                value={`${doc.name} ${doc.category}`}
                onSelect={() => navigate(ROUTES.documentDetail(doc.id))}
              >
                <span className="mr-2 opacity-60">
                  <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate" lang="und">
                  {doc.name}
                </span>
                <span className={`text-xs ${OCR_BADGE_TONE[doc.ocrStatus]}`}>
                  {OCR_STATUS_LABEL[doc.ocrStatus]}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Navigation">
            {NAVIGATION_ACTIONS.map((item) => (
              <CommandItem
                key={item.url}
                value={item.label}
                onSelect={() => navigate(item.url)}
              >
                <span className="mr-2">{item.icon}</span>
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Recent activity">
            <RecentActivityItems onNavigate={navigate} />
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}

function RecentActivityItems({ onNavigate }: { onNavigate: (url: string) => void }) {
  const version = useDataVersion();
  const activity = useMockQuery(() => getApi().reports.listActivity(5), [version]);
  if ((activity.data ?? []).length === 0) return null;
  return (
    <>
      {(activity.data ?? []).map((event) => (
        <CommandItem
          key={event.id}
          value={event.message}
          disabled={!event.documentId}
          onSelect={() => event.documentId && onNavigate(ROUTES.documentDetail(event.documentId))}
          className={event.documentId ? "" : "opacity-60"}
        >
          <span className="min-w-0 flex-1 truncate text-xs">{event.message}</span>
          <span className="text-[10px] text-muted-foreground">{formatRelative(event.at)}</span>
        </CommandItem>
      ))}
    </>
  );
}

function SidebarNavigation() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const { openSettings } = useSettings();

  const handleSelect = () => {
    // Close the mobile off-canvas sidebar after navigating.
    if (isMobile) setOpenMobile(false);
  };

  const renderItem = (item: SidebarNavItem) => {
    if (item.kind === "action") {
      return (
        <SidebarMenuItem key={item.id}>
          <SidebarMenuButton tooltip={item.title} onClick={() => { handleSelect(); openSettings(); }}>
            {item.icon}
            <span>{item.title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      );
    }
    const active = isNavItemActive(item, pathname);
    return (
      <SidebarMenuItem key={item.id}>
        <SidebarMenuButton
          isActive={active}
          tooltip={item.title}
          render={<Link href={item.url} onClick={handleSelect} />}
        >
          {item.icon}
          <span>{item.title}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">{MAIN_NAV_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>{MODULE_GROUP_LABEL}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">{MODULE_NAV_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>{ADMIN_GROUP_LABEL}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">{ADMIN_NAV_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarGroup className="mt-auto">
        <SidebarGroupLabel>{SYSTEM_GROUP_LABEL}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">{SYSTEM_NAV_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarWorkspaceSwitcher />
        <SidebarSearch />
      </SidebarHeader>
      <SidebarContent>
        <SidebarNavigation />
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
