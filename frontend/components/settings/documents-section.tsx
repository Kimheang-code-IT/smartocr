"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";

import { ModelLogo } from "@/components/shared/model-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  PrefsGate,
  SectionHeader,
  SettingGroup,
  SettingRow,
  UnsupportedNote,
  useSavePreference,
} from "@/components/settings/shared";
import { getApi, useMockQuery } from "@/lib/api/api-client";
import { useWorkspaceState } from "@/hooks/use-workspace-state";
import { DEFAULT_ENABLED, ENABLED_KEY } from "@/lib/models-catalog";
import { availableOcrModels, resolveModel, supportedOutputFormats, supportsLayout } from "@/lib/ocr-options";
import { usePreferences, useT } from "@/lib/preferences";
import {
  applyNamingTemplate,
  DEFAULT_PREFERENCES,
  DOCUMENT_VIEWS,
  EXPORT_FORMATS,
  NAMING_TOKENS,
  namingTemplateError,
  OCR_LANGUAGES,
  type ExportFormat,
  type OcrLanguage,
  type OcrOutputFormat,
  type Preferences,
} from "@/lib/preferences-schema";

const OUTPUT_LABEL: Record<OcrOutputFormat, string> = { text: "Plain text", markdown: "Markdown", json: "Structured JSON" };
const EXPORT_LABEL: Record<ExportFormat, string> = { json: "JSON (.json)", txt: "Text (.txt)", csv: "Fields as CSV (.csv)" };
const ROOT = "__root__";

export function DocumentsSection() {
  return (
    <PrefsGate>
      <DocumentsForm />
    </PrefsGate>
  );
}

function DocumentsForm() {
  const t = useT();
  const { prefs } = usePreferences();
  const save = useSavePreference();
  const d = prefs.documents;
  const set = (patch: Partial<Preferences["documents"]>) => void save({ documents: patch });

  // Only the models this workspace enabled (API › Models), and only the
  // outputs/layout options that model supports.
  const [storedModels] = useWorkspaceState<Record<string, boolean>>(ENABLED_KEY, DEFAULT_ENABLED);
  const enabled = { ...DEFAULT_ENABLED, ...storedModels };
  const models = availableOcrModels(enabled);
  const model = resolveModel(d.modelId, enabled);
  const outputs = supportedOutputFormats(model);
  const layout = supportsLayout(model);
  const folders = useMockQuery(() => getApi().documents.listAllFolders(), []);

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader
        title={t("settings.documents")}
        description={`${t("settings.autosave")} New OCR jobs you start use these options; jobs already queued keep theirs.`}
        action={
          <Button size="sm" variant="ghost" onClick={() => void save({ documents: DEFAULT_PREFERENCES.documents })}>
            <RotateCcw className="size-4" aria-hidden />
            {t("common.reset")}
          </Button>
        }
      />

      <SettingGroup title="OCR">
        <SettingRow label={t("region.ocrLanguage")} htmlFor="pref-ocr-language" description={t("region.ocrLanguageHint")}>
          <Select value={d.ocrLanguage} onValueChange={(v) => v && set({ ocrLanguage: v as OcrLanguage })}>
            <SelectTrigger id="pref-ocr-language" className="w-52">
              <SelectValue>{(v: OcrLanguage) => t(`ocr.${v}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {OCR_LANGUAGES.map((language) => (
                <SelectItem key={language} value={language}>
                  {t(`ocr.${language}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          label="Detect language per page"
          htmlFor="pref-auto-detect"
          description={
            d.ocrLanguage === "auto"
              ? "Always on while the default language is Auto-detect."
              : "Check each page and switch language when it differs from the default (mixed Khmer/English files)."
          }
        >
          <Switch
            id="pref-auto-detect"
            checked={d.ocrLanguage === "auto" || d.autoDetectLanguage}
            disabled={d.ocrLanguage === "auto"}
            onCheckedChange={(checked) => set({ autoDetectLanguage: checked })}
          />
        </SettingRow>
        <SettingRow
          label="Processing model"
          htmlFor="pref-model"
          description="Models your workspace enabled under API › Models."
        >
          <Select value={model.id} onValueChange={(v) => v && set({ modelId: models.find((m) => m.id === v)?.status === "primary" ? "" : v })}>
            <SelectTrigger id="pref-model" className="w-52">
              <SelectValue>{(v: string) => models.find((m) => m.id === v)?.name ?? v}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {models.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <ModelLogo model={m} className="size-5 rounded-sm p-0.5" />
                  {m.name}
                  {m.status === "primary" ? " (workspace default)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="Output format" htmlFor="pref-output" description="The result view the OCR screen opens on.">
          <Select
            value={outputs.includes(d.outputFormat) ? d.outputFormat : "text"}
            onValueChange={(v) => v && set({ outputFormat: v as OcrOutputFormat })}
          >
            <SelectTrigger id="pref-output" className="w-52">
              <SelectValue>{(v: OcrOutputFormat) => OUTPUT_LABEL[v]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {outputs.map((format) => (
                <SelectItem key={format} value={format}>
                  {OUTPUT_LABEL[format]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="Image preprocessing" htmlFor="pref-preprocess" description="Deskew, denoise and boost contrast before recognition.">
          <Switch id="pref-preprocess" checked={d.preprocess} onCheckedChange={(checked) => set({ preprocess: checked })} />
        </SettingRow>
        <SettingRow label="Auto-rotate pages" htmlFor="pref-rotate" description="Fix sideways or upside-down scans.">
          <Switch id="pref-rotate" checked={d.autoRotate} onCheckedChange={(checked) => set({ autoRotate: checked })} />
        </SettingRow>
        <SettingRow
          label="Preserve layout"
          htmlFor="pref-layout"
          description={layout ? "Keep columns, tables and reading order." : `${model.name} doesn't detect layout.`}
        >
          <Switch
            id="pref-layout"
            checked={layout && d.preserveLayout}
            disabled={!layout}
            onCheckedChange={(checked) => set({ preserveLayout: checked })}
          />
        </SettingRow>
        <SettingRow label="Run OCR on upload" htmlFor="pref-autorun" description="Queue OCR automatically for files you upload in Documents.">
          <Switch id="pref-autorun" checked={d.ocrAutoRunOnUpload} onCheckedChange={(checked) => set({ ocrAutoRunOnUpload: checked })} />
        </SettingRow>
        <SettingRow
          label="Save OCR history"
          htmlFor="pref-history"
          description="Off: a new run replaces the previous results of that document instead of adding to its history."
        >
          <Switch id="pref-history" checked={d.saveHistory} onCheckedChange={(checked) => set({ saveHistory: checked })} />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Files">
        <SettingRow label="Default upload folder" htmlFor="pref-folder" description="Where files uploaded from the OCR screen are saved.">
          <Select
            value={d.defaultFolderId ?? ROOT}
            onValueChange={(v) => v && set({ defaultFolderId: v === ROOT ? null : v })}
            disabled={!folders.data}
          >
            <SelectTrigger id="pref-folder" className="w-52">
              <SelectValue>
                {(v: string) => (v === ROOT ? "My Drive" : (folders.data?.find((f) => f.id === v)?.name ?? "Folder unavailable"))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ROOT}>My Drive</SelectItem>
              {(folders.data ?? [])
                .filter((f) => !f.trashedAt)
                .map((folder) => (
                  <SelectItem key={folder.id} value={folder.id}>
                    {folder.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <NamingTemplateRow value={d.namingTemplate} onSave={(namingTemplate) => set({ namingTemplate })} />
        <SettingRow label="Default export format" htmlFor="pref-export">
          <Select value={d.exportFormat} onValueChange={(v) => v && set({ exportFormat: v as ExportFormat })}>
            <SelectTrigger id="pref-export" className="w-52">
              <SelectValue>{(v: ExportFormat) => EXPORT_LABEL[v]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EXPORT_FORMATS.map((format) => (
                <SelectItem key={format} value={format}>
                  {EXPORT_LABEL[format]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="Default Documents view" htmlFor="pref-view">
          <Select value={d.defaultView} onValueChange={(v) => v && set({ defaultView: v as (typeof DOCUMENT_VIEWS)[number] })}>
            <SelectTrigger id="pref-view" className="w-52">
              <SelectValue>{(v: string) => (v === "grid" ? "Grid" : "List")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_VIEWS.map((view) => (
                <SelectItem key={view} value={view}>
                  {view === "grid" ? "Grid" : "List"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>

      <UnsupportedNote>
        These choices apply to new OCR jobs.
      </UnsupportedNote>
    </div>
  );
}

function NamingTemplateRow({ value, onSave }: { value: string; onSave: (template: string) => void }) {
  const [draft, setDraft] = React.useState(value);
  const [lastSaved, setLastSaved] = React.useState(value);
  // Follow outside changes (reset to defaults) while not editing.
  if (value !== lastSaved) {
    setLastSaved(value);
    setDraft(value);
  }
  const error = namingTemplateError(draft);
  const example = applyNamingTemplate(error ? value : draft, { name: "invoice-0042.pdf", date: new Date(), language: "km" });

  const commit = () => {
    if (!error && draft.trim() !== value) onSave(draft.trim());
  };

  return (
    <SettingRow
      label="File naming template"
      htmlFor="pref-naming"
      stack
      description={
        <>
          Used for exported files. Tokens: {NAMING_TOKENS.join(", ")}. Example: <span className="font-mono">{example}.json</span>
        </>
      }
    >
      <div className="flex w-full flex-col gap-1">
        <div className="flex gap-2">
          <Input
            id="pref-naming"
            value={draft}
            maxLength={80}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit();
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "pref-naming-error" : undefined}
            className="font-mono"
          />
          <Button size="sm" variant="outline" disabled={!!error || draft.trim() === value} onClick={commit}>
            Save
          </Button>
        </div>
        {error ? (
          <p id="pref-naming-error" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SettingRow>
  );
}
