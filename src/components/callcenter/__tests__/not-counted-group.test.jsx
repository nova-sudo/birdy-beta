import { describe, it, expect, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"

vi.mock("@/lib/api", () => ({ apiRequest: vi.fn() }))
import { NotCountedGroup } from "../CallCentreContent"

describe("the Dashboard's Not counted group", () => {
  it("keeps a no-call-centre client on the page with its reason, folded and muted", async () => {
    render(<NotCountedGroup rows={[
      { id: "lizzie", name: "Lizzie Jayne's Beauty", reason: "No call centre linked", calls: 9, linked: false },
      { id: "beaulea", name: "Beaulea Clinic", reason: "Paused", calls: null, linked: true },
    ]} />)
    const toggle = screen.getByRole("button", { name: /Not counted in these figures/ })
    expect(toggle).toHaveTextContent("2")
    await userEvent.click(toggle)
    const table = screen.getByRole("table")
    const rows = within(table).getAllByRole("row")
    expect(rows[1]).toHaveTextContent("Lizzie Jayne's BeautyNo call centre linked9")
    expect(rows[2]).toHaveTextContent("Beaulea ClinicPaused–")
    // Left aligned, like every table column.
    for (const cell of within(table).getAllByRole("cell")) expect(cell.className).not.toMatch(/text-right/)
  })
})
