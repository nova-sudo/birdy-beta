import { describe, it, expect } from "vitest"
import { clientCountLabel } from "../client-switcher"

describe("clientCountLabel", () => {
  it("says what the count counts: every client, and the active ones when they differ", () => {
    expect(clientCountLabel([{ status: "success" }, { status: "danger" }, {}])).toBe("3 clients · 2 active")
    expect(clientCountLabel([{ status: "success" }])).toBe("1 client")
    expect(clientCountLabel([])).toBe("0 clients")
  })
})
