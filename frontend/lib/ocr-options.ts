import { workspaceKey } from "@/lib/mock/active-workspace";
import { CATALOG, DEFAULT_ENABLED, ENABLED_KEY, type ModelRow } from "@/lib/models-catalog";
import {
  OCR_LANGUAGES,
  OCR_OUTPUT_FORMATS,
  type OcrOutputFormat,
  type Preferences,
} from "@/lib/preferences-schema";
import type { OcrJobOptions } from "@/lib/types";

/**
 * Which OCR options are actually available, derived from the model catalog
 * and the workspace's enabled models (API › Models). Used by the Settings UI
 * to show only supported choices, and by the mock API to resolve the
 * options a new OCR job runs with.
 */

/**
 * The workspace's enabled models (API › Models). That page keeps them in
 * this browser until the workspace settings API exists.
 */
export function readEnabledModels(): Record<string, boolean> {
  if (typeof window === "undefined") return DEFAULT_ENABLED;
  try {
    const raw = JSON.parse(window.localStorage.getItem(workspaceKey(ENABLED_KEY)) ?? "null") as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...DEFAULT_ENABLED, ...(raw as Record<string, boolean>) }
      : DEFAULT_ENABLED;
  } catch {
    return DEFAULT_ENABLED;
  }
}

/** OCR-capable models the workspace has enabled; the primary model is always available. */
export function availableOcrModels(enabled: Record<string, boolean> = DEFAULT_ENABLED): ModelRow[] {
  return CATALOG.filter(
    (model) => model.capabilities.includes("ocr") && (model.status === "primary" || enabled[model.id]),
  );
}

export function primaryModel(): ModelRow {
  return CATALOG.find((model) => model.status === "primary") ?? CATALOG[0];
}

/** The model a job ran with, even if it has been turned off since. */
export function jobModel(job: { options?: { modelId: string } }): ModelRow {
  return CATALOG.find((model) => model.id === job.options?.modelId) ?? primaryModel();
}

/** "" or an unavailable id resolve to the primary model. */
export function resolveModel(modelId: string, enabled?: Record<string, boolean>): ModelRow {
  return availableOcrModels(enabled).find((model) => model.id === modelId) ?? primaryModel();
}

/** Plain text always; Markdown/JSON only if the model produces them. */
export function supportedOutputFormats(model: ModelRow): OcrOutputFormat[] {
  return OCR_OUTPUT_FORMATS.filter((format) => format === "text" || model.capabilities.includes(format));
}

export function supportsLayout(model: ModelRow): boolean {
  return model.capabilities.includes("layout");
}

/**
 * Options for a new OCR job: explicit overrides win, then the user's saved
 * preferences; anything the chosen model can't do is downgraded.
 */
export function resolveJobOptions(
  documents: Preferences["documents"],
  overrides: Partial<OcrJobOptions> = {},
  enabled?: Record<string, boolean>,
): OcrJobOptions {
  const model = resolveModel(overrides.modelId ?? documents.modelId, enabled);
  const formats = supportedOutputFormats(model);
  const language = OCR_LANGUAGES.includes(overrides.language as never)
    ? (overrides.language as OcrJobOptions["language"])
    : documents.ocrLanguage;
  const format = overrides.outputFormat ?? documents.outputFormat;
  const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
  return {
    language,
    // "Auto" language always detects; otherwise the user's choice.
    autoDetectLanguage: language === "auto" ? true : bool(overrides.autoDetectLanguage, documents.autoDetectLanguage),
    modelId: model.status === "primary" ? "" : model.id,
    outputFormat: formats.includes(format) ? format : "text",
    preprocess: bool(overrides.preprocess, documents.preprocess),
    autoRotate: bool(overrides.autoRotate, documents.autoRotate),
    preserveLayout: supportsLayout(model) && bool(overrides.preserveLayout, documents.preserveLayout),
  };
}
