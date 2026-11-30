import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { GuardrailsForm } from "../GuardrailsForm"

describe("GuardrailsForm: Change budgets", () => {
  it("is a working switch, off by default, that saves budgets", async () => {
    const onChange = vi.fn()
    render(<GuardrailsForm permissions={{ ads: true }} guardrails={{ max_budget_change_pct: 30 }} onChange={onChange} />)
    const sw = screen.getByRole("switch", { name: "Change budgets" })
    expect(sw).not.toBeDisabled()
    expect(sw).toHaveAttribute("aria-checked", "false")
    expect(screen.queryByText("Coming later")).toBeNull()
    expect(screen.getByText("Off by default. Only changes you approve, each within 30% per move.")).toBeInTheDocument()
    await userEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith({ permissions: { budgets: true } })
  })

  it("shows it on when the owner turned it on", () => {
    render(<GuardrailsForm permissions={{ budgets: true }} guardrails={{}} onChange={() => {}} />)
    expect(screen.getByRole("switch", { name: "Change budgets" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText(/each within the max budget change per move/)).toBeInTheDocument()
  })
})
