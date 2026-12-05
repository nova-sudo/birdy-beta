import { describe, it, expect } from "vitest"
import { safeRedirectPath } from "../safe-redirect"

describe("safeRedirectPath", () => {
  it.each([
    ["/clients/abc", "/clients/abc"],
    ["/clients", "/clients"],
    ["/connect/authorize?request=r1", "/connect/authorize?request=r1"],
    ["/reports?range=7d#top", "/reports?range=7d#top"],
    ["/a/../clients", "/clients"],
    ["/%2F%2Fevil.com", "/%2F%2Fevil.com"],
    // Looks like userinfo, but with a leading slash it is just a path here.
    ["/@evil.com", "/@evil.com"],
  ])("keeps the same-origin path %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected)
  })

  it.each([
    ["absolute URL", "https://evil.com"],
    ["http URL", "http://evil.com/login"],
    ["protocol-relative", "//evil.com"],
    ["protocol-relative with path", "//evil.com/dashboard"],
    ["backslash", "/\\evil.com"],
    ["double backslash", "\\\\evil.com"],
    ["tab before slash", "/\t/evil.com"],
    ["newline before slash", "/\n/evil.com"],
    ["dot segment to //", "/..//evil.com"],
    ["javascript scheme", "javascript:alert(document.domain)"],
    ["data URL", "data:text/html,<script>alert(1)</script>"],
    ["relative path", "clients"],
    ["leading space", " /clients"],
  ])("falls back for %s", (_label, input) => {
    expect(safeRedirectPath(input)).toBe("/dashboard")
  })

  it("falls back for anything that is not a string", () => {
    for (const value of [null, undefined, "", 42, {}, ["/clients"]]) {
      expect(safeRedirectPath(value)).toBe("/dashboard")
    }
  })

  it("uses the fallback it is given", () => {
    expect(safeRedirectPath("https://evil.com", "/home")).toBe("/home")
  })

  it("never returns anything a browser would send off-origin", () => {
    const base = "https://app.birdy.example"
    const inputs = ["/x", "//evil.com", "/\\evil.com", "/..//evil.com", "https://evil.com", "/\t/evil.com", "/@evil.com"]
    for (const input of inputs) {
      expect(new URL(safeRedirectPath(input), base).origin).toBe(base)
    }
  })
})
