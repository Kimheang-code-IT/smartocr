"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ShieldUser } from "lucide-react"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { HeaderUserMenu } from "@/components/layout/site-header"
import { AdminNotificationsDrawer } from "@/components/admin/admin-notifications"
import { ADMIN_NAV, adminPageTitle, isAdminItemActive } from "@/lib/admin-navigation"
import { ROUTES } from "@/lib/config/env"

/** Admin portal sidebar: its own sections, collapsible to icons, Sheet on mobile. */
export function AdminSidebar() {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const close = () => {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="SmartOCR Admin"
              render={<Link href={ROUTES.admin} onClick={close} />}
            >
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ShieldUser className="size-4" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-semibold">SmartOCR Admin</span>
                <span className="truncate text-xs text-muted-foreground">Platform administration</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {ADMIN_NAV.map((section) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarMenu>
              {section.items.map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    isActive={isAdminItemActive(item, pathname)}
                    tooltip={item.title}
                    render={<Link href={item.url} onClick={close} />}
                  >
                    {item.icon}
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  )
}

/** Admin portal header: trigger, "Admin › Page" breadcrumbs, notifications, account. */
export function AdminHeader() {
  const pathname = usePathname()
  const title = adminPageTitle(pathname)
  const onOverview = pathname === ROUTES.admin

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 md:px-4">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mr-1 h-5 data-vertical:self-center" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className={onOverview ? undefined : "hidden sm:block"}>
            {onOverview ? (
              <BreadcrumbPage>Administration</BreadcrumbPage>
            ) : (
              <BreadcrumbLink render={<Link href={ROUTES.admin} />}>Administration</BreadcrumbLink>
            )}
          </BreadcrumbItem>
          {onOverview ? null : (
            <>
              <BreadcrumbSeparator className="hidden sm:block" />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="block truncate">{title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <AdminNotificationsDrawer />
        <HeaderUserMenu portal="admin" />
      </div>
    </header>
  )
}
