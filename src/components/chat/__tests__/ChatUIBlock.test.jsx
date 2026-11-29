// A :::ui form never answers on a single click: a choice can cost credits or start an action.
import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ChatUIBlock from "@/components/chat/ChatUIBlock"

const radio = [{ id: "count", type: "radio", label: "How many calls?", options: [{ value: "5", label: "5 calls" }, { value: "10", label: "10 calls" }] }]

describe("ChatUIBlock", () => {
  it("does not send a radio-only form when a choice is clicked", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const onSubmit = vi.fn()
    render(<ChatUIBlock fields={radio} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole("button", { name: /5 calls/ }))
    vi.advanceTimersByTime(1000)
    expect(onSubmit).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it("has no Confirm left once pressed, so a paid analysis can't be sent twice", async () => {
    const onSubmit = vi.fn()
    render(<ChatUIBlock fields={radio} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole("button", { name: /10 calls/ }))
    await userEvent.click(screen.getByRole("button", { name: /Confirm/ }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull()
    expect(screen.getByText("Answered")).toBeInTheDocument()
  })

  it("reads Answered after a reload when the next turn was its answer, and Closed when the chat moved on", () => {
    const { rerender } = render(<ChatUIBlock fields={radio} state="answered" />)
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull()
    expect(screen.getByText("Answered")).toBeInTheDocument()
    rerender(<ChatUIBlock fields={radio} state="closed" />)
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull()
    expect(screen.getByText(/Closed/)).toBeInTheDocument()
  })

  it("sends it with Confirm, which waits for a choice", async () => {
    const onSubmit = vi.fn()
    render(<ChatUIBlock fields={radio} onSubmit={onSubmit} />)
    const confirm = screen.getByRole("button", { name: /Confirm/ })
    expect(confirm).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: /10 calls/ }))
    await userEvent.click(confirm)
    expect(onSubmit).toHaveBeenCalledWith({ count: "10" })
  })

  it("waits for Confirm on a paid choice marked confirm: true, parsed from a :::ui block", async () => {
    const { parseChatUI } = await import("@/lib/chat-ui-parser")
    const { segments } = parseChatUI(':::ui\n[{"id":"call_count","type":"radio","confirm":true,"label":"How many calls should I analyze? (uses credits)","options":[{"value":"5","label":"5 calls"},{"value":"10","label":"10 calls"}]}]\n:::')
    const ui = segments.find((seg) => seg.type === "ui")
    expect(ui?.fields?.[0]).toMatchObject({ type: "radio", confirm: true })
    const onSubmit = vi.fn()
    render(<ChatUIBlock fields={ui.fields} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole("button", { name: /10 calls/ }))
    expect(onSubmit).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: /Confirm/ }))
    expect(onSubmit).toHaveBeenCalledWith({ call_count: "10" })
  })
})
