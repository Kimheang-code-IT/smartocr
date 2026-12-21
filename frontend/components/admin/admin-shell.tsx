"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowLeft, LogOut, ShieldUser } from "lucide-react"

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
  SidebarFooter,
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
import { NotificationsDrawer } from "@/components/layout/notifications-drawer"
import { ADMIN_NAV, adminPageTitle, isAdminItemActive } from "@/lib/admin-navigation"
import { ROUTES } from "@/lib/config/env"
import { platformRoleLabel } from "@/lib/permissions"
import { useSession } from "@/lib/session"

/** Admin portal sidebar: its own sections, collapsible to icons, Sheet on mobile. */
export function AdminSidebar() {
  const pathname = usePathname()
  const { session, logout } = useSession()
  const { isMobile, setOpenMobile } = useSidebar()
  const close = () => {
    if (isMobile) setOpenMobile(false)
  }
  const user = session?.user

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

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Back to workspace"
              render={<Link href={ROUTES.dashboard} onClick={close} />}
            >
              <ArrowLeft />
              <span>Back to Workspace</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {user ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                tooltip={user.email}
                render={<div />}
                className="cursor-default hover:bg-transparent active:bg-transparent"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-medium">
                  {(user.name.trim()[0] ?? "A").toUpperCase()}
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-medium">{user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {platformRoleLabel(user.platformRole)}
                  </span>
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign out" onClick={() => void logout()}>
              <LogOut />
              <span>Sign Out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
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
      <Separator orientation="vertical" className="mr-1 h-5" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            {onOverview ? (
              <BreadcrumbPage>Administration</BreadcrumbPage>
            ) : (
              <BreadcrumbLink render={<Link href={ROUTES.admin} />}>Administration</BreadcrumbLink>
            )}
          </BreadcrumbItem>
          {onOverview ? null : (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-700 sm:inline dark:text-amber-400">
          Demo data · no backend
        </span>
        <NotificationsDrawer />
        <HeaderUserMenu portal="admin" />
      </div>
    </header>
  )
}
