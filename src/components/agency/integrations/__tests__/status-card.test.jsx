import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

const setClientStatus = vi.fn()
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("@/lib/client-integrations-api", () => ({ setClientStatus: (...a) => setClientStatus(...a) }))
vi.mock("sonner", () => ({ toast }))

import { StatusCard } from "../status-card"

describe("the status card", () => {
  beforeEach(() => { setClientStatus.mockReset(); toast.success.mockReset(); toast.error.mockReset() })

  it("reads a lowercase stored status as active", () => {
    render(<StatusCard group={{ id: "g1", name: "Aura", client_status: "active" }} />)
    expect(screen.getByRole("switch", { name: "Client is active" })).toBeChecked()
  })

  it("marks the client inactive and tells the page", async () => {
    setClientStatus.mockResolvedValue()
    const onChanged = vi.fn()
    render(<StatusCard group={{ id: "g1", name: "Aura", client_status: "Active" }} onChanged={onChanged} />)
    await userEvent.click(screen.getByRole("switch", { name: "Client is active" }))
    expect(setClientStatus).toHaveBeenCalledWith("g1", "Inactive")
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(screen.getByRole("switch", { name: "Client is active" })).not.toBeChecked()
  })

  it("puts the switch back and says so when the save fails", async () => {
    setClientStatus.mockRejectedValue(new Error("Failed to update status"))
    render(<StatusCard group={{ id: "g1", name: "Aura", client_status: "Active" }} />)
    await userEvent.click(screen.getByRole("switch", { name: "Client is active" }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update status"))
    expect(screen.getByRole("switch", { name: "Client is active" })).toBeChecked()
  })
})
