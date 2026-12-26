"use client";

import * as React from "react";
import Link from "next/link";
import { Check, BookOpen, ChartColumn, Copy, KeyRound, Logs } from "lucide-react";

import { useCopy } from "@/hooks/use-copy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader, SettingGroup, SettingRow, UnsupportedNote } from "@/components/settings/shared";
import { apiMode, getApi, useMockQuery } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { RUNTIME } from "@/lib/config/runtime";
import { formatCount } from "@/lib/formatters";
import { useT } from "@/lib/preferences";

const API_VERSION = "v1";

function monthRange(now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  return { from, to: now.toISOString().slice(0, 10) };
}

export function DeveloperSection({ onNavigate }: { onNavigate: () => void }) {
  const t = useT();
  const mock = apiMode() === "mock";
  const baseUrl = RUNTIME.apiBaseUrl ? `${RUNTIME.apiBaseUrl}/api/${API_VERSION}` : null;
  const [range] = React.useState(monthRange);
  const usage = useMockQuery(() => getApi().reports.getUsage(range), [range.from]);

  const { copied, copy } = useCopy();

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
          description={mock ? "The public API isn't open yet. You can create keys now." : "Use an API key from this workspace in the Authorization header."}
        >
          <Badge variant={mock ? "outline" : "secondary"}>{mock ? "Coming soon" : "Live"}</Badge>
        </SettingRow>
        <SettingRow
          label="Base URL"
          description={baseUrl ? undefined : "Available when the API opens."}
        >
          {baseUrl ? (
            <>
              <code className="max-w-56 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{baseUrl}</code>
              <Button size="icon-sm" variant="ghost" onClick={() => void copy(baseUrl)} aria-label="Copy base URL">
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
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
          description={usage.data ? `Since ${range.from}` : undefined}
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
        Webhooks and per-user request logging aren&apos;t available yet.
      </UnsupportedNote>

    </div>
  );
}
