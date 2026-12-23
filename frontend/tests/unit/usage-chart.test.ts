import { describe, expect, it } from "vitest";

import { forecastTotals, gridStep } from "@/features/dashboard/usage-chart";

describe("usage chart", () => {
  it("picks whole, round grid steps that fit the peak", () => {
    expect([0, 3, 47, 63, 900, 12_000].map((peak) => gridStep(peak))).toEqual([1, 2, 20, 25, 500, 5000]);
    for (const peak of [1, 7, 50, 333, 9999]) expect(gridStep(peak) * 3).toBeGreaterThanOrEqual(peak);
  });

  it("adds each weekday's average for the days to come", () => {
    // 1 December 2026 is a Tuesday; only Tuesdays had pages.
    const days = Array.from({ length: 31 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      pages: i % 7 === 0 && i < 14 ? 10 : 0,
    }));
    const totals = forecastTotals(days, 14);
    expect(totals).toHaveLength(17);
    expect(totals[0]).toBe(30); // Tuesday the 15th
    expect(totals[1]).toBe(30);
    expect(totals.at(-1)).toBe(50); // the 15th, 22nd and 29th
    expect(forecastTotals(days, 31)).toEqual([]);
  });
});
