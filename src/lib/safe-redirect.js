/**
 * lib/safe-redirect.js
 *
 * Where may the app send a browser when the destination came from outside,
 * such as /login?redirect=…? Only to a path on this app's own origin.
 *
 * A check like `startsWith("/") && !startsWith("//")` is not enough, because
 * browsers are lenient about what counts as "another host":
 *
 *   /\evil.com        a backslash is read as a slash  → //evil.com
 *   /<TAB>/evil.com   tabs and newlines are dropped   → //evil.com
 *   /..//evil.com     dot segments are resolved       → //evil.com
 *
 * So the value is rejected outright if it holds a backslash, whitespace or a
 * control character, then resolved against a placeholder origin the way a
 * browser would, and kept only if it is still on that origin and still not a
 * protocol-relative "//" path once resolved.
 */

const PLACEHOLDER_ORIGIN = "https://birdy.invalid"

// Backslash, whitespace (tab, newline, space…) and ASCII control characters.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\\\s\u0000-\u001F\u007F]/

/**
 * Returns `value` as a same-origin path (pathname + search + hash) when it is
 * one, otherwise `fallback`.
 */
export function safeRedirectPath(value, fallback = "/dashboard") {
  if (typeof value !== "string" || value === "") return fallback
  if (!value.startsWith("/") || value.startsWith("//")) return fallback
  if (UNSAFE_CHARS.test(value)) return fallback

  let url
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN)
  } catch {
    return fallback
  }
  if (url.origin !== PLACEHOLDER_ORIGIN) return fallback

  const path = `${url.pathname}${url.search}${url.hash}`
  return path.startsWith("//") ? fallback : path
}
