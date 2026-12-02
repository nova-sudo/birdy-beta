import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

const push = vi.fn()
const route = { search: "" }
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dashboard/integrations", useSearchParams: () => new URLSearchParams(route.search) }))
vi.mock("@/components/agency/use-suggestions", () => ({ useSuggestionCount: () => 0 }))
vi.mock("next/image", () => ({ default: () => null }))
vi.mock("@/lib/proposals-api", () => ({ usePendingProposals: () => ({ proposals: [] }) }))
const groups = vi.hoisted(() => ({ loading: false, list: null }))
const refresh = vi.hoisted(() => ({ status: { meta: "idle", ghl: "idle" }, progress: null, errors: { meta: null, ghl: null }, start: vi.fn(), markRunning: vi.fn() }))
const AURA = { id: "g0", name: "Aura", client_status: "Active", meta_ad_account_id: "act_1", meta_scope: { mode: "all", unassigned: [] }, facebook: { currency: "GBP" } }
groups.list = [AURA]
vi.mock("@/lib/useClientGroups", () => ({ useClientGroups: () => ({ loading: groups.loading, invalidate: vi.fn(), clientGroups: groups.list }) }))
vi.mock("@/components/agency/integrations/use-refresh", () => ({ useRefresh: () => refresh }))
vi.mock("@/components/agency/integrations/campaigns-card", () => ({ CampaignsCard: ({ onSaved }) => <button onClick={() => onSaved({})}>save-campaigns</button> }))

import { IntegrationsTab } from "../integrations-tab"

describe("the Integrations page", () => {
  it("shows status, campaigns and the connections for the client in the address", () => {
    route.search = "client=g0"
    render(<IntegrationsTab />)
    expect(screen.getByRole("heading", { name: "Status" })).toBeInTheDocument()
    expect(screen.getByText("save-campaigns")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Integrations" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Meta Ads" })).toBeInTheDocument()
    expect(screen.getByRole("switch", { name: "Client is active" })).toBeChecked()
  })

  it("asks for a client when none is picked, and shows no cards", () => {
    route.search = ""
    render(<IntegrationsTab />)
    expect(screen.getByText("Pick a client")).toBeInTheDocument()
    expect(screen.queryByRole("switch")).toBeNull()
  })

  it("names itself on the More button", () => {
    route.search = "client=g0"
    render(<IntegrationsTab />)
    expect(screen.getByRole("button", { name: "Integrations" })).toHaveAttribute("data-pill-current")
  })

  it("keeps the cards on screen while the client list reloads", () => {
    route.search = "client=g0"
    groups.list = [AURA]
    const { rerender } = render(<IntegrationsTab />)
    groups.list = []
    groups.loading = true
    rerender(<IntegrationsTab />)
    expect(screen.getByRole("switch", { name: "Client is active" })).toBeInTheDocument()
    groups.loading = false
    groups.list = [AURA]
  })

  it("follows the Meta refresh a campaign save starts", async () => {
    route.search = "client=g0"
    render(<IntegrationsTab />)
    await userEvent.click(screen.getByText("save-campaigns"))
    expect(refresh.markRunning).toHaveBeenCalledWith("meta")
  })
})
