import { describe, it, expect } from "vitest"
import {
  allowanceLeft, BILLING_HREF, creditBreakdown, creditsState, currentPlan, overPlanCredits, nextPlan, offeredPacks, periodEnd, periodLine, planAction, railCredits, slotGrid, withoutParam,
} from "../plan-billing"

const PLANS = [{ id: "starter" }, { id: "growth" }, { id: "scale" }]
const ORDER = ["starter", "growth", "scale"]

describe("plans", () => {
  it("finds the subscribed plan and the one above it", () => {
    const status = { subscribed: true, plan: { id: "growth" } }
    expect(currentPlan(status, PLANS)).toEqual({ id: "growth" })
    expect(nextPlan(currentPlan(status, PLANS), PLANS, ORDER)).toEqual({ id: "scale" })
    expect(nextPlan({ id: "scale" }, PLANS, ORDER)).toBeNull()
    expect(currentPlan({ subscribed: false, plan: { id: "free" } }, PLANS)).toBeNull()
  })

  it("says what each tier's button does", () => {
    const status = { subscribed: true, plan: { id: "growth" } }
    expect(planAction({ id: "starter" }, status, ORDER)).toBe("downgrade")
    expect(planAction({ id: "growth" }, status, ORDER)).toBe("current")
    expect(planAction({ id: "scale" }, status, ORDER)).toBe("upgrade")
    expect(planAction({ id: "scale" }, { subscribed: false }, ORDER)).toBe("checkout")
  })
})

describe("slotGrid", () => {
  it("marks used slots inside the plan, paid extras, and free ones", () => {
    const grid = slotGrid({ subscribed: true, client_limit: 6, client_count: 5, extra_clients_paid: 2 })
    expect(grid).toEqual(["included", "included", "included", "included", "extra", "free"])
  })

  it("draws nothing without a plan or with too many slots", () => {
    expect(slotGrid({ subscribed: false, client_limit: 3 })).toBeNull()
    expect(slotGrid({ subscribed: true, client_limit: 0 })).toBeNull()
    expect(slotGrid({ subscribed: true, client_limit: 500, client_count: 3 })).toBeNull()
  })

  it("shows clients over the limit as extra", () => {
    expect(slotGrid({ subscribed: true, client_limit: 2, client_count: 3, extra_clients_paid: 0 })).toEqual(["included", "included", "extra"])
  })
})

describe("period and credits", () => {
  it("writes the billing line", () => {
    expect(periodLine({ subscribed: false })).toBeNull()
    expect(periodLine({ subscribed: true, current_period_end: "2026-12-04T00:00:00Z" }, NOV_30)).toBe("Billed monthly · next bill 4 Dec 2026")
    expect(periodLine({ subscribed: true, cancel_at_period_end: true, current_period_end: "2026-12-04T00:00:00Z" }, NOV_30)).toBe("Billed monthly · ends 4 Dec 2026")
  })

  it("works out the share of allowance left", () => {
    expect(allowanceLeft(0, 10)).toBeNull()
    expect(allowanceLeft(200, 50)).toBe(25)
    expect(allowanceLeft(100, 150)).toBe(100)
  })

  it("sorts where credits went, largest first", () => {
    const rows = creditBreakdown({ by_feature: { suggestions: 40.4, ask_birdy: 120.2, reports_x: 0 } })
    expect(rows.map((r) => [r.label, r.credits, Math.round(r.share)])).toEqual([["Ask Birdy", 120, 100], ["Suggestions", 40, 33]])
    expect(creditBreakdown(null)).toEqual([])
  })

  it("hides the bulk pack", () => {
    expect(offeredPacks([{ credits: 1000 }, { credits: 10000 }])).toEqual([{ credits: 1000 }])
  })

  it("drops one query flag and keeps the section", () => {
    expect(withoutParam("/settings?section=plan&topup=success", "topup")).toBe("/settings?section=plan")
    expect(withoutParam("/settings?topup=success", "topup")).toBe("/settings")
  })
})

describe("railCredits", () => {
  it("counts top-ups in what is left and in the ring's share", () => {
    expect(railCredits({ status: {}, allowance: 1000, used: 560, balance: 440, topupBalance: 0 })).toEqual({ left: 440, percent: 44, label: undefined, href: BILLING_HREF })
    expect(railCredits({ status: {}, allowance: 1000, used: 1000, balance: 500, topupBalance: 500 }).percent).toBeCloseTo(33.33)
  })

  it("says the account is over plan, calmly, when the plan is used up but credits aren't enforced", () => {
    // Hadley's real status: used is capped at the allowance, so the extra isn't known without a backend figure.
    expect(railCredits({ status: { used: 10000, allowance: 10000, balance: 0, enforced: false, out: true }, allowance: 10000, used: 10000, balance: 0 }).label).toBe("Over plan · extra use this month is counted")
    expect(railCredits({ status: { overage: 3249.4 }, allowance: 10000, used: 10000, balance: 0 }).label).toBe("Over plan · 3,249 extra credits this month")
    expect(railCredits({ status: {}, allowance: 1000, used: 1240, balance: 0 }).label).toBe("Over plan · 240 extra credits this month")
    expect(railCredits({ status: {}, allowance: 1000, used: 1000, balance: 0 }).label).not.toMatch(/used up|replies still/)
  })

  it("links the ring to billing", () => {
    expect(railCredits({ status: {}, allowance: 1000, used: 0, balance: 1000 }).href).toBe("/settings?section=plan")
  })

  it("says top-ups are being used once the plan's allowance is spent", () => {
    expect(railCredits({ status: {}, allowance: 1000, used: 1000, balance: 300, topupBalance: 300, remainingAllowance: 0 }).label).toBe("Using top-up credits · 300 left")
    // Plan credits still left: the plain "N credits left" is right.
    expect(railCredits({ status: {}, allowance: 1000, used: 900, balance: 400, topupBalance: 300, remainingAllowance: 100 }).label).toBeUndefined()
  })

  it("says replies are paused when nothing is left and credits are enforced", () => {
    expect(railCredits({ status: {}, allowance: 1000, used: 1000, balance: 0, enforced: true }).label).toBe("Out of credits · top up to keep using AI")
  })

  it("has no ring without a plan allowance", () => {
    expect(railCredits({ status: null, allowance: 1000 })).toBeNull()
    expect(railCredits({ status: {}, allowance: 0 })).toBeNull()
  })
})

describe("overPlanCredits", () => {
  it("reads whichever overage field the backend sends", () => {
    expect(overPlanCredits({ overage: 12 })).toBe(12)
    expect(overPlanCredits({ over_plan: 7 })).toBe(7)
    expect(overPlanCredits({ extra_used: 1 })).toBe(1)
  })
  it("falls back to used past the allowance, else unknown", () => {
    expect(overPlanCredits({}, { allowance: 100, used: 130 })).toBe(30)
    expect(overPlanCredits({}, { allowance: 100, used: 100 })).toBeNull()
    expect(overPlanCredits(null)).toBeNull()
  })
})

describe("creditsState", () => {
  it("is over, not out, when nothing is left and credits aren't enforced", () => {
    expect(creditsState({ status: {}, allowance: 100, used: 100, balance: 0, enforced: false }).state).toBe("over")
    expect(creditsState({ status: { extra_used: 1 }, allowance: 100, used: 100, balance: 0 }).label).toBe("Over plan · 1 extra credit this month")
  })
  it("is out when enforced, topup while top-ups pay, and nothing while plan credits are left", () => {
    expect(creditsState({ status: {}, allowance: 100, used: 100, balance: 0, enforced: true }).short).toBe("Out of credits")
    expect(creditsState({ status: {}, allowance: 100, used: 100, balance: 30, topupBalance: 30, remainingAllowance: 0 }).state).toBe("topup")
    expect(creditsState({ status: {}, allowance: 100, used: 10, balance: 90 })).toBeNull()
    expect(creditsState({ status: null })).toBeNull()
  })
})

const NOV_30 = new Date("2026-11-30T00:00:00Z")

// QA round 4, F6: /api/credits/status said current_period_end 2026-10-04 on 30 Nov.
describe("a billing period end already past", () => {
  const stale = { subscribed: true, current_period_end: "2026-10-04T00:00:00Z" }
  it("is hidden rather than shown as the next bill", () => {
    expect(periodEnd(stale, NOV_30)).toBeNull()
    expect(periodLine(stale, NOV_30)).toBe("Billed monthly")
    expect(periodLine({ ...stale, cancel_at_period_end: true }, NOV_30)).toBe("Billed monthly")
  })
  it("a future one still shows", () => {
    expect(periodEnd({ current_period_end: "2026-12-04T00:00:00Z" }, NOV_30)).toBe("2026-12-04T00:00:00Z")
    expect(periodEnd({ current_period_end: "not a date" }, NOV_30)).toBeNull()
    expect(periodEnd({}, NOV_30)).toBeNull()
  })
})
