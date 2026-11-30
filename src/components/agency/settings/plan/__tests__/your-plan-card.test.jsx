import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen } from "@testing-library/react"
import "@/components/by/__tests__/jsdom"
import { YourPlanCard } from "../your-plan-card"

// QA round 4, F6: a period end the backend never rolled forward (4 Oct, on 30 Nov) is not shown.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-30T00:00:00Z")) })
afterEach(() => vi.useRealTimers())

const billing = (status) => ({ status, loading: false, loadError: null, busy: false, openingPortal: false, choosePlan: vi.fn(), openPortal: vi.fn(), addExtraSlot: vi.fn(), cancel: vi.fn(), reactivate: vi.fn() })

describe("Your plan card", () => {
  it("hides a past period end instead of showing it as the next bill", () => {
    render(<YourPlanCard billing={billing({ subscribed: true, plan_id: "growth", status: "active", current_period_end: "2026-10-04T00:00:00Z" })} onCompare={vi.fn()} />)
    expect(screen.queryByText(/4 Oct 2026/)).toBeNull()
    expect(screen.getByText("Billed monthly")).toBeInTheDocument()
  })

  it("still shows a real one", () => {
    render(<YourPlanCard billing={billing({ subscribed: true, plan_id: "growth", status: "active", current_period_end: "2026-12-04T00:00:00Z" })} onCompare={vi.fn()} />)
    expect(screen.getByText(/next bill 4 Dec 2026/)).toBeInTheDocument()
  })
})
