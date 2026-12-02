import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

const apiRequest = vi.fn()
vi.mock("@/lib/api", () => ({ apiRequest: (...a) => apiRequest(...a) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock("sonner", () => ({ toast }))

import { CampaignsCard } from "../campaigns-card"

const ok = (body = {}) => ({ ok: true, status: 200, json: async () => body })
const CAMPAIGNS = [
  { id: "c1", name: "Spring Sale", effective_status: "ACTIVE", claimed_by: null },
  { id: "c2", name: "Brand Awareness", effective_status: "PAUSED", claimed_by: null },
  { id: "c3", name: "Theirs", effective_status: "ACTIVE", claimed_by: { group_id: "g9", name: "Other Co" } },
]
const group = (extra = {}) => ({
  id: "g1", name: "Acme", meta_ad_account_id: "act_123", meta_campaign_ids: ["c1"],
  meta_scope: { mode: "selected", selected: 1, total: 3, shared: false, unassigned: [] }, ...extra,
})

beforeEach(() => {
  apiRequest.mockReset()
  Object.values(toast).forEach((f) => f.mockReset())
  apiRequest.mockImplementation(async (url, opts) => (opts?.method === "PATCH" ? ok({ converted: [] }) : ok({ campaigns: CAMPAIGNS })))
})

describe("the campaigns card", () => {
  it("shows how many campaigns are tracked and offers Edit", () => {
    render(<CampaignsCard group={group()} />)
    expect(screen.getByText("1 of 3")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Edit campaigns" })).toBeInTheDocument()
  })

  it("says Meta is not connected, with nothing to edit", () => {
    render(<CampaignsCard group={group({ meta_ad_account_id: null, meta_scope: null })} />)
    expect(screen.getByText("Meta is not connected")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit campaigns" })).toBeNull()
  })

  it("saves the ticked campaigns and tells the page", async () => {
    const onSaved = vi.fn()
    render(<CampaignsCard group={group()} onSaved={onSaved} />)
    await userEvent.click(screen.getByRole("button", { name: "Edit campaigns" }))
    await userEvent.click(await screen.findByRole("checkbox", { name: /Brand Awareness/ }))
    await userEvent.click(screen.getByRole("button", { name: "Save campaigns" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const patch = apiRequest.mock.calls.find(([, o]) => o?.method === "PATCH")
    expect(patch[0]).toBe("/api/client-groups/g1/meta-campaigns")
    expect(JSON.parse(patch[1].body)).toEqual({ campaign_ids: ["c1", "c2"] })
  })

  it("leaves campaigns another client uses disabled", async () => {
    render(<CampaignsCard group={group()} />)
    await userEvent.click(screen.getByRole("button", { name: "Edit campaigns" }))
    expect(await screen.findByRole("checkbox", { name: /Theirs/ })).toBeDisabled()
    expect(screen.getByText("Used by Other Co")).toBeInTheDocument()
  })

  it("on a shared account hides All campaigns and won't save an empty pick", async () => {
    render(<CampaignsCard group={group({ meta_campaign_ids: ["c1"], meta_scope: { mode: "selected", selected: 1, total: 3, shared: true, unassigned: [] } })} />)
    await userEvent.click(screen.getByRole("button", { name: "Edit campaigns" }))
    await userEvent.click(await screen.findByRole("checkbox", { name: /Spring Sale/ }))
    expect(screen.queryByRole("checkbox", { name: /All campaigns/ })).toBeNull()
    expect(screen.getByRole("button", { name: "Save campaigns" })).toBeDisabled()
  })

  it("offers to assign unassigned campaigns", async () => {
    render(<CampaignsCard group={group({ meta_scope: { mode: "selected", selected: 1, total: 3, shared: false, unassigned: [{ id: "c2", name: "x" }, { id: "c3", name: "y" }] } })} />)
    expect(screen.getByText("2 unassigned campaigns")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Assign" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
  })
})
