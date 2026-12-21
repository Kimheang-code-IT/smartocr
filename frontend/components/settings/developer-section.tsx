"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, ChartColumn, Copy, KeyRound, Logs, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader, SettingGroup, SettingRow, UnsupportedNote } from "@/components/settings/shared";
import { apiMode, getApi, useMockQuery } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { RUNTIME } from "@/lib/config/runtime";
import { formatCount } from "@/lib/formatters";
import { resetDemoData } from "@/lib/mock/db";
import { isPlatformAdmin } from "@/lib/permissions";
import { useT } from "@/lib/preferences";
import { useSession } from "@/lib/session";

const API_VERSION = "v1";

function monthRange(now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  return { from, to: now.toISOString().slice(0, 10) };
}

export function DeveloperSection({ onNavigate }: { onNavigate: () => void }) {
  const t = useT();
  const { session } = useSession();
  const mock = apiMode() === "mock";
  const baseUrl = RUNTIME.apiBaseUrl ? `${RUNTIME.apiBaseUrl}/api/${API_VERSION}` : null;
  const [range] = React.useState(monthRange);
  const usage = useMockQuery(() => getApi().reports.getUsage(range), [range.from]);
  const [confirmReset, setConfirmReset] = React.useState(false);
  const canReset = mock && !!session && (session.user.role === "owner" || isPlatformAdmin(session.user));

  const copy = async () => {
    if (!baseUrl) return;
    try {
      await navigator.clipboard.writeText(baseUrl);
      toast.success("Base URL copied");
    } catch {
      toast.error("Couldn't copy. Select the URL and copy it manually.");
    }
  };

  const links = [
    { href: ROUTES.apiKeys, label: "API keys", hint: "Create, rotate and revoke keys. Secrets are shown once.", icon: KeyRound },
    { href: ROUTES.apiUsage, label: "Usage", hint: "Requests, errors and quota.", icon: ChartColumn },
    { href: ROUTES.systemLogs, label: "API logs", hint: "Every request with status and latency.", icon: Logs },
    { href: ROUTES.apiDocs, label: "API documentation", hint: "Endpoints, authentication and examples.", icon: BookOpen },
  ];

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader title={t("settings.developer")} description="Your access to the SmartOCR REST API. Keys and logs are managed on their own pages." />

      <SettingGroup title="Access">
        <SettingRow
          label="API access"
          description={mock ? "Demo mode: requests are simulated in this browser; no real API is called." : "Use an API key from this workspace in the Authorization header."}
        >
          <Badge variant={mock ? "outline" : "secondary"}>{mock ? "Demo" : "Live"}</Badge>
        </SettingRow>
        <SettingRow
          label="Base URL"
          description={baseUrl ? undefined : mock ? "No public endpoint in demo mode." : "Not configured on this deployment."}
        >
          {baseUrl ? (
            <>
              <code className="max-w-56 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{baseUrl}</code>
              <Button size="icon-sm" variant="ghost" onClick={() => void copy()} aria-label="Copy base URL">
                <Copy className="size-4" aria-hidden />
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          )}
        </SettingRow>
        <SettingRow label="API version">
          <code className="font-mono text-sm">{API_VERSION}</code>
        </SettingRow>
        <SettingRow
          label="Requests this month"
          description={usage.data ? `Since ${range.from}${mock ? " · demo quota" : ""}` : undefined}
        >
          {usage.error ? (
            <span className="text-sm text-muted-foreground">Unavailable</span>
          ) : usage.data ? (
            <span className="text-sm tabular-nums">
              {formatCount(usage.data.quotaUsed)} / {formatCount(usage.data.quotaLimit)}
            </span>
          ) : (
            <Skeleton className="h-4 w-24" />
          )}
        </SettingRow>
      </SettingGroup>

      <nav aria-label="Developer pages" className="grid gap-2 sm:grid-cols-2">
        {links.map(({ href, label, hint, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className="flex items-start gap-3 rounded-lg border p-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
          </Link>
        ))}
      </nav>

      <UnsupportedNote>
        Not available yet: webhooks, choosing the response format, and per-user request logging settings. They need
        server support and aren&apos;t shown as working options. Access and quotas follow your workspace role; no
        subscription plans exist yet.
      </UnsupportedNote>

      {canReset ? (
        <SettingGroup title="Demo tools">
          <SettingRow
            label="Reset demo data"
            description="Restores the sample documents, folders, jobs, keys and chats in this browser. Saved settings are kept."
          >
            <Button size="sm" variant="outline" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="size-4" aria-hidden />
              Reset…
            </Button>
          </SettingRow>
        </SettingGroup>
      ) : null}

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset demo data?</AlertDialogTitle>
            <AlertDialogDescription>
              Documents, folders, jobs, API keys and conversations in this browser return to the sample records. No
              real backend is touched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetDemoData();
                setConfirmReset(false);
                toast.success("Demo data reset");
              }}
            >
              Reset demo data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
