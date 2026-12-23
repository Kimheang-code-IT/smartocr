"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  Braces,
  Copy,
  Ellipsis,
  FileCode2,
  Image as ImageIcon,
  LayoutTemplate,
  RotateCcw,
  Scan,
  Search,
  Table2,
  Type,
  Waypoints,
} from "lucide-react"
import { AppPageLayout } from "@/components/shared/app-page-layout"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { useWorkspaceState } from "@/hooks/use-workspace-state"
import {
  CATALOG,
  DEFAULT_ENABLED,
  DEFAULT_SETTINGS,
  ENABLED_KEY,
  MODEL_TYPES,
  SETTINGS_KEY,
  type Capability,
  type ModelRow,
  type ModelSettings,
  type ModelStatus,
  type ModelType,
} from "@/lib/models-catalog"

/**
 * Models console (API › Models, approved reference design): a searchable
 * model catalog with per-model enable toggles plus a settings rail — all
 * mock behaviour persisted locally. Honesty rules: dots.mOCR is the only
 * integrated model; every other row is a real, publicly available model
 * listed as an evaluation candidate. Prices, throughput and accuracy are
 * NOT fabricated — open-weight models are "Free · self-hosted" (GPU cost
 * not included) and cloud APIs say "Provider pricing".
 */

const CAPABILITY_META: Record<Capability, { icon: typeof Scan; label: string }> = {
  ocr: { icon: Scan, label: "OCR" },
  layout: { icon: LayoutTemplate, label: "Layout / reading order" },
  tables: { icon: Table2, label: "Tables" },
  markdown: { icon: FileCode2, label: "Markdown" },
  json: { icon: Braces, label: "Structured JSON" },
  text: { icon: Type, label: "Plain text" },
  vision: { icon: ImageIcon, label: "Image understanding" },
  embedding: { icon: Waypoints, label: "Embeddings (search)" },
}

const PRICE: Record<ModelRow["hosting"], { primary: string; secondary: string }> = {
  workspace: { primary: "Not published", secondary: "Proposed" },
  "self-hosted": { primary: "Free · open weights", secondary: "GPU hosting not included" },
  cloud: { primary: "Provider pricing", secondary: "Billed by provider" },
}

const STATUS: Record<ModelStatus, { label: string; dot: string }> = {
  primary: { label: "Integrated", dot: "bg-emerald-500" },
  baseline: { label: "Baseline", dot: "bg-blue-500" },
  candidate: { label: "Candidate", dot: "bg-muted-foreground" },
  comparison: { label: "Comparison", dot: "bg-amber-500" },
}

const MOCK_BASE_URL = "https://smartocr.local/api/v1"
// ── Page ─────────────────────────────────────────────────────────────────────

export default function ModelsPage() {
  const [settings, setSettings] = useWorkspaceState<ModelSettings>(
    SETTINGS_KEY,
    DEFAULT_SETTINGS
  )
  const [enabled, setEnabled] = useWorkspaceState<Record<string, boolean>>(
    ENABLED_KEY,
    DEFAULT_ENABLED
  )
  const [query, setQuery] = React.useState("")
  const [typeFilter, setTypeFilter] = React.useState<"all" | ModelType>("all")
  const [enabledOnly, setEnabledOnly] = React.useState(false)

  const isEnabled = (model: ModelRow) =>
    settings.demoModels && (enabled[model.id] ?? model.defaultEnabled)

  const needle = query.trim().toLowerCase()
  const visibleModels = CATALOG.filter(
    (model) =>
      (typeFilter === "all" || model.type === typeFilter) &&
      (!enabledOnly || isEnabled(model)) &&
      [model.name, model.slug, model.type, model.provider].some((field) =>
        field.toLowerCase().includes(needle)
      )
  )
  const enabledCount = CATALOG.filter(isEnabled).length

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS)
    setEnabled(DEFAULT_ENABLED)
    toast.info("Model settings reset to defaults (mock).")
  }

  return (
    <AppPageLayout scroll="fill">
      {/* Desktop: the page never scrolls — only the table body and the
          settings rail do. Narrow screens stack and scroll as one page. */}
      <div className="flex w-full flex-col gap-8 overflow-y-auto xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:overflow-hidden">
        {/* ── Catalog column ─────────────────────────────────────────────── */}
        <div className="flex min-w-0 flex-col xl:min-h-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-medium tracking-tight">Models</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                OCR and document models for this workspace — {enabledCount} of{" "}
                {CATALOG.length} enabled.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  placeholder="Search models"
                  aria-label="Search models"
                  className="w-44 pl-8"
                />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" aria-label="View options" />}
                >
                  <ListGlyph />
                  View
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Type</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={typeFilter}
                      onValueChange={(value) => setTypeFilter(value as "all" | ModelType)}
                    >
                      <DropdownMenuRadioItem value="all">All types</DropdownMenuRadioItem>
                      {MODEL_TYPES.map((type) => (
                        <DropdownMenuRadioItem key={type} value={type}>
                          {type}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Show</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={enabledOnly ? "enabled" : "all"}
                      onValueChange={(value) => setEnabledOnly(value === "enabled")}
                    >
                      <DropdownMenuRadioItem value="all">All models</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="enabled">Enabled only</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="More model actions"
                    />
                  }
                >
                  <Ellipsis className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={resetSettings}>
                    <RotateCcw className="size-3.5" />
                    Reset settings
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="mt-5 flex flex-col overflow-hidden rounded-xl border bg-muted/40 xl:min-h-0 xl:flex-1">
            {/* Vertical scroll only; table-fixed + truncation keeps every
                column inside the card width (no horizontal scroll). */}
            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
            <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-muted">
                <tr className="text-left whitespace-nowrap text-muted-foreground">
                  <th className="h-11 px-4 pl-5 font-normal">Model</th>
                  <th className="h-11 w-32 px-4 font-normal">Capabilities</th>
                  <th className="h-11 w-48 px-4 font-normal 2xl:w-56">Price</th>
                  <th className="hidden h-11 w-36 px-4 font-normal sm:table-cell">
                    Type
                  </th>
                  <th className="hidden h-11 w-32 px-4 font-normal lg:table-cell">
                    Status
                  </th>
                  <th className="h-11 w-24 px-4 pr-5 text-right font-normal">Enabled</th>
                </tr>
              </thead>
              <tbody className="bg-background [&>tr>td]:border-b [&>tr:last-child>td]:border-b-0">
                {visibleModels.map((model) => {
                  const isOn = isEnabled(model)
                  const price = PRICE[model.hosting]
                  const status = STATUS[model.status]
                  const shown = model.capabilities.slice(0, 2)
                  const extra = model.capabilities.slice(2)
                  return (
                  <tr key={model.id} className="transition-colors hover:bg-muted/40">
                    <td className="h-[72px] px-4 py-3 pl-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-semibold text-white",
                            model.tile.className
                          )}
                        >
                          {model.tile.label}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate" title={`${model.name} · ${model.provider}`}>
                            {model.name}
                          </span>
                          <span className="block truncate text-muted-foreground" title={model.slug}>
                            {model.slug}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {shown.map((capability) => {
                          const meta = CAPABILITY_META[capability]
                          const Icon = meta.icon
                          return (
                            <span
                              key={capability}
                              title={meta.label}
                              aria-label={meta.label}
                              className="flex size-6 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground"
                            >
                              <Icon className="size-3.5" />
                            </span>
                          )
                        })}
                        {extra.length ? (
                          <span
                            title={extra.map((c) => CAPABILITY_META[c].label).join(", ")}
                            className="flex h-6 items-center rounded-md border bg-muted/50 px-1.5 text-xs text-muted-foreground"
                          >
                            +{extra.length}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3" title={`${price.primary} · ${price.secondary}`}>
                      <span className="block truncate">{price.primary}</span>
                      <span className="block truncate text-muted-foreground">{price.secondary}</span>
                    </td>
                    <td className="hidden truncate px-4 py-3 sm:table-cell" title={model.type}>
                      {model.type}
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground lg:table-cell">
                      <span className="inline-flex items-center gap-2">
                        <span className={cn("size-1.5 rounded-full", status.dot)} />
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 pr-5 text-right">
                      <Switch
                        checked={isOn}
                        disabled={!settings.demoModels}
                        onCheckedChange={(checked) => {
                          setEnabled({ ...enabled, [model.id]: checked })
                          toast.success(
                            `${model.name} ${checked ? "enabled" : "disabled"} for this workspace (mock).`
                          )
                        }}
                        aria-label={`Enable ${model.name} for this workspace`}
                      />
                    </td>
                  </tr>
                  )
                })}
                {visibleModels.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                      No models match “{query}”.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            </div>
          </div>
        </div>

        {/* ── Settings rail (scrolls on its own on desktop) ── */}
        <aside className="min-w-0 pb-2 xl:min-h-0 xl:overflow-y-auto">
          <h2 className="text-xl font-medium tracking-tight">Settings</h2>
          <div className="mt-5 flex flex-col gap-5 rounded-xl border bg-card p-5 [&>*+*]:border-t [&>*+*]:pt-5">
            <SettingRow
              title="Workspace models"
              description="Allow this workspace to use SmartOCR models"
            >
              <Switch
                checked={settings.demoModels}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, demoModels: checked })
                }
                aria-label="Toggle demo models"
              />
            </SettingRow>

            <SettingRow
              title="New models"
              description="Turn on new SmartOCR models automatically (mock)"
            >
              <Switch
                checked={settings.autoNew}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, autoNew: checked })
                }
                aria-label="Toggle new models automatically"
              />
            </SettingRow>

            <div>
              <p className="text-sm font-medium">
                External providers in SmartOCR
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Like your own API keys and local models
              </p>
              <Select
                value={settings.external}
                onValueChange={(value) =>
                  setSettings({
                    ...settings,
                    external: value as ModelSettings["external"],
                  })
                }
              >
                <SelectTrigger className="mt-2 w-full" aria-label="External providers">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="allowed">Allowed</SelectItem>
                  <SelectItem value="blocked">Blocked</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <p className="text-sm font-medium">Base URL</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Use this URL for API requests.{" "}
                <span className="text-foreground">Learn more</span>
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <Input
                  value={MOCK_BASE_URL}
                  readOnly
                  aria-label="Base URL"
                  className="font-mono text-xs"
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Copy base URL"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(MOCK_BASE_URL)
                      .then(() => toast.success("Base URL copied (mock)."))
                      .catch(() => toast.error("Copy is not available here."))
                  }}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Placeholder endpoint — not a reachable service.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </AppPageLayout>
  )
}

function ListGlyph() {
  return (
    <span aria-hidden="true" className="flex flex-col gap-[3px]">
      <span className="h-px w-3.5 bg-current" />
      <span className="h-px w-3.5 bg-current" />
      <span className="h-px w-3.5 bg-current" />
    </span>
  )
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className={cn("shrink-0")}>{children}</div>
    </div>
  )
}
