import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import "@/components/by/__tests__/jsdom"

const push = vi.fn()
const route = { search: "" }
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dashboard/integrations", useSearchParams: () => new URLSearchParams(route.search) }))
vi.mock("@/components/agency/use-suggestions", () => ({ useSuggestionCount: () => 0 }))
vi.mock("next/image", () => ({ default: (p) => <img alt={p.alt} /> }))
vi.mock("@/lib/proposals-api", () => ({ usePendingProposals: () => ({ proposals: [] }) }))
vi.mock("@/lib/useClientGroups", () => ({
  useClientGroups: () => ({
    loading: false, invalidate: vi.fn(),
    clientGroups: [{ id: "g0", name: "Aura", client_status: "Active", meta_ad_account_id: "act_1", meta_scope: { mode: "all", unassigned: [] }, facebook: { currency: "GBP" } }],
  }),
}))

import { IntegrationsTab } from "../integrations-tab"

describe("the Integrations page", () => {
  it("shows status, campaigns and the connections for the client in the address", () => {
    route.search = "client=g0"
    render(<IntegrationsTab />)
    expect(screen.getByRole("heading", { name: "Status" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Campaigns" })).toBeInTheDocument()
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
})
