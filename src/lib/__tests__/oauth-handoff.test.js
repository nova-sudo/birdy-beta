/**
 * Finding 15: the OAuth return path must only ever send the browser somewhere
 * on this origin, whether proxy.js reads it from the cookie or the settings
 * page reads it from sessionStorage.
 */
import { describe, it, expect, beforeEach } from "vitest"
import {
  HANDOFF_COOKIE,
  HANDOFF_KEY,
  isSafeHandoffPath,
  peekOAuthHandoff,
  safeHandoffPath,
  setOAuthHandoff,
  takeOAuthHandoff,
} from "@/lib/oauth-handoff"
import { proxy } from "@/proxy"

const OFF_ORIGIN = ["/\\evil.com", "/\\/evil.com", "//evil.com", "https://evil.com", "/\t/evil.com", "/..//evil.com", "javascript:alert(1)"]

function callbackWith(handoffCookie, search = "?tab=integrations&status=success&integration=facebook") {
  return {
    nextUrl: { pathname: "/settings", search },
    url: `https://app.example.com/settings${search}`,
    cookies: {
      get: (name) => (name === HANDOFF_COOKIE && handoffCookie !== undefined ? { value: handoffCookie } : undefined),
    },
  }
}

const locationOf = (response) => response?.headers?.get?.("location") ?? null

describe("safeHandoffPath / isSafeHandoffPath", () => {
  it("keeps the wizard's own return path", () => {
    expect(safeHandoffPath("/welcome")).toBe("/welcome")
    expect(safeHandoffPath("/welcome?step=connect")).toBe("/welcome?step=connect")
    expect(isSafeHandoffPath("/welcome")).toBe(true)
  })

  it.each(OFF_ORIGIN)("refuses %s", (path) => {
    expect(safeHandoffPath(path)).toBeNull()
    expect(isSafeHandoffPath(path)).toBe(false)
  })
})

describe("the sessionStorage copy", () => {
  beforeEach(() => {
    sessionStorage.clear()
    document.cookie = `${HANDOFF_COOKIE}=; path=/; max-age=0`
  })

  it("hands back a path the app stored", () => {
    setOAuthHandoff("/welcome")
    expect(peekOAuthHandoff()).toBe("/welcome")
    expect(takeOAuthHandoff()).toBe("/welcome")
    expect(peekOAuthHandoff()).toBeNull()
  })

  it.each(OFF_ORIGIN)("never hands back a planted %s", (path) => {
    sessionStorage.setItem(HANDOFF_KEY, path)
    expect(peekOAuthHandoff()).toBeNull()
    expect(takeOAuthHandoff()).toBeNull()
    // ...and it is still cleared, so it cannot linger for a later callback.
    expect(sessionStorage.getItem(HANDOFF_KEY)).toBeNull()
  })
})

describe("proxy.js on an integration callback", () => {
  it("sends the callback straight back to the wizard and consumes the cookie", () => {
    const response = proxy(callbackWith(encodeURIComponent("/welcome")))
    expect(locationOf(response)).toBe("https://app.example.com/welcome")
    expect(response.cookies.get(HANDOFF_COOKIE)?.value).toBe("")
  })

  it.each(OFF_ORIGIN)("does not redirect to a cookie saying %s", (path) => {
    const location = locationOf(proxy(callbackWith(encodeURIComponent(path))))
    if (location) expect(new URL(location).origin).toBe("https://app.example.com")
    expect(location ?? "").not.toContain("evil.com")
  })

  it("the reported case: /\\evil.com no longer resolves to https://evil.com/", () => {
    // Before the fix, isSafeHandoffPath("/\\evil.com") was true and
    // new URL("/\\evil.com", request.url) is https://evil.com/.
    expect(new URL("/\\evil.com", "https://app.example.com").origin).toBe("https://evil.com")
    expect(locationOf(proxy(callbackWith(encodeURIComponent("/\\evil.com"))))).toBeNull()
  })

  it("survives a malformed cookie instead of throwing", () => {
    expect(() => proxy(callbackWith("%E0%A4%A"))).not.toThrow()
    expect(locationOf(proxy(callbackWith("%E0%A4%A")))).toBeNull()
  })

  it("ignores the cookie when the request is not a callback", () => {
    expect(locationOf(proxy(callbackWith(encodeURIComponent("/welcome"), "")))).toBeNull()
  })
})
