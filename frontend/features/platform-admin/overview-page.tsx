"use client";

import * as React from "react";
import Link from "next/link";

import {
  AdminCard,
  JobsByDayChart,
  StatTile,
  StatTileSkeleton,
} from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { RefreshButton, formatLogTime } from "@/components/shared/list-table";
import { ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { getApi, useDataVersion, useMockQuery, refreshQueries } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { formatMoney, isPaying, sumCents } from "@/lib/billing";
import { formatBytes } from "@/lib/formatters";

/** /admin — platform-wide numbers. */
export function AdminOverviewPage() {
  const version = useDataVersion();
  const overview = useMockQuery(() => getApi().platform.getOverview(), [version]);
  const audit = useMockQuery(() => getApi().platform.listAuditLogs(), [version]);
  const subscriptions = useMockQuery(() => getApi().platform.listSubscriptions(), [version]);
  const paying = subscriptions.data?.filter(isPaying);
  const data = overview.data;
  const number = (value: number) => value.toLocaleString("en-US");

  return (
    <AppPageLayout>
      <div className="flex flex-col gap-5">
        <PageHeader
          className="pb-0"
          title="Platform overview"
          description="Users, documents and OCR activity across all workspaces."
          actions={
            <RefreshButton
              label="Refresh overview"
              spinning={overview.loading}
              onClick={refreshQueries}
            />
          }
        />

        {overview.error ? (
          <ErrorState
            message={overview.error}
            action={
              <Button variant="outline" onClick={refreshQueries}>
                Try again
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {!data ? (
              Array.from({ length: 8 }, (_, i) => <StatTileSkeleton key={i} />)
            ) : (
              <>
                <StatTile
                  label="Users"
                  value={number(data.users.total)}
                  hint={`${data.users.active} active · ${data.users.suspended} suspended`}
                />
                <StatTile label="Workspaces" value={number(data.workspaces)} />
                <StatTile label="Documents" value={number(data.documents)} hint={`${formatBytes(data.storageBytes)} stored`} />
                <StatTile
                  label="OCR jobs"
                  value={number(data.ocr.total)}
                  hint={`${data.ocr.completed} completed · ${data.ocr.failed} failed · ${data.ocr.inFlight} running`}
                />
                <StatTile label="Pages processed" value={number(data.ocr.pages)} hint="Completed jobs only" />
                <StatTile label="API requests" value={number(data.apiRequests)} hint="All time" />
                <StatTile label="Platform admins" value={number(data.users.admins)} />
                <StatTile
                  label="Revenue (MRR)"
                  value={paying ? formatMoney(sumCents(paying)) : null}
                  hint={paying ? `${paying.length} paid subscriptions` : "Not available"}
                />
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <AdminCard title="OCR jobs · last 14 days" description="By the day each job was created (UTC).">
            {data ? <JobsByDayChart days={data.jobsByDay} /> : <div className="h-44 animate-pulse rounded-lg bg-muted" />}
          </AdminCard>

          <AdminCard
            title="Recent admin activity"
            actions={
              <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={ROUTES.adminAuditLogs} />}>
                View all
              </Button>
            }
          >
            {audit.loading && !audit.data ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="h-9 animate-pulse rounded-md bg-muted" />
                ))}
              </div>
            ) : audit.error ? (
              <p className="text-sm text-destructive">{audit.error}</p>
            ) : (audit.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y">
                {(audit.data ?? []).slice(0, 6).map((entry) => (
                  <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                    <p className="truncate text-sm" title={entry.details}>
                      {entry.details}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {entry.userName} · {formatLogTime(entry.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>
      </div>
    </AppPageLayout>
  );
}
