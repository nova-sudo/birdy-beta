// lib/views-storage.js
// The saved table views, kept in the browser between visits.
//
// A table's columns come from the user's saved views, which load from the
// server after the page opens. Until they arrived the table, skeleton and all,
// drew the default columns and then switched, and every column moved. With
// the last answer kept here, a table opens on the saved columns at once; the
// server is still asked, and its answer replaces this one.
//
// Kept per signed-in user, so two accounts on one browser never share columns.

const PREFIX = "birdy:views:"

function userKey() {
  try {
    const user = JSON.parse(window.localStorage.getItem("user") || "null")
    return user?.email || user?.id || "anon"
  } catch {
    return "anon"
  }
}

function readAll() {
  try {
    const raw = window.localStorage.getItem(PREFIX + userKey())
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

/** What was last stored under this name, or null. Client only. */
export function readStoredViews(name) {
  if (typeof window === "undefined") return null
  return readAll()[name] ?? null
}

/** Store the latest answer under this name; null removes it. */
export function storeViews(name, value) {
  if (typeof window === "undefined") return
  const all = readAll()
  if (value == null) delete all[name]
  else all[name] = value
  try {
    window.localStorage.setItem(PREFIX + userKey(), JSON.stringify(all))
  } catch {
    // Storage full or blocked: the table waits for the server, as before.
  }
}
