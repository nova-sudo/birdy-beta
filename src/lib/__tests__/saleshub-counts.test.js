import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  backendCallCounts, backendNotCounted, callCentreScopeNote, notCountedCallClients, notCountedLine, overviewCountLine,
} from "../saleshub-totals"
import { buildSalesFindings, buildSalesInsight } from "../saleshub-insight"
import { presetToDateRange } from "../date-utils"

// QA round 5, F1: Bird's Eye said "across 19 active clients with a call centre" and "the 20 active clients with a
// call centre and 50+ leads" on one card; the Dashboard said "18 of 20" or "19 of 20"; "12 active clients have no
// call centre linked" against 13 from the API. The backend now sends the counts (B1) and every surface copies them.

const NOW = new Date("2026-11-30T09:00:00Z")
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })

// A day inside "last 7 days" as the pinned clock sees it, worked out rather than typed in.
const IN_WINDOW = (() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW)
  const day = presetToDateRange("last_7d").end_date
  vi.useRealTimers()
  return day
})()
afterEach(() => vi.useRealTimers())

const META = {
  clients_with_call_centre: 20,
  clients_with_calls: 19,
  clients_no_call_centre: 13,
  not_counted: [{ name: "Beaulea Clinic", calls: 1, reason: "paused" }],
}
const COUNTS = { withCallCentre: 20, withCalls: 19, noCallCentre: 13 }

const linked = { linked: true, state: "linked", label: null }
const group = (id, name, extra = {}) => ({
  id, name, client_status: "Active", call_log_provider: "hotprospector", call_centre: linked, ...extra,
})
// Only two groups on the page, so any figure of 20 / 19 / 13 below can only have come from the backend.
const GROUPS = [
  group("a", "Aura", { hotprospector: { metrics: { total_leads: 4000 }, call_stats: { leads_with_calls: 40 }, daily_calls: [{ date: IN_WINDOW, calls: 255 }] },
    gohighlevel: { metrics: { funnel: { leads: 400, called: 40 } } } }),
  group("b", "Bodi", { hotprospector: { metrics: { total_leads: 3000 }, call_stats: { leads_with_calls: 200 }, daily_calls: [{ date: IN_WINDOW, calls: 100 }] },
    gohighlevel: { metrics: { funnel: { leads: 300, called: 200 } } } }),
  { id: "c", name: "Beaulea Clinic", client_status: "Inactive", call_log_provider: "hotprospector", call_centre: linked, hotprospector: { daily_calls: [{ date: IN_WINDOW, calls: 1 }] } },
]
const text = (parts) => parts.map((p) => p.text).join("")

describe("backendCallCounts", () => {
  it("reads the counts from the meta, or under call_totals / calls", () => {
    expect(backendCallCounts(META)).toEqual(COUNTS)
    expect(backendCallCounts({ call_totals: { clients_with_call_centre: 20, clients_with_calls: 19 } })).toEqual({ withCallCentre: 20, withCalls: 19, noCallCentre: null })
    expect(backendCallCounts({ calls: { clients_with_call_centre: "20" } })).toEqual({ withCallCentre: 20, withCalls: null, noCallCentre: null })
  })

  it("is null when the backend sent none, so the screens fall back to their own count", () => {
    expect(backendCallCounts(null)).toBeNull()
    expect(backendCallCounts({ total_groups: 33 })).toBeNull()
  })

  it("gives the same object for the same response, so the page's memos hold", () => {
    expect(backendCallCounts(META)).toBe(backendCallCounts(META))
  })
})

describe("backendNotCounted, round-5 shape", () => {
  it("reads `name` as the client", () => {
    expect(backendNotCounted(META)).toEqual([{ name: "Beaulea Clinic", client: "Beaulea Clinic", calls: 1, reason: "paused" }])
    expect(backendNotCounted(META)).toBe(backendNotCounted(META))
  })
})

describe("every surface copies the backend's counts", () => {
  it("the Dashboard's count line says the backend's 19 of 20, whatever the rows held", () => {
    expect(overviewCountLine(18, 21, COUNTS)).toBe("19 of 20 active clients with a call centre made calls in this range")
    expect(overviewCountLine(18, 21, { withCallCentre: 20, withCalls: 20, noCallCentre: 0 })).toBe("20 active clients with a call centre, all with calls in this range")
    // No counts: as before.
    expect(overviewCountLine(18, 20)).toBe("18 of 20 active clients with a call centre made calls in this range")
  })

  it("the not-counted line says the backend's 13 with no call centre", () => {
    const rows = notCountedCallClients(GROUPS, "last_7d", backendNotCounted(META))
    expect(notCountedLine(rows, COUNTS)).toBe("Not counted: Beaulea Clinic 1 call (paused); 13 active clients have no call centre linked.")
    // Nothing dialled outside the set, but 13 without a call centre is still said.
    expect(notCountedLine([], COUNTS)).toBe("Not counted: 13 active clients have no call centre linked.")
  })

  it("the briefing headline says 19 of the 20, and its findings state no count of their own", () => {
    const counts = backendCallCounts(META)
    const headline = text(buildSalesInsight({ calls: 355, called: 240, clients: 2, outbound: 355, inbound: 0 }, { counts }))
    expect(headline).toContain("across 19 of the 20 active clients with a call centre this period")
    const all = text(buildSalesInsight({ calls: 355, called: 240, clients: 2, outbound: 355, inbound: 0 }, { counts: { ...counts, withCalls: 20 } }))
    expect(all).toContain("across all 20 active clients with a call centre this period")

    const findings = buildSalesFindings(GROUPS, "all", "last_7d", { counts }).map((f) => text(f.parts)).join(" ")
    expect(findings).toContain("Aura reached only 10%")
    expect(findings).toContain("the lowest of the active clients with a call centre and 10+ new leads.")
    expect(findings).not.toMatch(/\b2 active clients\b/)
  })

  it("the briefing keeps its own count only when the backend sent none", () => {
    const headline = text(buildSalesInsight({ calls: 355, called: 240, clients: 2, outbound: 355, inbound: 0 }))
    expect(headline).toContain("across 2 active clients with a call centre")
    const findings = buildSalesFindings(GROUPS, "all", "last_7d").map((f) => text(f.parts)).join(" ")
    expect(findings).toContain("the lowest of the 2 active clients with a call centre and 10+ new leads.")
  })

  it("Agency Ops' call insights say which clients they cover", () => {
    expect(callCentreScopeNote(COUNTS)).toBe("Across 20 active clients with a call centre, 19 with calls")
    expect(callCentreScopeNote({ withCallCentre: 20, withCalls: 20, noCallCentre: 13 })).toBe("Across 20 active clients with a call centre")
    expect(callCentreScopeNote(null)).toBe("Across all client call centres")
  })
})
