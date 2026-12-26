/**
 * Personal (per-user) preferences: types, allowed values, defaults,
 * validation, migration and partial merge.
 *
 * One module is used by the mock API (acting as the server), the HTTP
 * adapter and the Settings UI, so the options a user can pick are exactly
 * the values the API accepts. Workspace and platform settings are NOT here:
 * they live under /admin/settings and the workspace pages.
 *
 * `normalizePreferences` is the validation step: anything unknown, missing
 * or out of range falls back to the default for that field only, so a bad
 * value never wipes the rest of a user's preferences.
 */

// ── Allowed values (single source for UI options and validation) ──────────

export const THEMES = ["light", "dark", "system"] as const;
export const ACCENTS = ["neutral", "blue", "violet", "green", "orange", "rose"] as const;
export const DENSITIES = ["comfortable", "compact"] as const;
export const FONT_SIZES = ["small", "default", "large"] as const;
export const SIDEBAR_STATES = ["expanded", "collapsed"] as const;

export const LOCALES = ["en", "km"] as const;
export const TIME_ZONES = [
  "Asia/Phnom_Penh",
  "UTC",
  "Asia/Bangkok",
  "Asia/Ho_Chi_Minh",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
] as const;
export const DATE_FORMATS = ["dd MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"] as const;
export const TIME_FORMATS = ["24h", "12h"] as const;
/** BCP-47 locales offered for number formatting (grouping/decimal marks). */
export const NUMBER_FORMATS = ["en-US", "en-GB", "km-KH", "de-DE", "fr-FR"] as const;
export const WEEK_STARTS = ["monday", "sunday"] as const;

export const OCR_LANGUAGES = ["auto", "km", "en"] as const;
/** Result views the OCR screen supports today (features/ocr/ocr-page.tsx). */
export const OCR_OUTPUT_FORMATS = ["text", "markdown", "json"] as const;
/** Export formats the OCR screen can produce today. */
export const EXPORT_FORMATS = ["json", "txt", "csv"] as const;
export const DOCUMENT_VIEWS = ["list", "grid"] as const;
/** 0 = keep until deleted. Billing, audit and security records are never purged by these. */
export const RETENTION_DAYS = [0, 30, 90, 365] as const;
export const TRASH_RETENTION_DAYS = [7, 30, 90] as const;

/** Tokens allowed in the document naming template. */
export const NAMING_TOKENS = ["{name}", "{date}", "{language}"] as const;

export type Theme = (typeof THEMES)[number];
export type Accent = (typeof ACCENTS)[number];
export type Density = (typeof DENSITIES)[number];
export type FontSize = (typeof FONT_SIZES)[number];
export type SidebarState = (typeof SIDEBAR_STATES)[number];
export type Locale = (typeof LOCALES)[number];
export type DateFormat = (typeof DATE_FORMATS)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];
export type NumberFormat = (typeof NUMBER_FORMATS)[number];
export type WeekStart = (typeof WEEK_STARTS)[number];
export type OcrLanguage = (typeof OCR_LANGUAGES)[number];
export type OcrOutputFormat = (typeof OCR_OUTPUT_FORMATS)[number];
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type RetentionDays = (typeof RETENTION_DAYS)[number];
export type TrashRetentionDays = (typeof TRASH_RETENTION_DAYS)[number];

// ── Notifications ──────────────────────────────────────────────────────────

export const NOTIFICATION_TOPICS = [
  "ocr_completed",
  "ocr_failed",
  "document_shared",
  "usage_limit",
  "subscription_renewal",
  "payment",
  "api_usage",
  "security",
  "product",
] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPICS)[number];
export type NotificationChannel = "inApp" | "email";
export type ChannelPrefs = Record<NotificationChannel, boolean>;

/**
 * `locked` channels are mandatory (security and transactional messages)
 * and always stay on, whatever the stored value says.
 */
export const NOTIFICATION_RULES: Record<NotificationTopic, { locked: NotificationChannel[]; defaults: ChannelPrefs }> = {
  ocr_completed: { locked: [], defaults: { inApp: true, email: false } },
  ocr_failed: { locked: [], defaults: { inApp: true, email: true } },
  document_shared: { locked: [], defaults: { inApp: true, email: true } },
  usage_limit: { locked: [], defaults: { inApp: true, email: true } },
  subscription_renewal: { locked: ["email"], defaults: { inApp: true, email: true } },
  payment: { locked: ["email"], defaults: { inApp: true, email: true } },
  api_usage: { locked: [], defaults: { inApp: true, email: false } },
  security: { locked: ["inApp", "email"], defaults: { inApp: true, email: true } },
  product: { locked: [], defaults: { inApp: false, email: false } },
};

// ── Shape ──────────────────────────────────────────────────────────────────

export type Preferences = {
  version: 2;
  appearance: {
    theme: Theme;
    accent: Accent;
    density: Density;
    fontSize: FontSize;
    sidebar: SidebarState;
    reduceMotion: boolean;
  };
  region: {
    /** Interface language. */
    locale: Locale;
    timezone: string;
    dateFormat: DateFormat;
    timeFormat: TimeFormat;
    numberFormat: NumberFormat;
    weekStart: WeekStart;
  };
  notifications: Record<NotificationTopic, ChannelPrefs>;
  documents: {
    /** The ONE default OCR language (also shown under Language & Region). */
    ocrLanguage: OcrLanguage;
    autoDetectLanguage: boolean;
    /** OCR model id from the workspace's enabled models; "" = workspace primary. */
    modelId: string;
    outputFormat: OcrOutputFormat;
    preprocess: boolean;
    autoRotate: boolean;
    preserveLayout: boolean;
    saveHistory: boolean;
    /** Folder for uploads from the OCR screen; null = My Drive root. */
    defaultFolderId: string | null;
    namingTemplate: string;
    exportFormat: ExportFormat;
    defaultView: (typeof DOCUMENT_VIEWS)[number];
    ocrAutoRunOnUpload: boolean;
  };
  privacy: {
    analytics: boolean;
    /** Days to keep finished OCR jobs; 0 = until deleted. */
    ocrHistoryDays: RetentionDays;
    /** Not used: only people delete items from the trash. Kept because the API still sends it. */
    trashDays: TrashRetentionDays;
  };
};

type Section = Exclude<keyof Preferences, "version">;

/** Partial update: any subset of fields of any section. */
export type PreferencesPatch = {
  [K in Section]?: K extends "notifications"
    ? Partial<Record<NotificationTopic, Partial<ChannelPrefs>>>
    : Partial<Preferences[K]>;
};

export const DEFAULT_NAMING_TEMPLATE = "{name}-{date}";

export const DEFAULT_PREFERENCES: Preferences = {
  version: 2,
  appearance: {
    theme: "system",
    accent: "neutral",
    density: "comfortable",
    fontSize: "default",
    sidebar: "expanded",
    reduceMotion: false,
  },
  region: {
    locale: "en",
    timezone: "Asia/Phnom_Penh",
    dateFormat: "dd MMM yyyy",
    timeFormat: "24h",
    numberFormat: "en-US",
    weekStart: "monday",
  },
  notifications: Object.fromEntries(
    NOTIFICATION_TOPICS.map((topic) => [topic, { ...NOTIFICATION_RULES[topic].defaults }]),
  ) as Record<NotificationTopic, ChannelPrefs>,
  documents: {
    ocrLanguage: "auto",
    autoDetectLanguage: true,
    modelId: "",
    outputFormat: "text",
    preprocess: true,
    autoRotate: true,
    preserveLayout: true,
    saveHistory: true,
    defaultFolderId: null,
    namingTemplate: DEFAULT_NAMING_TEMPLATE,
    exportFormat: "json",
    defaultView: "list",
    ocrAutoRunOnUpload: false,
  },
  privacy: {
    analytics: false,
    ocrHistoryDays: 0,
    trashDays: 30,
  },
};

// ── Validation ─────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function pick<T extends string | number>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Template must be 1–80 chars of safe filename characters and known tokens only. */
export function namingTemplateError(template: string): string | null {
  const value = template.trim();
  if (!value) return "Enter a naming template.";
  if (value.length > 80) return "Keep the template under 80 characters.";
  if (/[\\/:*?"<>|]/.test(value)) return 'Remove characters that aren\'t allowed in file names (\\ / : * ? " < > |).';
  const tokens: string[] = value.match(/\{[^}]*\}/g) ?? [];
  const unknown = tokens.filter((t) => !(NAMING_TOKENS as readonly string[]).includes(t));
  if (unknown.length) return `Unknown token: ${unknown.join(", ")}. Use ${NAMING_TOKENS.join(", ")}.`;
  if (!tokens.includes("{name}")) return "Include {name} so files stay recognisable.";
  return null;
}

/** Applies a naming template to a file name (without extension). */
export function applyNamingTemplate(template: string, input: { name: string; date: Date; language: string }): string {
  const base = input.name.replace(/\.[^.]+$/, "");
  const date = input.date.toISOString().slice(0, 10);
  const safeTemplate = namingTemplateError(template) ? DEFAULT_NAMING_TEMPLATE : template.trim();
  return safeTemplate
    .replaceAll("{name}", base)
    .replaceAll("{date}", date)
    .replaceAll("{language}", input.language);
}

/** Old flat shape (v1) stored by earlier builds. */
type PreferencesV1 = {
  defaultDocumentsView?: unknown;
  emailNotifications?: unknown;
  ocrAutoRunOnUpload?: unknown;
  locale?: unknown;
  timezone?: unknown;
};

/** Maps v1 fields onto v2 so existing saved choices survive the upgrade. */
function migrateV1(raw: PreferencesV1): PreferencesPatch {
  const email = typeof raw.emailNotifications === "boolean" ? raw.emailNotifications : undefined;
  return {
    region: { locale: raw.locale as Locale, timezone: raw.timezone as string },
    documents: {
      defaultView: raw.defaultDocumentsView as Preferences["documents"]["defaultView"],
      ocrAutoRunOnUpload: raw.ocrAutoRunOnUpload as boolean,
    },
    notifications:
      email === undefined ? undefined : { ocr_completed: { email }, ocr_failed: { email } },
  };
}

/**
 * Validates anything (stored JSON, API body) into a complete Preferences
 * object. Invalid fields fall back to their defaults individually.
 */
export function normalizePreferences(raw: unknown): Preferences {
  if (!isRecord(raw)) return structuredClone(DEFAULT_PREFERENCES);
  const source: Record<string, unknown> = raw.version === 2 ? raw : (migrateV1(raw as PreferencesV1) as Record<string, unknown>);
  const d = DEFAULT_PREFERENCES;
  const a = isRecord(source.appearance) ? source.appearance : {};
  const r = isRecord(source.region) ? source.region : {};
  const n = isRecord(source.notifications) ? source.notifications : {};
  const doc = isRecord(source.documents) ? source.documents : {};
  const p = isRecord(source.privacy) ? source.privacy : {};

  const notifications = Object.fromEntries(
    NOTIFICATION_TOPICS.map((topic) => {
      const rule = NOTIFICATION_RULES[topic];
      const stored = isRecord(n[topic]) ? (n[topic] as Record<string, unknown>) : {};
      const channel = (key: NotificationChannel) =>
        rule.locked.includes(key) ? true : bool(stored[key], rule.defaults[key]);
      return [topic, { inApp: channel("inApp"), email: channel("email") }];
    }),
  ) as Preferences["notifications"];

  const template = typeof doc.namingTemplate === "string" ? doc.namingTemplate.trim() : "";
  const folder = doc.defaultFolderId;

  return {
    version: 2,
    appearance: {
      theme: pick(THEMES, a.theme, d.appearance.theme),
      accent: pick(ACCENTS, a.accent, d.appearance.accent),
      density: pick(DENSITIES, a.density, d.appearance.density),
      fontSize: pick(FONT_SIZES, a.fontSize, d.appearance.fontSize),
      sidebar: pick(SIDEBAR_STATES, a.sidebar, d.appearance.sidebar),
      reduceMotion: bool(a.reduceMotion, d.appearance.reduceMotion),
    },
    region: {
      locale: pick(LOCALES, r.locale, d.region.locale),
      timezone: isValidTimeZone(r.timezone) ? r.timezone : d.region.timezone,
      dateFormat: pick(DATE_FORMATS, r.dateFormat, d.region.dateFormat),
      timeFormat: pick(TIME_FORMATS, r.timeFormat, d.region.timeFormat),
      numberFormat: pick(NUMBER_FORMATS, r.numberFormat, d.region.numberFormat),
      weekStart: pick(WEEK_STARTS, r.weekStart, d.region.weekStart),
    },
    notifications,
    documents: {
      ocrLanguage: pick(OCR_LANGUAGES, doc.ocrLanguage, d.documents.ocrLanguage),
      autoDetectLanguage: bool(doc.autoDetectLanguage, d.documents.autoDetectLanguage),
      modelId: typeof doc.modelId === "string" && doc.modelId.length <= 64 ? doc.modelId : d.documents.modelId,
      outputFormat: pick(OCR_OUTPUT_FORMATS, doc.outputFormat, d.documents.outputFormat),
      preprocess: bool(doc.preprocess, d.documents.preprocess),
      autoRotate: bool(doc.autoRotate, d.documents.autoRotate),
      preserveLayout: bool(doc.preserveLayout, d.documents.preserveLayout),
      saveHistory: bool(doc.saveHistory, d.documents.saveHistory),
      defaultFolderId: typeof folder === "string" && folder.length <= 64 ? folder : null,
      namingTemplate: template && !namingTemplateError(template) ? template : d.documents.namingTemplate,
      exportFormat: pick(EXPORT_FORMATS, doc.exportFormat, d.documents.exportFormat),
      defaultView: pick(DOCUMENT_VIEWS, doc.defaultView, d.documents.defaultView),
      ocrAutoRunOnUpload: bool(doc.ocrAutoRunOnUpload, d.documents.ocrAutoRunOnUpload),
    },
    privacy: {
      analytics: bool(p.analytics, d.privacy.analytics),
      ocrHistoryDays: pick(RETENTION_DAYS, p.ocrHistoryDays, d.privacy.ocrHistoryDays),
      trashDays: pick(TRASH_RETENTION_DAYS, p.trashDays, d.privacy.trashDays),
    },
  };
}

/**
 * Applies a partial update without touching unrelated fields, then
 * validates the result. Returns the validated preferences plus the list of
 * fields that were rejected (so the server can answer 422 instead of
 * silently ignoring them).
 */
export function mergePreferences(
  current: Preferences,
  patch: PreferencesPatch,
): { value: Preferences; rejected: string[] } {
  const merged = structuredClone(current) as unknown as Record<string, Record<string, unknown>>;
  const unknownSections: string[] = [];
  for (const [section, fields] of Object.entries(patch ?? {})) {
    if (fields === undefined) continue;
    if (!(section in DEFAULT_PREFERENCES) || section === "version" || !isRecord(fields)) {
      unknownSections.push(section);
      continue;
    }
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      merged[section][key] =
        section === "notifications" && isRecord(value) ? { ...(merged[section][key] as object), ...value } : value;
    }
  }
  const value = normalizePreferences(merged);

  // Anything the validator changed back (or that isn't a known field) was rejected.
  const rejected = [...unknownSections];
  for (const [section, fields] of Object.entries(patch ?? {})) {
    if (!isRecord(fields) || !(section in value)) continue;
    const validated = (value as unknown as Record<string, Record<string, unknown>>)[section];
    for (const [key, requested] of Object.entries(fields)) {
      if (requested === undefined) continue;
      if (!(key in validated)) {
        rejected.push(`${section}.${key}`);
      } else if (section === "notifications") {
        const rule = NOTIFICATION_RULES[key as NotificationTopic];
        for (const [channel, on] of Object.entries(isRecord(requested) ? requested : {})) {
          const known = channel === "inApp" || channel === "email";
          const lockedOff = on === false && rule.locked.includes(channel as NotificationChannel);
          if (!known || typeof on !== "boolean" || lockedOff) rejected.push(`notifications.${key}.${channel}`);
        }
      } else {
        // The validator replaced the requested value with a default → invalid.
        const wanted = typeof requested === "string" ? requested.trim() : requested;
        if (JSON.stringify(validated[key]) !== JSON.stringify(wanted)) rejected.push(`${section}.${key}`);
      }
    }
  }
  return { value, rejected: [...new Set(rejected)] };
}
