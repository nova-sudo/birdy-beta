import { describe, it, expect } from "vitest"
import { backendLeads, leadsLabel, withLeadSource } from "../lead-source"

// QA round 5, B5/F3: /dashboard said 783 leads where chat said 726, with nothing saying which count either was.

const KPIS = [
  { key: "spend", label: "Total ad spend", value: "£2,743" },
  { key: "leads", label: "Total leads", value: "726", direction: "up", delta: "4.0%" },
]

describe("backendLeads", () => {
  it("reads leads_source and the total beside it, at the top of the meta or under totals", () => {
    expect(backendLeads({ leads_source: "ghl_collected", leads_total: 783 })).toEqual({ source: "ghl_collected", total: 783 })
    expect(backendLeads({ totals: { leads_source: "meta", leads: 726 } })).toEqual({ source: "meta", total: 726 })
    expect(backendLeads({ leads_source: "meta" })).toEqual({ source: "meta", total: null })
  })

  it("is null without a known source", () => {
    expect(backendLeads(null)).toBeNull()
    expect(backendLeads({ leads_total: 5 })).toBeNull()
    expect(backendLeads({ leads_source: "carrier pigeon" })).toBeNull()
  })
})

describe("leadsLabel", () => {
  it("says which leads", () => {
    expect(leadsLabel("ghl_collected")).toBe("Leads collected")
    expect(leadsLabel("meta")).toBe("Meta leads")
    expect(leadsLabel(null, "Total leads")).toBe("Total leads")
  })
})

describe("withLeadSource", () => {
  it("labels the leads tile and shows the backend's total, its change against the backend's previous total", () => {
    const out = withLeadSource(KPIS, { source: "ghl_collected", total: 783 }, { source: "ghl_collected", total: 700 })
    expect(out[0]).toBe(KPIS[0])
    expect(out[1]).toMatchObject({ label: "Leads collected", value: "783", direction: "up", delta: "11.9%" })
  })

  it("drops the change rather than compare against the other source's sum", () => {
    const out = withLeadSource(KPIS, { source: "ghl_collected", total: 783 }, null)
    expect(out[1].label).toBe("Leads collected")
    expect(out[1].delta).toBeUndefined()
  })

  it("only relabels when the backend sent a source but no total, and does nothing without a source", () => {
    expect(withLeadSource(KPIS, { source: "meta", total: null })[1]).toMatchObject({ label: "Meta leads", value: "726", delta: "4.0%" })
    expect(withLeadSource(KPIS, null)).toBe(KPIS)
  })
})
