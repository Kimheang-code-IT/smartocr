import Link from "next/link";

import { APP_NAME, APP_TAGLINE } from "@/lib/config/env";

/**
 * Auth layout: centered card area with the SmartOCR brand and an explicit
 * demo-mode note (spec §4.1). Login/signup pages render inside this frame.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="flex flex-col items-center gap-1 text-center">
        <Link
          href="/"
          className="flex items-center gap-2 font-medium"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
            S
          </span>
          <span className="text-lg">{APP_NAME}</span>
          
        </Link>
        <p className="text-sm text-muted-foreground">{APP_TAGLINE}</p>
      </div>
      <div className="w-full max-w-sm md:max-w-3xl">{children}</div>
      <p className="max-w-md text-center text-xs text-muted-foreground">
        Authentication is handled by the SmartOCR identity service. No passwords are stored in the browser.
      </p>
    </div>
  );
}
