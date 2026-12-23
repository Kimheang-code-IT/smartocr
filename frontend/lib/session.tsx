"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { getApi, errorMessageOf } from "@/lib/api/api-client";
import { clearApiCache } from "@/lib/api/cached-api";
import { remoteState } from "@/lib/api/remote-state";
import { sessionRoleOf, writeRoleCookie } from "@/lib/auth-routing";
import { ROUTES } from "@/lib/config/env";
import type { Session } from "@/lib/types";

/**
 * Demo session context (spec §4.1).
 *
 * The mock auth service stores only the fixture identity (name/email) in
 * localStorage — never passwords. A refresh keeps the demo signed in; real
 * OAuth/OIDC is deferred to the FastAPI milestone.
 */

interface SessionContextValue {
  session: Session | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<string | undefined>;
  signup: (name: string, email: string, password: string) => Promise<string | undefined>;
  logout: () => Promise<void>;
  /** Re-reads the session (after profile changes, or to notice a revoked session). */
  refresh: () => Promise<void>;
  /** Clears the local session after the server already ended it (account deleted). */
  endLocally: () => void;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = React.useState<Session | null>(null);
  const [loading, setLoading] = React.useState(true);
  const router = useRouter();

  const ownerRef = React.useRef("");

  // The proxy's role hint changes together with the session, before any
  // navigation, so server redirects never work from a stale role.
  const setSession = React.useCallback((next: Session | null) => {
    const owner = next ? `${next.user.id}:${next.workspace?.id ?? ""}` : "";
    if (owner !== ownerRef.current) {
      // Never show one account's or workspace's settings to another.
      ownerRef.current = owner;
      remoteState.reset();
      clearApiCache();
    }
    writeRoleCookie(next ? sessionRoleOf(next.user) : null);
    setSessionState(next);
  }, []);

  React.useEffect(() => {
    let alive = true;
    getApi()
      .auth.getSession()
      .then((value) => {
        if (alive) setSession(value);
      })
      .catch(() => {
        // API unreachable or not configured: treat as signed out (fail
        // closed). Protected layouts then redirect to the login page.
        if (alive) setSession(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [setSession]);

  const login = React.useCallback(
    async (email: string, password: string) => {
      try {
        const next = await getApi().auth.login({ email, password });
        setSession(next);
        // The auth layout routes the user on, by role and `?next=`.
        return undefined;
      } catch (error) {
        return errorMessageOf(error);
      }
    },
    [setSession],
  );

  const signup = React.useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const next = await getApi().auth.signup({ name, email, password });
        setSession(next);
        return undefined;
      } catch (error) {
        return errorMessageOf(error);
      }
    },
    [setSession],
  );

  const logout = React.useCallback(async () => {
    await getApi().auth.logout();
    setSession(null);
    router.push(ROUTES.login);
  }, [router, setSession]);

  const refresh = React.useCallback(async () => {
    try {
      setSession(await getApi().auth.getSession());
    } catch {
      // Keep the current session on a transient failure; protected calls
      // still fail with 401 if it really ended.
    }
  }, [setSession]);

  const endLocally = React.useCallback(() => {
    setSession(null);
    router.push(ROUTES.login);
  }, [router, setSession]);

  const value = React.useMemo(
    () => ({ session, loading, login, signup, logout, refresh, endLocally }),
    [session, loading, login, signup, logout, refresh, endLocally],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = React.useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
