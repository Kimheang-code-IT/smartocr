"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { AppSidebar } from "@/components/layout/app-sidebar";
import { SiteHeader } from "@/components/layout/site-header";
import { AiAssistantSheet } from "@/components/assistant/ai-assistant-sheet";
import { AssistantProvider } from "@/components/assistant/assistant-context";
import { SettingsProvider } from "@/components/layout/settings";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { ROUTES } from "@/lib/config/env";

/**
 * App shell (spec §4.2): one sidebar-08 layout, one header, shared AI Sheet
 * host, Settings dialog host, demo session guard. No page repeats the shell.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !session) {
      router.replace(ROUTES.login);
    }
  }, [loading, session, router]);

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Spinner className="size-5" />
          <p className="text-sm">Checking demo session…</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-svh items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-medium">Demo session expired</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your SmartOCR demo session is no longer active. Sign in again to continue — the
            demo keeps all seeded data available.
          </p>
          <Button className="mt-4" render={<a href={ROUTES.login} />}>
            Go to sign in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AssistantProvider>
      <SettingsProvider>
        <SidebarProvider className="h-dvh overflow-hidden">
          <AppSidebar />
          <SidebarInset className="min-h-0 min-w-0 flex-col overflow-hidden">
            <SiteHeader />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
          </SidebarInset>
          <AiAssistantSheet />
        </SidebarProvider>
      </SettingsProvider>
    </AssistantProvider>
  );
}
