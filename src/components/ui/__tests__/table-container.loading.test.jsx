import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, act } from "@testing-library/react"
import StyledTable from "../table-container"
import { columnWidthsKey, readColumnWidths } from "@/lib/column-widths"

// Loading into rows without the columns jumping: no "No data" frame between
// the skeleton and the rows, and a skeleton that holds the widths the columns
// last had with rows in them.

const columns = [
  { key: "name", label: "Name", cell: (v) => v },
  { key: "spend", label: "Spend" },
]
const rows = [
  { id: "a", name: "Aura", spend: "£342.59" },
  { id: "b", name: "Beauty Hub", spend: "£294.65" },
]

const headerOf = (label) => screen.getByText(label).closest("th")

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("StyledTable from loading to rows", () => {
  it("never shows the empty state when the rows arrive a render after loading ends", () => {
    const { rerender, container } = render(<StyledTable columns={columns} data={[]} isLoading />)
    rerender(<StyledTable columns={columns} data={[]} isLoading={false} />)
    // Still the skeleton, not "No data".
    expect(screen.queryByText("No data available")).toBeNull()
    expect(container.querySelectorAll("tbody tr").length).toBeGreaterThan(2)

    rerender(<StyledTable columns={columns} data={rows} isLoading={false} />)
    expect(screen.getByText("Beauty Hub")).toBeInTheDocument()
  })

  it("shows the empty state once a load really comes back with nothing", () => {
    vi.useFakeTimers()
    const { rerender } = render(<StyledTable columns={columns} data={[]} isLoading />)
    rerender(<StyledTable columns={columns} data={[]} isLoading={false} />)
    expect(screen.queryByText("No data available")).toBeNull()
    act(() => vi.advanceTimersByTime(400))
    expect(screen.getByText("No data available")).toBeInTheDocument()
  })

  it("starts the skeleton at the widths the columns last had with rows", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function () {
      return this.dataset?.colId === "spend" ? 212 : 245
    })
    const { rerender } = render(<StyledTable columns={columns} data={rows} />)
    const key = columnWidthsKey(window.location.pathname, ["name", "spend"])
    expect(readColumnWidths(key)).toEqual({ name: 245, spend: 212 })

    rerender(<StyledTable columns={columns} data={rows} isLoading />)
    expect(headerOf("Spend").style.minWidth).toBe("212px")

    rerender(<StyledTable columns={columns} data={rows} />)
    // With rows in, the column sizes to them again.
    expect(headerOf("Spend").style.minWidth).toBe("")
  })

  it("fades the rows in when they replace the skeleton", () => {
    const { rerender, container } = render(<StyledTable columns={columns} data={[]} isLoading />)
    expect(container.querySelector("tbody.rows-in")).toBeNull()
    rerender(<StyledTable columns={columns} data={rows} />)
    expect(container.querySelector("tbody.rows-in")).not.toBeNull()
  })
})
