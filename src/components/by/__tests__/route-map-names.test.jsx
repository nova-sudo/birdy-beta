import { describe, it, expect } from "vitest"
import { render, screen, within } from "@testing-library/react"
import "./jsdom"
import { RouteMap } from ".."

// QA round 4, F5: the route buttons' names read the mascot's glyphs ("? ! z z z Birdy…") and,
// when the summary was the status itself, ", Done Done".

const step = (over) => ({ id: "s1", agent: "birdy", name: "Birdy", kind: "orchestrator", status: "done", summary: "Done", question: null, asked_by: null, tools: [], answer: null, credits: 0, seconds: 0, ...over })

describe("route buttons' accessible names", () => {
  it("carry an explicit aria-label with no mascot glyphs and the status once", () => {
    render(<RouteMap route={{ status: "done", steps: [step(), step({ id: "s2", agent: "sales_coach", name: "Sales Coach", kind: "main", summary: "212 calls checked", asked_by: "s1" })] }} />)
    const [birdy, coach] = within(screen.getByRole("group", { name: "Agents in this reply" })).getAllByRole("button")
    expect(birdy).toHaveAttribute("aria-label", "Birdy, Done")
    expect(birdy).toHaveAccessibleName("Birdy, Done")
    expect(coach).toHaveAccessibleName("Sales Coach, 212 calls checked, Done")
    for (const b of [birdy, coach]) expect(b.getAttribute("aria-label")).not.toMatch(/[?!]|z z/)
  })

  it("the mascot is still drawn inside its round frame in Birdy's box", () => {
    render(<RouteMap route={{ status: "done", steps: [step()] }} />)
    const box = screen.getByRole("button", { name: "Birdy, Done" })
    expect(box.querySelector("span.rounded-full[aria-hidden='true'] svg")).not.toBeNull()
  })
})
