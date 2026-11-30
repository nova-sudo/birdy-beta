import { describe, it, expect } from "vitest"
import { noun, plural } from "../plural"
import { callFunnel, calledByClient, cheapestClients, buyerTiles } from "../section-birds-eye"
import { buildSalesInsight } from "../saleshub-insight"

describe("plural", () => {
  it("uses the singular for exactly one, as the figure is shown", () => {
    expect(plural(1, "new lead")).toBe("1 new lead")
    expect(plural(0, "new lead")).toBe("0 new leads")
    expect(plural(1240, "call")).toBe("1,240 calls")
    expect(plural(1.2, "lead")).toBe("1 lead")
    expect(plural(2, "person", "people")).toBe("2 people")
    expect(plural(3, "lead", undefined, (n) => `#${n}`)).toBe("#3 leads")
    expect(noun(1, "client")).toBe("client")
    expect(noun(undefined, "client")).toBe("clients")
  })
})

describe("sales-hub copy never says '1 new leads' (QA round 3, F2)", () => {
  it("in Bird's Eye's funnel and ranking", () => {
    expect(callFunnel({ reachCached: 1, reachLeads: 1, reachCalled: 0, reachCloses: 0 }).diagnosis.body).toContain("0 of 1 new lead got a call")
    expect(calledByClient([{ id: "a", name: "A", share: 0, leads: 1, called: 0 }])[0].meta).toBe("0 of 1 new lead called")
    expect(cheapestClients([{ id: "a", name: "A", spend: 5, leads: 1, cpl: 5 }])[0].meta).toBe("5 spend · 1 lead")
    const tiles = buyerTiles({ current: { spend: 1, leads: 1, cpl: 1 }, previous: null, preset: "last_7d", rows: [{ limit: 5, standing: "over" }] })
    expect(tiles[2].note).toBe("1 of 1 client over their limit")
  })

  it("in the Sales Hub briefing", () => {
    const text = buildSalesInsight({ calls: 1, called: 1, outbound: 1, inbound: 0, clients: 2 }).map((p) => p.text).join("")
    expect(text).toBe("Your call centres placed 1 call to 1 lead across 2 active clients with a call centre this period: 1 outbound.")
  })
})
