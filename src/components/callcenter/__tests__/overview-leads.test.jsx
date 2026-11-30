import { describe, it, expect, vi } from "vitest"
import "@/components/by/__tests__/jsdom"

vi.mock("@/lib/api", () => ({ apiRequest: vi.fn() }))
import { toOverviewRow } from "../CallCentreContent"
import { presetToDateRange } from "@/lib/date-utils"
import { windowLeadReach } from "@/lib/saleshub-totals"

// Aura on the Dashboard for "Last 7 days" (QA5, 30 Nov 2026): Total leads read 610, Hot Prospector's whole
// lead pool, beside "53 of 610 called · 9% reach". The window had 23 new leads, 18 of them called (78%):
// the cohort funnel get_lead_reach (Sales Coach chat) and Bird's Eye count.
const { start_date, end_date } = presetToDateRange("last_7d")
const days = []
for (let d = new Date(`${start_date}T00:00:00Z`); d.toISOString().slice(0, 10) <= end_date; d.setUTCDate(d.getUTCDate() + 1)) {
  days.push(d.toISOString().slice(0, 10))
}
const before = new Date(`${start_date}T00:00:00Z`)
before.setUTCDate(before.getUTCDate() - 1)

const aura = {
  id: "aura",
  name: "Aura",
  client_status: "Active",
  call_log_provider: "hotprospector",
  hotprospector: {
    metrics: { total_leads: 610 },
    call_stats: { leads_with_calls: 53, transfers: 255 },
    daily_calls: [
      // A day before the window: never counted.
      { date: before.toISOString().slice(0, 10), calls: 999, inbound: 9, talk_min: 99, called: 9 },
      ...days.map((date, i) => ({ date, calls: i === 0 ? 249 : 1, inbound: i === 0 ? 12 : 0, talk_min: i === 0 ? 163.7 : 1, called: 0 })),
    ],
  },
  gohighlevel: { metrics: { funnel: { leads: 23, in_crm: 21, called: 18, closes: 1, reach_pct: 78.3 } } },
}

describe("windowLeadReach", () => {
  it("counts the window's new leads and those of them called, from the cohort funnel", () => {
    expect(windowLeadReach(aura)).toEqual({ newLeads: 23, called: 18, reach: 0.783 })
  })

  it("never falls back to Hot Prospector's lead pool when the funnel is not ready", () => {
    const notReady = { ...aura, gohighlevel: { metrics: { funnel: null } } }
    expect(windowLeadReach(notReady)).toEqual({ newLeads: 0, called: 0, reach: null })
  })

  it("works the share out when the server sent none", () => {
    const g = { gohighlevel: { metrics: { funnel: { leads: 4, called: 1 } } } }
    expect(windowLeadReach(g)).toEqual({ newLeads: 4, called: 1, reach: 0.25 })
  })
})

describe("the Dashboard's Overview row", () => {
  it("shows the window's new leads and reach, not the whole Hot Prospector pool", () => {
    const row = toOverviewRow(aura, "last_7d")
    expect(row.total_leads).toBe(23)
    expect(row.leads).toBe(18)
    expect(row.reach_rate).toBeCloseTo(0.783)
    // The calls are still the window's own days.
    expect(row.total_calls).toBe(249 + days.length - 1)
    expect(row.inbound).toBe(12)
  })
})

describe("the two lead-called meanings are labelled apart", () => {
  it("names the table's lead columns as new leads, from the CRM", async () => {
    const { OVERVIEW_COLUMNS } = await import("../CallCentreContent")
    const { ghlIcon, hpIcon } = await import("@/lib/icons")
    const col = (id) => OVERVIEW_COLUMNS.find((c) => c.id === id)
    expect(col("total_leads")).toMatchObject({ label: "New leads", icons: ghlIcon })
    expect(col("leads")).toMatchObject({ label: "New leads called", icons: ghlIcon })
    expect(col("total_calls").icons).toBe(hpIcon)
  })

  it("labels the hero's Hot Prospector figure as leads of any age", async () => {
    const { KPI_PRESENTATION } = await import("@/app/Sales-Hub/presentation")
    expect(KPI_PRESENTATION.find((t) => t.key === "called").label).toBe("Leads called (any age)")
  })
})
