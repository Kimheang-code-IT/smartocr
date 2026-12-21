"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  DarkModeIcon,
  InformationCircleIcon,
  Sun03Icon,
  NotificationIcon,
  Upload01Icon,
} from "@hugeicons/core-free-icons";
import { getApi, useMockQuery, useDataVersion } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { formatRelative } from "@/lib/formatters";
import { buildBreadcrumbs, type BreadcrumbSegment } from "@/lib/navigation";

/**
 * Full header system in one file:
 * - sidebar trigger + dynamic breadcrumbs (route metadata + page context)
 * - notifications popover (recent activity)
 * - theme menu
 *
 * Global search lives in the sidebar; the account menu lives in the sidebar
 * footer — neither is duplicated here.
 */

export function SiteHeader() {
  const { theme, setTheme } = useTheme();

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-3 md:px-4">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mr-1 h-5" />
      <HeaderBreadcrumb />

      <div className="ml-auto flex items-center gap-1">
        <Popover>
          <PopoverTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Notifications" />
            }
          >
            <HugeiconsIcon icon={NotificationIcon} strokeWidth={2} className="size-4" />
          </PopoverTrigger>
          <NotificationsPopoverContent />
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Change theme">
                <HugeiconsIcon
                  icon={theme === "dark" ? DarkModeIcon : Sun03Icon}
                  strokeWidth={2}
                  className="size-4"
                />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setTheme("light")}>Light</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTheme("dark")}>Dark</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTheme("system")}>System</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function NotificationsPopoverContent() {
  const version = useDataVersion();
  const activity = useMockQuery(() => getApi().reports.listActivity(8), [version]);

  return (
    <PopoverContent align="end" className="w-80 p-3">
      <PopoverTitle className="flex items-center gap-2 text-sm font-medium">
        <HugeiconsIcon icon={NotificationIcon} strokeWidth={2} className="size-4" />
        Recent activity
      </PopoverTitle>
      <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
        {activity.loading ? (
          <p className="py-4 text-center text-xs text-muted-foreground">Loading activity…</p>
        ) : (activity.data ?? []).length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No activity yet — upload a document or run OCR.
          </p>
        ) : (
          (activity.data ?? []).map((event) => (
            <div key={event.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60">
              <HugeiconsIcon
                icon={
                  event.type === "ocr_failed"
                    ? Alert02Icon
                    : event.type === "document_uploaded"
                      ? Upload01Icon
                      : InformationCircleIcon
                }
                strokeWidth={2}
                className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
              />
              <div className="min-w-0 text-xs">
                <p className="truncate">{event.message}</p>
                <p className="text-[10px] text-muted-foreground">{formatRelative(event.at)}</p>
              </div>
            </div>
          ))
        )}
      </div>
      <Separator className="my-2" />
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-center"
        render={<Link href={ROUTES.dashboard} />}
      >
        View dashboard
      </Button>
    </PopoverContent>
  );
}

// ── Breadcrumbs (merged from layout/header-breadcrumb.tsx) ─────────────────

function HeaderBreadcrumb() {
  return (
    <Suspense fallback={<span className="text-sm text-muted-foreground">…</span>}>
      <HeaderBreadcrumbInner />
    </Suspense>
  );
}

function HeaderBreadcrumbInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const folderId = pathname.startsWith(ROUTES.documents)
    ? searchParams.get("folderId")
    : null;
  const helpSection = pathname.startsWith(ROUTES.help)
    ? searchParams.get("section")
    : null;

  const folderPath = useMockQuery(
    () =>
      folderId
        ? getApi().documents.getPath(folderId)
        : Promise.resolve([]),
    [folderId],
  );

  const documentName = useMockQuery(
    () => {
      if (!pathname.startsWith(`${ROUTES.documents}/`)) return Promise.resolve(undefined);
      const documentId = pathname.split("/").pop() ?? "";
      return getApi()
        .documents.get(documentId)
        .then((item) => item.name)
        .catch(() => undefined);
    },
    [pathname],
  );

  const segments = buildBreadcrumbs(pathname, {
    folderPath: (folderPath.data ?? []).map((f) => ({ id: f.id, name: f.name })),
    documentName: documentName.data,
    helpSection,
  });

  return (
    <Breadcrumb>
      <BreadcrumbList className="flex-nowrap">
        {segments.map((segment, index) => (
          <React.Fragment key={`${segment.label}-${index}`}>
            {index > 0 ? <BreadcrumbSeparator className="hidden sm:block" /> : null}
            <BreadcrumbItem className={index === 0 ? "hidden sm:block" : undefined}>
              {segment.href && index < segments.length - 1 ? (
                <BreadcrumbLink
                  render={<Link href={segment.href} />}
                  className={cnMax(segment)}
                >
                  {segment.label}
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className={cnMax(segment)}>
                  {segment.label}
                </BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </React.Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function cnMax(segment: BreadcrumbSegment): string {
  return segment.truncate
    ? "max-w-[160px] truncate sm:max-w-[220px]"
    : "whitespace-nowrap";
}
