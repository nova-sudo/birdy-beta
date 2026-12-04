/**
 * Finding 17: security headers on every route, not only /connect/authorize.
 */
import { describe, it, expect } from "vitest"
import nextConfig, { SECURITY_HEADERS } from "../../../next.config.mjs"

const header = (key) => SECURITY_HEADERS.find((h) => h.key === key)?.value

describe("security headers", () => {
  it("apply to every route", async () => {
    const rules = await nextConfig.headers()
    expect(rules).toEqual([{ source: "/:path*", headers: SECURITY_HEADERS }])
  })

  it("forbid framing, old and new browsers alike", () => {
    expect(header("X-Frame-Options")).toBe("DENY")
    expect(header("Content-Security-Policy")).toContain("frame-ancestors 'none'")
  })

  it("lock base and plugins without restricting what the app loads", () => {
    const csp = header("Content-Security-Policy")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("object-src 'none'")
    // No fetch directives yet: the app loads Meta iframes, Whop and PostHog,
    // which need a nonce-based policy of their own.
    expect(csp).not.toMatch(/(default|script|style|img|connect|frame)-src/)
  })

  it("set the rest of the baseline", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff")
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
    expect(header("Strict-Transport-Security")).toBe("max-age=63072000")
    expect(header("Permissions-Policy")).toContain("camera=()")
    // Copy buttons and Whop's wallet payments must keep working.
    expect(header("Permissions-Policy")).not.toContain("clipboard")
    expect(header("Permissions-Policy")).not.toContain("payment")
  })
})
