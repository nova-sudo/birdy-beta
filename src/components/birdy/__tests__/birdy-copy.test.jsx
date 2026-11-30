import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"
import "@/components/by/__tests__/jsdom"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { BirdyAvatar } from "@/components/by"

describe("the mascot is never copied or read out (QA round 3, F7)", () => {
  it("hides its SVG from screen readers and from selection and pointer", () => {
    const { container } = render(<h2>Marketing Guru <BirdyAvatar size={24} /></h2>)
    const svg = container.querySelector("svg.birdy")
    expect(svg).toHaveAttribute("aria-hidden", "true")
    expect(svg.style.userSelect).toBe("none")
    expect(svg.style.pointerEvents).toBe("none")
    expect(svg.closest("span")).toHaveClass("select-none")
    expect(screen.getByRole("heading", { name: "Marketing Guru" })).toBeInTheDocument()
  })

  it("draws its ? ! z z z glyphs as paths, so they are not page text at all (QA round 5, F2)", () => {
    const { container } = render(<h2>Marketing Guru <BirdyAvatar size={24} /></h2>)
    const svg = container.querySelector("svg.birdy")
    expect(svg.querySelectorAll("text, tspan").length).toBe(0)
    for (const part of ["q", "bang", "z1", "z2", "z3"]) {
      expect(svg.querySelector(`path[data-p="${part}"]`)).not.toBeNull()
    }
    // Copy, get_page_text and reader mode read textContent: the heading carries no glyph.
    expect(container.querySelector("h2").textContent.trim()).toBe("Marketing Guru")
  })

  it("keeps its glyphs unselectable in the stylesheet too", () => {
    const css = readFileSync(join(__dirname, "../birdy-animations.css"), "utf8")
    expect(css).toMatch(/\.birdy, \.birdy \*\{[^}]*user-select: none[^}]*pointer-events: none/)
  })
})
