"use client"

import { ModelLogo } from "@/components/shared/model-logo"
import * as React from "react"
import {
  ArrowDownWideNarrow,
  Download,
  Ellipsis,
  FileStack,
  Gauge,
  Gem,
  Pencil,
  Plus,
  Quote,
  Trash2,
  type LucideIcon,
} from "lucide-react"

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
import { Button } from "@/components/ui/button"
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { useRules } from "@/hooks/use-rules"
import { type Rule, type RuleKind, type RuleTarget, type TargetKind } from "@/lib/rules"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import { getApi, useDataVersion, useMockQuery } from "@/lib/api/api-client"
import { UPLOAD_LIMITS } from "@/lib/config/env"
import { downloadTextFile, toCsv } from "@/lib/formatters"
import {
  CATALOG,
  DEFAULT_ENABLED,
  DEFAULT_SETTINGS,
  ENABLED_KEY,
  SETTINGS_KEY,
  type ModelSettings,
} from "@/lib/models-catalog"
import type { UserRole } from "@/lib/types"
import { cn } from "@/lib/utils"
import { LogSearch, LogTable, type LogColumn } from "@/features/logs/log-table"

/**
 * Rules: per-person / per-role / per-API-key exceptions to the team default
 * (which models they may use, page and job limits, exporting). Demo only —
 * rules are stored in this browser and NOT enforced until the backend's
 * RBAC/policy layer exists.
 */

// ── Rule model ─────────────────────────────────────────────────────────────

const ROLES: { id: UserRole; label: string }[] = [
  { id: "owner", label: "Owners" },
  { id: "member", label: "Members" },
  { id: "viewer", label: "Viewers" },
]

const KIND_META: Record<RuleKind, { label: string; icon: LucideIcon }> = {
  models: { label: "Models", icon: Gem },
  pages: { label: "Page limit", icon: FileStack },
  jobs: { label: "Daily jobs", icon: Gauge },
  export: { label: "Export", icon: Download },
}

const modelName = (id?: string) => CATALOG.find((model) => model.id === id)?.name ?? "Unknown model"

export function describe(rule: Rule): string {
  switch (rule.kind) {
    case "models":
      return rule.mode === "only"
        ? `Can only use ${modelName(rule.modelId)}`
        : `Can't use ${modelName(rule.modelId)}`
    case "pages":
      return `Up to ${rule.limit} pages per document`
    case "jobs":
      return `Up to ${rule.limit} OCR jobs per day`
    case "export":
      return "Can't export OCR results"
  }
}

// ── Page ───────────────────────────────────────────────────────────────────

export function RulesPage() {
  const [rules, setRules] = useRules()
  const [settings] = useWorkspaceState<ModelSettings>(SETTINGS_KEY, DEFAULT_SETTINGS)
  const [enabled] = useWorkspaceState<Record<string, boolean>>(ENABLED_KEY, DEFAULT_ENABLED)

  const version = useDataVersion()
  const targetsQuery = useMockQuery(async () => {
    const api = getApi()
    const [users, keys] = await Promise.all([
      api.admin.listUsers().catch(() => []),
      api.keys.list().catch(() => []),
    ])
    return {
      users: users.filter((user) => !user.disabled),
      keys: keys.filter((key) => key.status === "active"),
    }
  }, [version])

  const [search, setSearch] = React.useState("")
  const [kindFilter, setKindFilter] = React.useState<"all" | RuleKind>("all")
  const [editing, setEditing] = React.useState<Rule | null>(null)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  // New key per open so the form always starts from the chosen rule.
  const [dialogKey, setDialogKey] = React.useState(0)

  const enabledModels = settings.demoModels
    ? CATALOG.filter((model) => enabled[model.id] ?? model.defaultEnabled)
    : []

  const needle = search.trim().toLowerCase()
  const rows = rules
    .filter((rule) => kindFilter === "all" || rule.kind === kindFilter)
    .filter(
      (rule) =>
        !needle ||
        [KIND_META[rule.kind].label, describe(rule), rule.target.label].some((field) =>
          field.toLowerCase().includes(needle)
        )
    )

  const countTargets = (kind: TargetKind) =>
    new Set(rules.filter((rule) => rule.target.kind === kind).map((rule) => rule.target.id)).size

  const [deleting, setDeleting] = React.useState<Rule | null>(null)
  const saveRule = (rule: Rule) => {
    const exists = rules.some((item) => item.id === rule.id)
    setRules(exists ? rules.map((item) => (item.id === rule.id ? rule : item)) : [rule, ...rules])
    setDialogOpen(false)
  }

  const deleteRule = (rule: Rule) => {
    setRules(rules.filter((item) => item.id !== rule.id))
    setDeleting(null)
  }

  const exportCsv = () => {
    const csv = toCsv([
      ["type", "description", "applies_to", "target_kind", "created_at"],
      ...rows.map((rule) => [
        KIND_META[rule.kind].label,
        describe(rule),
        rule.target.label,
        rule.target.kind,
        rule.createdAt,
      ]),
    ])
    downloadTextFile("rules.csv", csv, "text/csv")
  }

  const openDialog = (rule: Rule | null) => {
    setEditing(rule)
    setDialogKey((key) => key + 1)
    setDialogOpen(true)
  }

  const columns: LogColumn<Rule>[] = [
    {
      id: "type",
      header: "Type",
      required: true,
      className: "hidden w-44 md:table-cell",
      cell: (rule) => {
        const meta = KIND_META[rule.kind]
        const Icon = meta.icon
        return (
          <span className="flex items-center gap-3 whitespace-nowrap">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
              <Icon className="size-3.5" />
            </span>
            {meta.label}
          </span>
        )
      },
    },
    {
      id: "description",
      header: "Description",
      cell: (rule) => <span className="line-clamp-2 text-muted-foreground">{describe(rule)}</span>,
    },
    {
      id: "appliesTo",
      header: "Applies to",
      className: "w-28 sm:w-56",
      cell: (rule) => (
        <span className="block truncate text-muted-foreground" title={rule.target.label}>
          {rule.target.label}
        </span>
      ),
    },
    {
      id: "actions",
      header: "",
      required: true,
      align: "right",
      className: "w-16",
      cell: (rule) => (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for rule: ${describe(rule)}`}
              />
            }
          >
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => openDialog(rule)}>
              <Pencil className="size-3.5" />
              Edit rule
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(rule)}>
              <Trash2 className="size-3.5" />
              Delete rule
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  return (
    <AppPageLayout scroll="fill">
      <div className="flex w-full flex-col overflow-y-auto xl:overflow-hidden">
        {/* Subgrid keeps the two headers the same height, so their divider lines match. */}
        <div className="flex flex-col gap-10 xl:grid xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_300px] xl:grid-rows-[auto_minmax(0,1fr)] xl:gap-x-12 xl:gap-y-8 2xl:grid-cols-[minmax(0,1fr)_380px] 2xl:gap-x-16">
        {/* ── Rules list ─────────────────────────────────────────────── */}
        <section className="flex min-w-0 flex-col gap-6 xl:row-span-2 xl:grid xl:min-h-0 xl:grid-rows-subgrid xl:gap-y-8" aria-label="Rules list">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b pb-8">
            <div className="min-w-0 flex-1 basis-36">
              <h1 className="text-lg font-semibold tracking-tight">Rules</h1>
              <p className="mt-1 text-sm text-muted-foreground">Who each rule applies to, and what it does.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <LogSearch value={search} onChange={setSearch} placeholder="Search rules" className="sm:w-48" />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" aria-label="View options" />}>
                <ArrowDownWideNarrow className="size-4" />
                View
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Type</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={kindFilter}
                    onValueChange={(value) => setKindFilter(value as "all" | RuleKind)}
                  >
                    <DropdownMenuRadioItem value="all">All types</DropdownMenuRadioItem>
                    {(Object.keys(KIND_META) as RuleKind[]).map((kind) => (
                      <DropdownMenuRadioItem key={kind} value={kind}>
                        {KIND_META[kind].label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={() => openDialog(null)}>
              <Plus className="size-4" />
              Add rule
            </Button>
            <Button variant="outline" onClick={exportCsv}>
              <Download className="size-4" />
              Export CSV
            </Button>
            </div>
          </div>
          {/* As tall as its rows; scrolls when there are more than fit. */}
          <div className="flex min-h-0 flex-col self-start max-xl:w-full xl:max-h-full xl:w-full">
          <LogTable
            columns={columns}
            rows={rows}
            rowKey={(rule) => rule.id}
            emptyTitle={rules.length ? "No matching rules" : "No rules yet"}
            emptyDescription={
              rules.length
                ? "Try a different search or type."
                : "Everyone gets the team default. Add a rule to make an exception."
            }
          />
          </div>
        </section>

        {/* ── Team default ───────────────────────────────────────────── */}
        <aside className="min-w-0 pb-2 xl:row-span-2 xl:grid xl:min-h-0 xl:grid-rows-subgrid" aria-labelledby="team-default">
          <div className="border-b pb-8">
            <h2 id="team-default" className="text-lg font-semibold tracking-tight">
              Team default
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              What everyone gets, unless a rule here says otherwise.
            </p>
          </div>

          <div className="min-h-0 max-xl:pt-8 xl:overflow-y-auto">
          <div className="border-b pb-8">
            <span className="flex size-9 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground">
              <Quote className="size-4 rotate-180" />
            </span>
            <p className="mt-5 text-lg leading-relaxed font-medium">
              Everyone can use{" "}
              <Underlined>
                {enabledModels.length === CATALOG.length
                  ? "all models"
                  : enabledModels.length === 0
                    ? "no models"
                    : `${enabledModels.length} enabled ${enabledModels.length === 1 ? "model" : "models"}`}
              </Underlined>
              , up to{" "}
              <Underlined>
                {UPLOAD_LIMITS.maxPdfPages} pages per PDF
              </Underlined>
              , with <Underlined>no daily job limit</Underlined>.
            </p>
          </div>

          <div className="pt-8">
            <h3 className="text-sm font-medium">Who differs</h3>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-6">
              <Stat label="People" value={countTargets("user")} />
              <Stat label="Roles" value={countTargets("role")} />
              <Stat label="API keys" value={countTargets("apiKey")} />
              <Stat label="Rules" value={rules.length} />
            </dl>
          </div>
          </div>
        </aside>
        </div>
      </div>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this rule?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${deleting.target.label}: ${describe(deleting)}. ` : ""}This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => deleting && deleteRule(deleting)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RuleDialog
        key={dialogKey}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        rule={editing}
        users={targetsQuery.data?.users ?? []}
        apiKeys={targetsQuery.data?.keys ?? []}
        onSave={saveRule}
      />
    </AppPageLayout>
  )
}

function Underlined({ children }: { children: React.ReactNode }) {
  return <span className="underline decoration-muted-foreground/60 decoration-1 underline-offset-4">{children}</span>
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "mt-1 text-2xl font-medium tabular-nums",
          value === 0 && "text-muted-foreground"
        )}
      >
        {value}
      </dd>
    </div>
  )
}

// ── Add / edit dialog ──────────────────────────────────────────────────────

function RuleDialog({
  open,
  onOpenChange,
  rule,
  users,
  apiKeys,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  rule: Rule | null
  users: { id: string; name: string; email: string }[]
  apiKeys: { id: string; label: string }[]
  onSave: (rule: Rule) => void
}) {
  const [kind, setKind] = React.useState<RuleKind>(rule?.kind ?? "models")
  const [mode, setMode] = React.useState<"block" | "only">(rule?.mode ?? "block")
  const [modelId, setModelId] = React.useState(rule?.modelId ?? CATALOG[0].id)
  const [limit, setLimit] = React.useState(String(rule?.limit ?? ""))
  const [target, setTarget] = React.useState(
    rule ? `${rule.target.kind}:${rule.target.id}` : ""
  )
  const [error, setError] = React.useState<string>()

  const targetOptions: (RuleTarget & { value: string })[] = [
    ...users.map((user) => ({
      kind: "user" as const,
      id: user.id,
      label: user.email,
      value: `user:${user.id}`,
    })),
    ...ROLES.map((role) => ({
      kind: "role" as const,
      id: role.id,
      label: role.label,
      value: `role:${role.id}`,
    })),
    ...apiKeys.map((key) => ({
      kind: "apiKey" as const,
      id: key.id,
      label: key.label,
      value: `apiKey:${key.id}`,
    })),
  ]
  // Keep the current target selectable even if it is no longer listed.
  if (rule && !targetOptions.some((option) => option.value === target)) {
    targetOptions.push({ ...rule.target, value: `${rule.target.kind}:${rule.target.id}` })
  }
  const targetLabel = (value: string) =>
    targetOptions.find((option) => option.value === value)?.label

  const submit = () => {
    const chosen = targetOptions.find((option) => option.value === target)
    if (!chosen) return setError("Choose who this rule applies to.")
    const needsLimit = kind === "pages" || kind === "jobs"
    const parsed = Number(limit)
    if (needsLimit && (!Number.isInteger(parsed) || parsed < 1 || parsed > 10_000)) {
      return setError("Enter a whole number between 1 and 10,000.")
    }
    onSave({
      id: rule?.id ?? `rule-${Date.now()}`,
      kind,
      target: { kind: chosen.kind, id: chosen.id, label: chosen.label },
      mode: kind === "models" ? mode : undefined,
      modelId: kind === "models" ? modelId : undefined,
      limit: needsLimit ? parsed : undefined,
      createdAt: rule?.createdAt ?? new Date().toISOString(),
    })
  }

  const groups: { label: string; kind: TargetKind }[] = [
    { label: "People", kind: "user" },
    { label: "Roles", kind: "role" },
    { label: "API keys", kind: "apiKey" },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{rule ? "Edit rule" : "Add rule"}</DialogTitle>
          <DialogDescription>
            Make an exception to the team default for a person, role or API key.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="rule-target">Applies to</FieldLabel>
            <Select
              value={target}
              onValueChange={(value) => {
                setTarget(value ?? "")
                setError(undefined)
              }}
            >
              <SelectTrigger id="rule-target" className="w-full">
                <SelectValue placeholder="Choose a person, role or API key">
                  {(value: string) => targetLabel(value) ?? "Choose a person, role or API key"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {groups.map((group) => {
                  const options = targetOptions.filter((option) => option.kind === group.kind)
                  if (!options.length) return null
                  return (
                    <SelectGroup key={group.kind}>
                      <SelectLabel>{group.label}</SelectLabel>
                      {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )
                })}
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="rule-kind">Type</FieldLabel>
            <Select
              value={kind}
              onValueChange={(value) => {
                if (value) setKind(value as RuleKind)
                setError(undefined)
              }}
            >
              <SelectTrigger id="rule-kind" className="w-full">
                <SelectValue>{(value: RuleKind) => KIND_META[value]?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_META) as RuleKind[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {KIND_META[value].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {kind === "models" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
              <Field>
                <FieldLabel htmlFor="rule-mode">Access</FieldLabel>
                <Select value={mode} onValueChange={(value) => value && setMode(value as "block" | "only")}>
                  <SelectTrigger id="rule-mode" className="w-full">
                    <SelectValue>
                      {(value: string) => (value === "only" ? "Only allow" : "Block")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="block">Block</SelectItem>
                    <SelectItem value="only">Only allow</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="rule-model">Model</FieldLabel>
                <Select value={modelId} onValueChange={(value) => value && setModelId(value)}>
                  <SelectTrigger id="rule-model" className="w-full">
                    <SelectValue>{(value: string) => modelName(value)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CATALOG.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        <ModelLogo model={model} className="size-5 rounded-sm p-0.5" />
                        {model.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          ) : null}

          {kind === "pages" || kind === "jobs" ? (
            <Field>
              <FieldLabel htmlFor="rule-limit">
                {kind === "pages" ? "Max pages per document" : "Max OCR jobs per day"}
              </FieldLabel>
              <Input
                id="rule-limit"
                type="number"
                inputMode="numeric"
                min={1}
                max={10_000}
                value={limit}
                placeholder={kind === "pages" ? String(UPLOAD_LIMITS.maxPdfPages) : "100"}
                onChange={(event) => {
                  setLimit(event.currentTarget.value)
                  setError(undefined)
                }}
              />
            </Field>
          ) : null}

          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>{rule ? "Save rule" : "Add rule"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
