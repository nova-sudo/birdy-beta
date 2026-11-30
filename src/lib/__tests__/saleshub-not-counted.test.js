import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { backendNotCounted, notCountedCallClients, notCountedLine } from "../saleshub-totals"
import { buildSalesInsight } from "../saleshub-insight"

// QA round 4, F2/F3: the Dashboard dropped Lizzie Jayne's (set to "no call centre") instead of saying
// why; Bird's Eye said "across 19 active clients" without saying what was counted or left out.

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-29T13:00:00Z")) })
afterEach(() => vi.useRealTimers())

const linked = { linked: true, state: "linked", label: null }
const notLinked = { linked: false, state: "not_linked", label: "No call centre linked" }
const GROUPS = [
  { id: "aura", name: "Aura", client_status: "Active", call_log_provider: "hotprospector", call_centre: linked,
    hotprospector: { daily_calls: [{ date: "2026-11-24", calls: 255 }] } },
  // Served no call rows: the /daily endpoint sends daily_calls null for a client with no call centre.
  { id: "lizzie", name: "Lizzie Jayne's Beauty", client_status: "Active", call_log_provider: "none", call_centre: notLinked,
    hotprospector: { daily_calls: null } },
  { id: "beaulea", name: "Beaulea Clinic", client_status: "Inactive", call_log_provider: "hotprospector", call_centre: linked,
    hotprospector: { daily_calls: [{ date: "2026-11-23", calls: 1 }] } },
  // Paused and quiet: simply paused, not a not-counted line.
  { id: "peach", name: "Peach Perfect", client_status: "Inactive", call_log_provider: "hotprospector", call_centre: linked,
    hotprospector: { daily_calls: [{ date: "2026-10-01", calls: 40 }] } },
  { id: "la", name: "LA Body", client_status: "Inactive", call_log_provider: "none", call_centre: notLinked },
]

describe("notCountedCallClients", () => {
  it("lists every active client with no call centre and every paused client that still dialled, with the reason", () => {
    expect(notCountedCallClients(GROUPS, "last_7d")).toEqual([
      { id: "beaulea", name: "Beaulea Clinic", reason: "Paused", calls: 1, linked: true },
      { id: "lizzie", name: "Lizzie Jayne's Beauty", reason: "No call centre linked", calls: null, linked: false },
    ])
  })

  it("takes calls and reasons from the backend's not_counted when it sends one", () => {
    const backend = [
      { client: "Lizzie Jayne's Beauty", client_group_id: "lizzie", calls: 9, reason: "no call centre linked" },
      { client: "Beaulea Clinic", client_group_id: "beaulea", calls: 1, reason: "paused" },
      { client: "The Bodi Genie", calls: 1, reason: "paused" },
    ]
    const rows = notCountedCallClients(GROUPS, "last_7d", backend)
    expect(rows.map((r) => [r.name, r.reason, r.calls])).toEqual([
      ["Lizzie Jayne's Beauty", "No call centre linked", 9],
      ["Beaulea Clinic", "Paused", 1],
      ["The Bodi Genie", "Paused", 1],
    ])
  })

  it("finds not_counted wherever the meta puts it, and nothing when it isn't there", () => {
    const list = [{ client: "X", calls: 1, reason: "paused" }]
    expect(backendNotCounted({ not_counted: list })).toBe(list)
    expect(backendNotCounted({ call_totals: { not_counted: list } })).toBe(list)
    expect(backendNotCounted({ total_groups: 3 })).toBeNull()
    expect(backendNotCounted(null)).toBeNull()
  })
})

describe("Bird's Eye's labels", () => {
  it("names what the not-counted clients are", () => {
    expect(notCountedLine(notCountedCallClients(GROUPS, "last_7d"))).toBe(
      "Not counted: Beaulea Clinic 1 call (paused); 1 active client has no call centre linked."
    )
    expect(notCountedLine([])).toBeNull()
  })

  it("says 'active clients with a call centre', as the Dashboard does, and adds the not-counted line", () => {
    const text = buildSalesInsight(
      { calls: 3684, called: 900, clients: 19, outbound: 3600, inbound: 84 },
      { notCounted: "Not counted: Lizzie Jayne's Beauty 9 calls (no call centre linked)." }
    ).map((p) => p.text).join("")
    expect(text).toContain("across 19 active clients with a call centre this period")
    expect(text).toMatch(/\. Not counted: Lizzie Jayne's Beauty 9 calls \(no call centre linked\)\.$/)
  })
})
