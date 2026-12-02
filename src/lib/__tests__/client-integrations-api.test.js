import { describe, it, expect, vi, beforeEach } from "vitest"

const apiRequest = vi.fn()
vi.mock("@/lib/api", () => ({ apiRequest: (...a) => apiRequest(...a) }))

import { setClientStatus, saveMetaCampaigns, startRefresh } from "../client-integrations-api"

const reply = (ok, body = {}) => ({ ok, json: async () => body })

describe("client integrations api", () => {
  beforeEach(() => apiRequest.mockReset())

  it("sends the new status to the client's status endpoint", async () => {
    apiRequest.mockResolvedValue(reply(true))
    await setClientStatus("g1", "Inactive")
    expect(apiRequest).toHaveBeenCalledWith("/api/client-groups/g1/client-status", {
      method: "PATCH",
      body: JSON.stringify({ client_status: "Inactive" }),
    })
  })

  it("rejects when the status save is refused", async () => {
    apiRequest.mockResolvedValue(reply(false))
    await expect(setClientStatus("g1", "Inactive")).rejects.toThrow("Failed to update status")
  })

  it("saves campaigns and returns the server body", async () => {
    apiRequest.mockResolvedValue(reply(true, { converted: [{ name: "Other" }] }))
    await expect(saveMetaCampaigns("g1", ["c1"])).resolves.toEqual({ converted: [{ name: "Other" }] })
    expect(apiRequest).toHaveBeenCalledWith("/api/client-groups/g1/meta-campaigns", {
      method: "PATCH",
      body: JSON.stringify({ campaign_ids: ["c1"] }),
    })
  })

  it("rejects with the server's detail when campaigns can't save", async () => {
    apiRequest.mockResolvedValue(reply(false, { detail: "Account is shared" }))
    await expect(saveMetaCampaigns("g1", [])).rejects.toThrow("Account is shared")
  })

  it("starts a refresh and rejects with the server's detail", async () => {
    apiRequest.mockResolvedValueOnce(reply(true))
    await startRefresh("g1", "meta")
    expect(apiRequest).toHaveBeenCalledWith("/api/client-groups/g1/refresh/meta", { method: "POST" })
    apiRequest.mockResolvedValueOnce(reply(false, { detail: "Already running" }))
    await expect(startRefresh("g1", "ghl")).rejects.toThrow("Already running")
  })
})
