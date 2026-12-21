"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { MOCK_CONFIG, ROUTES } from "@/lib/config/env";
import type { Session } from "@/lib/types";
import { Spinner } from "@/components/ui/spinner";

/**
 * Entry point: send visitors to the demo dashboard when a demo session
 * exists, otherwise to the login screen. Session state lives in localStorage
 * under a versioned key (mock only — see `lib/session.tsx`).
 */
export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    let session: Session | null = null;
    try {
      const raw = window.localStorage.getItem(MOCK_CONFIG.sessionStorageKey);
      if (raw) session = JSON.parse(raw) as Session;
    } catch {
      session = null;
    }
    router.replace(session?.user?.email ? ROUTES.dashboard : ROUTES.login);
  }, [router]);

  return (
    <div className="flex min-h-svh items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Spinner className="size-5" />
        <p className="text-sm">Loading SmartOCR …</p>
      </div>
    </div>
  );
}
