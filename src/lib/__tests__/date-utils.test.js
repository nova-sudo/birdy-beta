import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { accountToday, accountYesterday, presetToDateRange, registerAccountDates, resetAccountDates, zonedDay } from "@/lib/date-utils"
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

// QA round 4, F1: the testers ran at 00:56 EET on 30 Nov, which was 22:56 UTC and still 29 Nov
// in London. Their browser's date was 30 Nov, so "Last 7 days" ran 23–29 Nov with today's part day.
describe("preset windows use the accounts' day, never the browser's", () => {
  const AT_0056_EET = new Date("2026-11-29T22:56:00Z")

  beforeEach(() => { resetAccountDates(); vi.setSystemTime(AT_0056_EET) })
  afterEach(() => resetAccountDates())

  it("the browser is already on 30 Nov here (the machine runs EET or Cairo)", () => {
    // The scenario only bites when the browser is ahead of London; say so if the machine isn't.
    expect(zonedDay(AT_0056_EET, "Europe/Athens")).toBe("2026-11-30")
    expect(zonedDay(AT_0056_EET, "Europe/London")).toBe("2026-11-29")
  })

  it("falls back to London's date: last 7 days is 22–28 Nov on 29 Nov London time", () => {
    expect(accountToday()).toBe("2026-11-29")
    expect(accountYesterday()).toBe("2026-11-28")
    expect(presetToDateRange("last_7d")).toEqual({ start_date: "2026-11-22", end_date: "2026-11-28" })
    expect(presetToDateRange("yesterday")).toEqual({ start_date: "2026-11-28", end_date: "2026-11-28" })
    expect(presetToDateRange("today")).toEqual({ start_date: "2026-11-29", end_date: "2026-11-29" })
    expect(presetToDateRange("this_month")).toEqual({ start_date: "2026-11-01", end_date: "2026-11-29" })
  })

  it("the last 7 days chart has 22–28 Nov and no part-day point", () => {
    const { start_date, end_date } = presetToDateRange("last_7d")
    const series = bucketSeries(fillDays([], start_date, end_date, (date) => ({ date })), (d) => d.date, "Daily")
    expect(series.values).toHaveLength(7)
    expect(series.tooltipLabels[0]).toBe("22 Nov 2026")
    expect(series.tooltipLabels.at(-1)).toBe("28 Nov 2026")
    expect(series.tooltipLabels.some((l) => l.includes("so far"))).toBe(false)
  })

  it("today's chart point is London's 29 Nov, marked so far, and nothing for 30 Nov", () => {
    const { start_date, end_date } = presetToDateRange("this_week_mon_today")
    const days = fillDays([], start_date, end_date, (date) => ({ date }))
    expect(days.at(-1).date).toBe("2026-11-29")
    expect(bucketSeries(days, (d) => d.date, "Daily").tooltipLabels.at(-1)).toBe("29 Nov 2026 (so far)")
  })

  it("uses the backend's yesterday when a response carries one", () => {
    expect(registerAccountDates({ yesterday: "2026-11-28" })).toBe("2026-11-28")
    expect(presetToDateRange("last_7d")).toEqual({ start_date: "2026-11-22", end_date: "2026-11-28" })
    // An account a day behind London (a US timezone late in the evening).
    resetAccountDates()
    registerAccountDates({ window_check: { yesterday: "2026-11-27" } })
    expect(presetToDateRange("last_7d")).toEqual({ start_date: "2026-11-21", end_date: "2026-11-27" })
  })

  it("reads the other field shapes, and today as the day after yesterday", () => {
    expect(registerAccountDates({ account_yesterday: "2026-11-28" })).toBe("2026-11-28")
    resetAccountDates()
    expect(registerAccountDates({ as_of: "2026-11-28" })).toBe("2026-11-28")
    resetAccountDates()
    expect(registerAccountDates({ today: "2026-11-29" })).toBe("2026-11-28")
    resetAccountDates()
    // A timestamp as_of is the data's freshness, not a day: ignored.
    expect(registerAccountDates({ as_of: "2026-11-29T22:50:00Z" })).toBeNull()
  })

  it("ignores a missing or implausible backend date and keeps London's", () => {
    expect(registerAccountDates({ total_groups: 3 })).toBeNull()
    expect(registerAccountDates({ yesterday: "2026-10-04" })).toBeNull()
    expect(registerAccountDates(null)).toBeNull()
    expect(accountYesterday()).toBe("2026-11-28")
  })

  it("moves on a day when the tab stays open past London's midnight", () => {
    registerAccountDates({ yesterday: "2026-11-28" })
    vi.setSystemTime(new Date("2026-11-30T09:00:00Z"))
    expect(accountYesterday()).toBe("2026-11-29")
    expect(presetToDateRange("last_7d")).toEqual({ start_date: "2026-11-23", end_date: "2026-11-29" })
  })

  it("the shared fetcher registers client-groups' meta date before the page reads it", async () => {
    vi.resetModules()
    vi.doMock("@/lib/api", () => ({
      apiRequest: async () => ({ ok: true, json: async () => ({ client_groups: [], meta: { yesterday: "2026-11-27" } }) }),
    }))
    const { fetcher } = await import("@/lib/fetcher")
    const dates = await import("@/lib/date-utils")
    dates.resetAccountDates()
    await fetcher("/api/client-groups?date_preset=last_7d")
    expect(dates.accountYesterday()).toBe("2026-11-27")
    dates.resetAccountDates()
    vi.doUnmock("@/lib/api")
  })
})
