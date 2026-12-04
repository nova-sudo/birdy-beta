import { describe, it, expect, afterEach, vi } from "vitest"
import { evaluateFormula } from "../metrics"

const m = (value) => ({ type: "metric", value })
const op = (value) => ({ type: "operator", value })
const n = (value) => ({ type: "number", value })

describe("evaluateFormula", () => {
  const row = { meta_spend: 200, ghl_contacts: 8, negative: -5, text: "Acme" }

  it("evaluates metric arithmetic with normal precedence", () => {
    expect(evaluateFormula([m("meta_spend"), op("/"), m("ghl_contacts")], row)).toBe(25)
    expect(evaluateFormula([n("2"), op("+"), n("3"), op("*"), n("4")], row)).toBe(14)
    expect(evaluateFormula([n("10"), op("-"), n("4"), op("-"), n("3")], row)).toBe(3)
  })

  it("accepts display glyphs and parentheses", () => {
    expect(evaluateFormula([n("6"), op("×"), n("2"), op("÷"), n("4")], row)).toBe(3)
    expect(evaluateFormula([op("("), n("2"), op("+"), n("3"), op(")"), op("*"), n("4")], row)).toBe(20)
  })

  it("handles negative row values and unary minus", () => {
    expect(evaluateFormula([n("10"), op("-"), m("negative")], row)).toBe(15)
    expect(evaluateFormula([op("-"), n("3"), op("+"), n("5")], row)).toBe(2)
  })

  it("treats missing metrics and empty slots as 0", () => {
    expect(evaluateFormula([m("nope"), op("+"), n("1")], row)).toBe(1)
    expect(evaluateFormula([m(""), op("+"), n("1")], row)).toBe(1)
  })

  it("keeps division by zero as Infinity for callers to sanitise", () => {
    expect(evaluateFormula([n("1"), op("/"), n("0")], row)).toBe(Infinity)
  })

  it("returns 0 for malformed formulas", () => {
    expect(evaluateFormula([n("1"), op("+")], row)).toBe(0)
    expect(evaluateFormula([n("1"), n("2")], row)).toBe(0)
    expect(evaluateFormula([op("("), n("1")], row)).toBe(0)
    expect(evaluateFormula([m("text"), op("+"), n("1")], row)).toBe(0)
  })

  describe("never runs code from a saved formula (finding 12)", () => {
    afterEach(() => {
      delete globalThis.__pwned
      vi.restoreAllMocks()
    })

    const payloads = [
      [n("1"), op("+ (globalThis.__pwned = 1) +"), n("1")],
      [n("1"), op(";globalThis.__pwned=1;"), n("1")],
      [n("1"), op("+"), n("1;globalThis.__pwned=1")],
      [n("(globalThis.__pwned=1)")],
      [{ type: "raw", value: "globalThis.__pwned=1" }],
    ]

    it("treats a non-string metric id as an empty slot", () => {
      const parts = [m("meta_spend"), op("+"), { type: "metric", value: { toString: () => "globalThis.__pwned=1" } }]
      expect(evaluateFormula(parts, row)).toBe(200)
      expect(globalThis.__pwned).toBeUndefined()
    })

    it.each(payloads.map((p, i) => [i, p]))("payload %i evaluates to 0 and does nothing", (_i, parts) => {
      expect(evaluateFormula(parts, row)).toBe(0)
      expect(globalThis.__pwned).toBeUndefined()
    })

    it("does not run code placed in a row value", () => {
      const evil = { ...row, meta_spend: "1;globalThis.__pwned=1" }
      expect(evaluateFormula([m("meta_spend"), op("+"), n("1")], evil)).toBe(0)
      expect(globalThis.__pwned).toBeUndefined()
    })

    it("does not use the Function constructor", () => {
      const spy = vi.spyOn(globalThis, "Function")
      evaluateFormula([m("meta_spend"), op("*"), n("2")], row)
      expect(spy).not.toHaveBeenCalled()
    })
  })
})
