"use client"

import { CircleAlert, KeyRound, ShieldCheck, UserRound, type LucideIcon } from "lucide-react"

import { NotificationsPanel, type NotificationItem } from "@/components/layout/notifications-drawer"
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import { ROUTES } from "@/lib/config/env"
import type { AuditLogEntry, PlatformSystemStatus } from "@/lib/types"

const READ_AT_KEY = "smartocr.admin.notifications.readAt.v1"
const LIMIT = 50

/** Record types administrators are notified about; client document activity is left out. */
const ADMIN_TOPICS: Record<string, { label: string; icon: LucideIcon; href: string }> = {
  User: { label: "User", icon: UserRound, href: ROUTES.adminUsers },
  Role: { label: "Role", icon: ShieldCheck, href: ROUTES.adminRoles },
  "Platform role": { label: "Platform role", icon: ShieldCheck, href: ROUTES.adminUsers },
  "API Key": { label: "API key", icon: KeyRound, href: ROUTES.adminAuditLogs },
}

const ACTION_LABEL: Record<string, string> = {
  Create: "added",
  Update: "updated",
  Delete: "removed",
  Disable: "suspended",
  Enable: "reactivated",
  Revoke: "revoked",
}

const TONE: Record<AuditLogEntry["severity"], string> = {
  info: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  warning: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  critical: "bg-red-500/10 text-red-600 dark:text-red-400",
}

export function adminNotifications(
  audit: AuditLogEntry[],
  failures: PlatformSystemStatus["recentFailures"]
): NotificationItem[] {
  const changes = audit.flatMap((entry) => {
    const topic = ADMIN_TOPICS[entry.doctype]
    if (!topic) return []
    return {
      id: entry.id,
      at: entry.at,
      title: `${topic.label} ${ACTION_LABEL[entry.action] ?? "changed"}`,
      message: `${entry.details} · by ${entry.userName}`,
      icon: topic.icon,
      tone: TONE[entry.severity],
      href: topic.href,
    }
  })
  const failed = failures.map((failure) => ({
    id: `ocr-${failure.jobId}`,
    at: failure.at,
    title: "OCR job failed",
    message: `${failure.documentName}: ${failure.error}`,
    icon: CircleAlert,
    tone: TONE.critical,
    href: ROUTES.adminSystem,
  }))
  return [...changes, ...failed].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIMIT)
}

/** Admin portal bell: account, role and API-key changes plus failed OCR jobs. */
export function AdminNotificationsDrawer() {
  const version = useDataVersion()
  const audit = useMockQuery(() => getApi().platform.listAuditLogs(), [version])
  const system = useMockQuery(() => getApi().platform.getSystemStatus(), [version])

  return (
    <NotificationsPanel
      items={adminNotifications(audit.data ?? [], system.data?.recentFailures ?? [])}
      loading={audit.loading || system.loading}
      // One feed failing still shows the other; only a total failure is an error.
      error={audit.error && system.error ? audit.error : undefined}
      readAtKey={READ_AT_KEY}
      description="Recent platform activity for administrators"
      emptyText="User, role and API key changes and failed OCR jobs appear here."
    />
  )
}
