import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

const refresh = vi.hoisted(() => ({ status: { meta: "idle", ghl: "idle" }, progress: null, errors: { meta: null, ghl: null }, start: vi.fn(), markRunning: vi.fn() }))
vi.mock("../use-refresh", () => ({ useRefresh: () => refresh }))
vi.mock("sonner", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))
vi.mock("next/image", () => ({ default: (p) => <img alt={p.alt} /> }))

import { ProviderCards } from "../provider-cards"

const group = (extra = {}) => ({
  id: "g1", name: "Acme", ghl_location_id: "loc9", gohighlevel: { name: "Acme Studio" },
  meta_ad_account_id: "act_1", facebook: { name: "Acme Ads", ad_account_id: "act_1", currency: "GBP" },
  hotprospector: { group_id: "hp1" }, hotprospector_group_id: "hp1", ...extra,
})
const card = (name) => screen.getByRole("region", { name })

describe("the integration cards", () => {
  beforeEach(() => { refresh.start.mockReset(); refresh.status = { meta: "idle", ghl: "idle" } })

  it("marks each integration connected from the client's ids", () => {
    render(<ProviderCards group={group({ ghl_location_id: null, hotprospector: {} })} />)
    expect(within(card("GoHighLevel")).getByText("Not connected")).toBeInTheDocument()
    expect(within(card("Meta Ads")).getByText("Connected")).toBeInTheDocument()
    expect(within(card("HotProspector")).getByText("Not connected")).toBeInTheDocument()
    expect(within(card("GoHighLevel")).queryByRole("button")).toBeNull()
  })

  it("shows the account details", () => {
    render(<ProviderCards group={group()} />)
    expect(within(card("Meta Ads")).getByText("GBP")).toBeInTheDocument()
    expect(within(card("GoHighLevel")).getByText("loc9")).toBeInTheDocument()
  })

  it("starts a Meta refresh from its button", async () => {
    render(<ProviderCards group={group()} />)
    await userEvent.click(within(card("Meta Ads")).getByRole("button", { name: /refresh/i }))
    expect(refresh.start).toHaveBeenCalledWith("meta")
  })

  it("disables the button while Meta is refreshing", () => {
    refresh.status = { meta: "running", ghl: "idle" }
    render(<ProviderCards group={group()} />)
    expect(within(card("Meta Ads")).getByRole("button", { name: /Refreshing/ })).toBeDisabled()
  })
})
