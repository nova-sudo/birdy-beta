import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { presetToDateRange } from "@/lib/date-utils"
import { bucketSeries, fillDays } from "@/lib/portfolio-series"

// Sunday 29 November 2026, mid-afternoon.
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 29, 15, 0)) })
afterEach(() => vi.useRealTimers())

describe("presetToDateRange", () => {
  it("counts last N days as the N complete days ending yesterday, as Meta and the backend do", () => {
    expect(presetToDateRange("last_7d")).toEqual({ start_date: "2026-11-22", end_date: "2026-11-28" })
    expect(presetToDateRange("last_14d")).toEqual({ start_date: "2026-11-15", end_date: "2026-11-28" })
    expect(presetToDateRange("last_30d")).toEqual({ start_date: "2026-10-30", end_date: "2026-11-28" })
  })

  it("keeps today in this week and this month", () => {
    expect(presetToDateRange("this_week_mon_today")).toEqual({ start_date: "2026-11-23", end_date: "2026-11-29" })
    expect(presetToDateRange("this_month")).toEqual({ start_date: "2026-11-01", end_date: "2026-11-29" })
    expect(presetToDateRange("today")).toEqual({ start_date: "2026-11-29", end_date: "2026-11-29" })
  })

  it("gives the last 7 days chart seven whole days and no part-day point", () => {
    const { start_date, end_date } = presetToDateRange("last_7d")
    const days = fillDays([], start_date, end_date, (date) => ({ date, leads: 0 }))
    const series = bucketSeries(days, (d) => d.date, "Daily")
    expect(series.values).toHaveLength(7)
    expect(series.tooltipLabels.at(-1)).toBe("28 Nov 2026")
    expect(series.tooltipLabels.some((l) => l.includes("so far"))).toBe(false)
  })

  it("still marks today as so far in this week", () => {
    const { start_date, end_date } = presetToDateRange("this_week_mon_today")
    const series = bucketSeries(fillDays([], start_date, end_date, (date) => ({ date })), (d) => d.date, "Daily")
    expect(series.tooltipLabels.at(-1)).toBe("29 Nov 2026 (so far)")
  })
})
