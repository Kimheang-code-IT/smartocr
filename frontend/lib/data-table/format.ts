/**
 * DataTable formatting settings.
 *
 * No currency, locale, precision or date format is hardcoded inside table
 * components — everything resolves through these settings, which read the
 * application defaults and can be overridden globally
 * (`configureDataTableFormats`) or per cell via column config.
 */

export type DataTableFormatSettings = {
  /** BCP-47 locale used by Intl formatters. */
  locale: string;
  /** Default currency code (rows may carry their own currency field). */
  currency: string;
  /** Fraction digits for currency and numbers. */
  currencyPrecision: number;
  numberPrecision: number;
  /** Intl date/time styles used for date and datetime cells. */
  dateStyle: "short" | "medium" | "long";
  timeStyle: "short" | "medium" | "long";
  /** IANA timezone ("system" resolves to the runtime default). */
  timezone: string;
};

export const DEFAULT_FORMAT_SETTINGS: DataTableFormatSettings = {
  locale: "en-US",
  currency: "USD",
  currencyPrecision: 2,
  numberPrecision: 2,
  dateStyle: "medium",
  timeStyle: "short",
  timezone: "system",
};

let settings: DataTableFormatSettings = { ...DEFAULT_FORMAT_SETTINGS };

export function getFormatSettings(): DataTableFormatSettings {
  return settings;
}

export function configureDataTableFormats(
  overrides: Partial<DataTableFormatSettings>,
): DataTableFormatSettings {
  settings = { ...settings, ...overrides };
  return { ...settings };
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(settings.locale, {
    minimumFractionDigits: settings.numberPrecision,
    maximumFractionDigits: settings.numberPrecision,
  }).format(value);
}

export function formatCurrency(value: number, currency?: string): string {
  const code = (currency ?? settings.currency).toUpperCase();
  try {
    return new Intl.NumberFormat(settings.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: settings.currencyPrecision,
      maximumFractionDigits: settings.currencyPrecision,
    }).format(value);
  } catch {
    // Unknown currency code falls back to a plain number with the code.
    return `${formatNumber(value)} ${code}`;
  }
}

export function formatPercentage(value: number, fractionDigits = 1): string {
  // Values are expected as numbers (12.5 → "12.5%"), not 0-1 fractions.
  return new Intl.NumberFormat(settings.locale, {
    style: "percent",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value / 100);
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(settings.locale, {
    dateStyle: settings.dateStyle,
    timeZone: settings.timezone === "system" ? undefined : settings.timezone,
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(settings.locale, {
    dateStyle: settings.dateStyle,
    timeStyle: settings.timeStyle,
    timeZone: settings.timezone === "system" ? undefined : settings.timezone,
  }).format(date);
}
