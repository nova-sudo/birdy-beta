// lib/column-widths.js
// The column widths a table last drew with real rows, per page and column set.
//
// A table sizes its columns to what is in them. While it loads it holds
// skeleton bars, which are narrower than most figures and names, so the
// columns used to widen the moment the rows landed. The skeleton now starts
// at the widths the same columns had last time, and the rows land into them.

const STORAGE_KEY = "birdy:column-widths"
// Enough for every table in the app; the oldest go first past it.
const MAX_TABLES = 60

let memory = null

function load() {
  if (memory) return memory
  memory = {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === "object") memory = parsed
  } catch {
    // Private windows and blocked storage: widths are only remembered for this visit.
  }
  return memory
}

/** The key for one table: the page it is on and its columns, in order. */
export function columnWidthsKey(pathname, columnIds) {
  return `${pathname || ""}::${columnIds.join("|")}`
}

/** The widths last measured for this table, as {columnId: px}, or null. */
export function readColumnWidths(key) {
  if (typeof window === "undefined") return null
  return load()[key]?.widths ?? null
}

/** Remember this table's widths. Writes only when one changed by more than a pixel. */
export function rememberColumnWidths(key, widths) {
  if (typeof window === "undefined") return
  const all = load()
  const before = all[key]?.widths
  const changed =
    !before ||
    Object.keys(widths).length !== Object.keys(before).length ||
    Object.entries(widths).some(([id, w]) => Math.abs((before[id] ?? 0) - w) > 1)
  if (!changed) return
  all[key] = { widths, at: Date.now() }
  const keys = Object.keys(all)
  if (keys.length > MAX_TABLES) {
    keys
      .sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0))
      .slice(0, keys.length - MAX_TABLES)
      .forEach((k) => delete all[k])
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Storage full or blocked: the widths still hold for this visit.
  }
}

/** Test hook: forget everything held in memory. */
export function resetColumnWidthsMemory() {
  memory = null
}
