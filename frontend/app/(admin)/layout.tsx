"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";

import { AdminHeader, AdminSidebar } from "@/components/admin/admin-shell";
import { SettingsProvider } from "@/components/layout/settings";
import { PageProblemLine } from "@/components/shared/problem-line";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { useIsCompact } from "@/hooks/use-mobile";
import { ROUTES } from "@/lib/config/env";
import { isPlatformAdmin } from "@/lib/permissions";
import { useSession } from "@/lib/session";

/**
 * Admin portal shell — separate from the workspace shell in app/(app).
 *
 * Nothing of the portal renders until the session has loaded AND the
 * re-resolved user holds a platform role (no admin UI flash). This guard is
 * UX only: the data itself comes from getApi().platform, which re-checks the
 * role on every call (401/403). A real deployment must enforce the same on
 * the server — see the missing-API notes in the admin pages.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  const router = useRouter();
  const compact = useIsCompact();
  const [sidebarOpen, setSidebarOpen] = React.useState<boolean | null>(null);
  const pathname = usePathname();

  React.useEffect(() => {
    if (!loading && !session) {
      router.replace(`${ROUTES.login}?next=${encodeURIComponent(pathname)}`);
    }
  }, [loading, session, router, pathname]);

  if (loading || !session) {
    return (
      <div className="flex min-h-svh items-center justify-center" role="status">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Spinner className="size-5" />
          <p className="text-sm">{loading ? "Checking access…" : "Redirecting to sign in…"}</p>
        </div>
      </div>
    );
  }

  if (!isPlatformAdmin(session.user)) {
    return (
      <main className="flex min-h-svh items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted">
            <ShieldAlert className="size-5 text-muted-foreground" />
          </span>
          <p className="mt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            403 · Forbidden
          </p>
          <h1 className="mt-1 text-lg font-semibold">You don&apos;t have access to this page</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Platform administration is limited to SmartOCR administrators. Workspace owner and
            member roles don&apos;t include it.
          </p>
          <Button className="mt-5" nativeButton={false} render={<Link href={ROUTES.dashboard} />}>
            Back to workspace
          </Button>
        </div>
      </main>
    );
  }

  return (
    <SettingsProvider>
      <SidebarProvider
        className="h-dvh overflow-hidden"
        open={sidebarOpen ?? !compact}
        onOpenChange={setSidebarOpen}
      >
        <AdminSidebar />
        <SidebarInset className="min-h-0 min-w-0 flex-col overflow-hidden md:rounded-[12px]!">
          <AdminHeader />
          <PageProblemLine />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </SettingsProvider>
  );
}
