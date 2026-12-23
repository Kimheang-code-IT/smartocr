/** Dates for the sample data: always counted back from today, so it never looks old. */

export const DAY_MS = 86_400_000;

/** The fixtures are written as if today were this day; everything moves by whole days from it. */
export const SAMPLE_TODAY = Date.parse("2026-11-21T00:00:00.000Z");

export function sampleShift(now = Date.now()): number {
  return Math.floor((now - SAMPLE_TODAY) / DAY_MS) * DAY_MS;
}

/** `daysAgo` days before today at `minutes` after midnight UTC, never in the future. */
export function sampleDate(daysAgo: number, minutes = 540, now = Date.now()): string {
  const midnight = Math.floor(now / DAY_MS) * DAY_MS;
  return new Date(Math.min(midnight - daysAgo * DAY_MS + minutes * 60_000, now)).toISOString();
}
