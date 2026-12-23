"use client"

import * as React from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  Ellipsis,
  ListFilter,
  Plus,
  Quote,
  UserRoundCheck,
  UserRoundMinus,
  UserRoundX,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import { ROUTES } from "@/lib/config/env"
import { formatRelative } from "@/lib/formatters"
import {
  CATALOG,
  DEFAULT_ENABLED,
  DEFAULT_SETTINGS,
  ENABLED_KEY,
  SETTINGS_KEY,
  type ModelSettings,
} from "@/lib/models-catalog"
import {
  WORKSPACE_ROLE_LABEL,
  canManageMembers,
  memberActionDenial,
  type MemberAction,
} from "@/lib/permissions"
import { useSession } from "@/lib/session"
import { isEmail } from "@/lib/validation"
import type { User, UserRole } from "@/lib/types"
import { cn } from "@/lib/utils"
import { LogSearch, LogTable, type LogColumn } from "@/features/logs/log-table"
import { describe, RULES_KEY, SEED_RULES, type Rule } from "@/features/rules/rules-page"

/**
 * Members: who is in this workspace, their role, and a quick way to invite
 * someone. Uses the admin service (mock): invites create the account
 * directly — no email is sent. Only owners can invite or change access.
 */

const ROLE_INFO: Record<UserRole, { label: string; description: string }> = {
  owner: { label: WORKSPACE_ROLE_LABEL.owner, description: "Full access, including members, roles and settings." },
  member: { label: WORKSPACE_ROLE_LABEL.member, description: "Upload documents, run OCR, edit and export results." },
  viewer: { label: WORKSPACE_ROLE_LABEL.viewer, description: "View documents and OCR results. Can't change anything." },
}
const ROLES = Object.keys(ROLE_INFO) as UserRole[]


function initialOf(user: User) {
  return (user.name.trim()[0] ?? user.email[0] ?? "U").toUpperCase()
}

/** "lim.ratana@x.com" → "Lim Ratana" (used when no name is given). */
function nameFromEmail(email: string) {
  return (
    email
      .split("@")[0]!
      .split(/[._-]+/)
      .filter(Boolean)
      .map((part) => part[0]!.toUpperCase() + part.slice(1))
      .join(" ") || email
  )
}

export function MembersPage() {
  const { session } = useSession()
  const me = session?.user
  const canManage = canManageMembers(me)
  const version = useDataVersion()
  const users = useMockQuery(() => getApi().admin.listUsers(), [version])

  const [search, setSearch] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState<"all" | UserRole>("all")
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "invited" | "disabled">("all")
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [inviteKey, setInviteKey] = React.useState(0)
  const [removeTarget, setRemoveTarget] = React.useState<User | null>(null)

  const all = users.data ?? []
  const needle = search.trim().toLowerCase()
  const rows = all
    .filter((u) => roleFilter === "all" || u.role === roleFilter)
    .filter((u) => {
      if (statusFilter === "disabled") return u.disabled
      if (statusFilter === "invited") return !u.disabled && !u.lastLoginAt
      if (statusFilter === "active") return !u.disabled && !!u.lastLoginAt
      return true
    })
    .filter(
      (u) =>
        !needle ||
        u.name.toLowerCase().includes(needle) ||
        u.email.toLowerCase().includes(needle)
    )
    // You first, then owners, then by name.
    .sort(
      (a, b) =>
        Number(b.id === me?.id) - Number(a.id === me?.id) ||
        ROLES.indexOf(a.role) - ROLES.indexOf(b.role) ||
        a.name.localeCompare(b.name)
    )

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action()
      toast.success(success)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.")
    }
  }

  // Same rules as the API (lib/permissions): self, the last owner and
  // platform administrator accounts are protected.
  const denial = (user: User, action: MemberAction) => memberActionDenial(me, user, action, all)
  const canChangeRole = (user: User) =>
    ROLES.some((role) => role !== user.role && !denial(user, { kind: "change_role", next: role }))
  const statusAction = (user: User): MemberAction => ({ kind: user.disabled ? "enable" : "disable" })
  const hasActions = (user: User) => !denial(user, statusAction(user)) || !denial(user, { kind: "remove" })

  const columns: LogColumn<User>[] = [
    {
      id: "name",
      header: "Name",
      required: true,
      cell: (user) => (
        <div className={cn("flex min-w-0 items-center gap-3", user.disabled && "opacity-60")}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-medium text-muted-foreground">
            {initialOf(user)}
          </span>
          <span className="min-w-0">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate font-medium" title={user.email}>
                {user.email}
              </span>
              {user.id === me?.id ? <span className="shrink-0 text-muted-foreground">(you)</span> : null}
            </span>
            <span className="block truncate text-xs text-muted-foreground" lang="und">
              {user.name}
              {user.position ? ` · ${user.position}` : ""}
            </span>
          </span>
        </div>
      ),
    },
    {
      id: "status",
      header: "Last active",
      className: "w-40",
      cell: (user) =>
        user.disabled ? (
          <span className="text-red-600 dark:text-red-400">Disabled</span>
        ) : user.lastLoginAt ? (
          <span className="text-muted-foreground">{formatRelative(user.lastLoginAt)}</span>
        ) : (
          <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">
            Invited
          </span>
        ),
    },
    {
      id: "role",
      header: "Role",
      className: "w-36",
      cell: (user) =>
        canChangeRole(user) ? (
          <Select
            value={user.role}
            onValueChange={(value) => {
              if (!value || value === user.role) return
              void run(
                () => getApi().admin.updateRole(user.id, value as UserRole),
                `${user.email} is now ${ROLE_INFO[value as UserRole].label.toLowerCase()}`
              )
            }}
          >
            <SelectTrigger
              size="sm"
              className="-ml-2.5 border-transparent bg-transparent shadow-none hover:bg-muted dark:bg-transparent"
              aria-label={`Role for ${user.email}`}
            >
              <SelectValue>{(value: UserRole) => ROLE_INFO[value]?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start" className="w-72">
              {ROLES.map((role) => (
                <SelectItem
                  key={role}
                  value={role}
                  disabled={role !== user.role && !!denial(user, { kind: "change_role", next: role })}
                >
                  <span className="flex flex-col">
                    <span>{ROLE_INFO[role].label}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_INFO[role].description}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="flex items-center gap-2">
            {ROLE_INFO[user.role].label}
            {user.platformRole ? (
              <span
                className="rounded-full bg-violet-500/10 px-2 py-0.5 text-xs text-violet-700 dark:text-violet-300"
                title="Platform administrator — managed from the admin portal"
              >
                Platform admin
              </span>
            ) : null}
          </span>
        ),
    },
    {
      id: "actions",
      header: "",
      className: "w-12",
      required: true,
      align: "right",
      cell: (user) =>
        hasActions(user) ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.email}`} />}
            >
              <Ellipsis className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                disabled={!!denial(user, statusAction(user))}
                title={denial(user, statusAction(user)) ?? undefined}
                onClick={() =>
                  void run(
                    () => getApi().admin.setDisabled(user.id, !user.disabled),
                    `${user.email} ${user.disabled ? "can sign in again" : "can no longer sign in"}`
                  )
                }
              >
                {user.disabled ? <UserRoundCheck className="size-4" /> : <UserRoundMinus className="size-4" />}
                {user.disabled ? "Enable access" : "Disable access"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={!!denial(user, { kind: "remove" })}
                title={denial(user, { kind: "remove" }) ?? undefined}
                onClick={() => setRemoveTarget(user)}
              >
                <UserRoundX className="size-4" />
                Remove from workspace
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null,
    },
  ]

  const filtered = roleFilter !== "all" || statusFilter !== "all"

  return (
    <AppPageLayout scroll="fill">
      <div className="flex w-full flex-col gap-10 overflow-y-auto xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-16 xl:overflow-hidden">
        <section className="flex min-w-0 flex-col xl:min-h-0" aria-labelledby="members-title">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-6">
            <div className="min-w-0">
              <h1 id="members-title" className="text-lg font-semibold tracking-tight">
                Members <span className="ml-1 font-normal text-muted-foreground tabular-nums">{all.length}</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">Manage roles and review access.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LogSearch value={search} onChange={setSearch} placeholder="Search people" />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" aria-label="View options" className={cn(filtered && "border-primary/50")} />}
                >
                  <ListFilter className="size-4" />
                  View
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Role</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={roleFilter}
                      onValueChange={(value) => setRoleFilter(value as "all" | UserRole)}
                    >
                      <DropdownMenuRadioItem value="all">All roles</DropdownMenuRadioItem>
                      {ROLES.map((role) => (
                        <DropdownMenuRadioItem key={role} value={role}>
                          {ROLE_INFO[role].label}s
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Status</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={statusFilter}
                      onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}
                    >
                      <DropdownMenuRadioItem value="all">Everyone</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="active">Active</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="invited">Invited</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="disabled">Disabled</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {canManage ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setInviteKey((k) => k + 1)
                    setInviteOpen(true)
                  }}
                >
                  <Plus className="size-4" />
                  Invite
                </Button>
              ) : null}
            </div>
          </div>

          <LogTable<User>
            columns={columns}
            rows={rows}
            rowKey={(user) => user.id}
            loading={users.loading && !users.data}
            error={users.error}
            variant="flat"
            emptyTitle={needle || filtered ? "No one matches" : "No members yet"}
            emptyDescription={
              needle || filtered ? "Try another name or email, or clear the View filters." : "Invite someone to get started."
            }
          />
          {!canManage ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Only owners can invite people or change roles.
            </p>
          ) : null}
        </section>

        <RulesRail />
      </div>

      <InviteDialog
        key={inviteKey}
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        existingEmails={all.map((u) => u.email.toLowerCase())}
      />

      <AlertDialog open={!!removeTarget} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              They lose access to this workspace. To keep their history attached, disable access
              instead. This is recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = removeTarget
                setRemoveTarget(null)
                if (target) {
                  void run(() => getApi().admin.removeUser(target.id), `${target.email} was removed`)
                }
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPageLayout>
  )
}

// ── Invite ─────────────────────────────────────────────────────────────────

function InviteDialog({
  open,
  onOpenChange,
  existingEmails,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  existingEmails: string[]
}) {
  const [emails, setEmails] = React.useState("")
  const [role, setRole] = React.useState<UserRole>("member")
  const [error, setError] = React.useState<string>()
  const [pending, setPending] = React.useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const list = [...new Set(emails.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))]
    if (!list.length) return setError("Enter at least one email address.")
    const invalid = list.filter((e) => !isEmail(e))
    if (invalid.length) return setError(`Not a valid email: ${invalid.join(", ")}`)
    const taken = list.filter((e) => existingEmails.includes(e))
    if (taken.length) return setError(`Already in this workspace: ${taken.join(", ")}`)
    if (list.length > 20) return setError("Invite up to 20 people at a time.")

    setPending(true)
    const failed: string[] = []
    for (const email of list) {
      try {
        await getApi().admin.inviteUser({ name: nameFromEmail(email), email, role })
      } catch {
        failed.push(email)
      }
    }
    setPending(false)
    const added = list.length - failed.length
    if (added) toast.success(`Added ${added} ${added === 1 ? "person" : "people"} as ${ROLE_INFO[role].label.toLowerCase()}`)
    if (failed.length) {
      setEmails(failed.join(", "))
      setError(`Couldn't invite: ${failed.join(", ")}`)
    } else {
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => void submit(e)} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Invite people</DialogTitle>
            <DialogDescription>
              Add people to this workspace. Demo only: no email is sent, the account is created
              right away.
            </DialogDescription>
          </DialogHeader>

          <Field>
            <FieldLabel htmlFor="invite-emails">Email addresses</FieldLabel>
            <Input
              id="invite-emails"
              value={emails}
              placeholder="name@example.com, another@example.com"
              autoFocus
              autoComplete="off"
              onChange={(e) => {
                setEmails(e.currentTarget.value)
                setError(undefined)
              }}
              aria-invalid={!!error}
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Role</legend>
            {ROLES.map((value) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                  role === value && "border-primary bg-primary/5 hover:bg-primary/5"
                )}
              >
                <input
                  type="radio"
                  name="invite-role"
                  value={value}
                  checked={role === value}
                  onChange={() => setRole(value)}
                  className="mt-0.5 accent-primary"
                />
                <span>
                  <span className="block text-sm font-medium">{ROLE_INFO[value].label}</span>
                  <span className="block text-xs text-muted-foreground">{ROLE_INFO[value].description}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Inviting…" : "Send invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── Rules rail ─────────────────────────────────────────────────────────────

function RulesRail() {
  const [rules] = useWorkspaceState<Rule[]>(RULES_KEY, SEED_RULES)
  const [settings] = useWorkspaceState<ModelSettings>(SETTINGS_KEY, DEFAULT_SETTINGS)
  const [enabled] = useWorkspaceState<Record<string, boolean>>(ENABLED_KEY, DEFAULT_ENABLED)
  const enabledCount = settings.demoModels
    ? CATALOG.filter((model) => enabled[model.id] ?? model.defaultEnabled).length
    : 0

  return (
    <aside className="min-w-0 pb-2 xl:min-h-0 xl:overflow-y-auto" aria-labelledby="members-rules">
      <div className="flex items-start justify-between gap-3 pb-6">
        <div className="min-w-0">
          <h2 id="members-rules" className="text-lg font-semibold tracking-tight">
            Rules <span className="ml-1 font-normal text-muted-foreground tabular-nums">{rules.length}</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">What everyone gets.</p>
        </div>
        <Button variant="outline" nativeButton={false} render={<Link href={ROUTES.rules} />}>
          View all
        </Button>
      </div>

      <div className="flex gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground">
          <Quote className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-medium leading-relaxed">
            Everyone can use{" "}
            <span className="underline decoration-1 underline-offset-4">
              {enabledCount === CATALOG.length
                ? "all models"
                : enabledCount === 0
                  ? "no models"
                  : `${enabledCount} ${enabledCount === 1 ? "model" : "models"}`}
            </span>{" "}
            with <span className="underline decoration-1 underline-offset-4">no daily job limit</span>.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Team default · Roles and people can differ
          </p>
        </div>
      </div>

      {rules.length ? (
        <ul className="mt-6 divide-y rounded-xl border">
          {rules.slice(0, 4).map((rule) => (
            <li key={rule.id} className="px-4 py-3">
              <p className="truncate text-sm font-medium" lang="und">{rule.target.label}</p>
              <p className="truncate text-sm text-muted-foreground">{describe(rule)}</p>
            </li>
          ))}
          {rules.length > 4 ? (
            <li className="px-4 py-2.5 text-sm">
              <Link href={ROUTES.rules} className="text-muted-foreground hover:text-foreground hover:underline">
                +{rules.length - 4} more
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}

      <p className="mt-6 text-xs text-muted-foreground">
        Demo only — rules are saved in this browser and not enforced yet.
      </p>
    </aside>
  )
}
