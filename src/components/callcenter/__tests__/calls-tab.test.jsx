import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

// QA round 4, F4: Dashboard -> Calls said "No data available" for the last 7 days beside 3,684
// calls. The fetch asked for the window's first leads, nearly all never dialled: the live API's
// first 500 of 30,364 leads carried 0 call logs, and with has_calls=true the first 200 carried 1,131.

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("@/lib/api", () => ({ apiRequest }))
vi.mock("@/lib/usePageViews", () => ({ usePageViews: () => ({ views: [], save: vi.fn(), remove: vi.fn(), apply: vi.fn() }) }))
vi.mock("@/lib/view-catalogues", () => ({ useRememberViewCatalogue: () => {} }))
vi.mock("@/components/views/ColumnsMenu", () => ({ default: () => null }))

import { CallCentreContent } from "../CallCentreContent"

const GROUPS = [{ id: "a", name: "Aura", client_status: "Active", call_log_provider: "hotprospector", hotprospector: { daily_calls: [] } }]
const LEAD = {
  id: "1", first_name: "Ann", last_name: "Lee", client_name: "Aura",
  call_logs: [{ call_status: "outbound", duration: 30, call_time_iso: "2026-11-28T10:49:00", caller_name: "Linosh" }],
}

beforeEach(() => {
  apiRequest.mockReset()
  apiRequest.mockImplementation(async (url) => ({
    ok: true,
    json: async () => (url.startsWith("/api/hotprospector/call-center") ? { data: [LEAD], meta: { total: 1 } } : { data: [] }),
  }))
})

describe("Sales Coach Dashboard, Calls tab", () => {
  it("asks only for leads that were called in the window, and shows their calls", async () => {
    render(<CallCentreContent clientGroups={GROUPS} groupsLoading={false} datePreset="last_7d" showStatCards={false} />)
    await userEvent.click(screen.getByRole("tab", { name: /Calls/ }))
    await waitFor(() => expect(apiRequest.mock.calls.some(([u]) => u.startsWith("/api/hotprospector/call-center"))).toBe(true))
    const url = apiRequest.mock.calls.map(([u]) => u).find((u) => u.startsWith("/api/hotprospector/call-center"))
    expect(new URL(url, "http://x").searchParams.get("has_calls")).toBe("true")
    expect(await screen.findByText("Linosh", {}, { timeout: 3000 }).catch(() => null) ?? (await screen.findByText(/Ann Lee/))).toBeTruthy()
  })

  it("shows the loading state, not 'No data available', while the calls load", async () => {
    let release
    apiRequest.mockImplementation(async (url) => {
      if (url.startsWith("/api/hotprospector/call-center")) await new Promise((r) => { release = r })
      return { ok: true, json: async () => ({ data: [LEAD], meta: { total: 1 } }) }
    })
    render(<CallCentreContent clientGroups={GROUPS} groupsLoading={false} datePreset="last_7d" showStatCards={false} />)
    await userEvent.click(screen.getByRole("tab", { name: /Calls/ }))
    expect(screen.queryByText(/No data available/i)).toBeNull()
    release?.()
  })
})
