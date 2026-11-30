import {
  format,
  subDays,
  startOfWeek,
  startOfMonth,
  endOfMonth,
  startOfQuarter,
  endOfQuarter,
  startOfYear,
  endOfYear,
  subMonths,
  subQuarters,
  subYears,
} from "date-fns"

// ── The account's day, not the browser's ─────────────────────────────────
//
// Every preset window is anchored on "today" in the accounts' own timezone.
// The browser's local date is the wrong anchor: at 00:56 in Athens or Cairo it
// is already tomorrow while the accounts (mostly Europe/London) are still on
// today, so Bird's Eye's "Last 7 days" ran to a part day and disagreed with
// every backend total (QA round 4, F1).
//
// The backend's own "yesterday" is used once a response has carried one
// (registerAccountDates, called by the shared fetcher). Until then, or if it
// never does, the day is worked out in Europe/London. Never the browser's.

/** The timezone the accounts run in when the backend hasn't said. */
export const ACCOUNT_TIMEZONE = "Europe/London"

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000
const dayNumber = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS
const dayString = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)

/** The calendar date ("yyyy-MM-dd") it is in `timeZone` at the instant `now`. */
export function zonedDay(now = new Date(), timeZone = ACCOUNT_TIMEZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

// The backend's yesterday, and London's date when it arrived. Kept as an
// offset so a tab left open past midnight still moves on a day.
let anchor = null

/**
 * Record the account-timezone "yesterday" a backend response carried. Reads
 * the fields defensively: `account_yesterday`, `yesterday`,
 * `window_check.yesterday`, `dates.yesterday`, a date-only `as_of`, or
 * `account_today` / `today` (yesterday is the day before). A value more than a
 * day away from London's is ignored as stale or wrong.
 * @param {object} meta a response's `meta`
 * @returns {string|null} the backend yesterday in use, or null
 */
export function registerAccountDates(meta, now = new Date()) {
  const kept = () => anchor?.yesterday ?? null
  if (!meta || typeof meta !== "object") return kept()
  const day = (v) => (typeof v === "string" && DAY_ONLY.test(v.slice(0, 10)) ? v.slice(0, 10) : null)
  const dateOnly = (v) => (typeof v === "string" && DAY_ONLY.test(v) ? v : null)
  let yesterday =
    day(meta.account_yesterday) ??
    day(meta.yesterday) ??
    day(meta.window_check?.yesterday) ??
    day(meta.dates?.yesterday) ??
    dateOnly(meta.as_of)
  if (!yesterday) {
    const today = day(meta.account_today) ?? day(meta.today) ?? day(meta.window_check?.today)
    if (today) yesterday = dayString(dayNumber(today) - 1)
  }
  if (!yesterday) return kept()
  const london = zonedDay(now)
  if (Math.abs(dayNumber(yesterday) + 1 - dayNumber(london)) > 1) return kept()
  anchor = { yesterday, london }
  return yesterday
}

/** Forget the backend's date (tests). */
export function resetAccountDates() {
  anchor = null
}

/** Today in the accounts' timezone, "yyyy-MM-dd". */
export function accountToday(now = new Date()) {
  const london = zonedDay(now)
  if (!anchor) return london
  return dayString(dayNumber(anchor.yesterday) + 1 + (dayNumber(london) - dayNumber(anchor.london)))
}

/** Yesterday in the accounts' timezone, "yyyy-MM-dd": the last whole day. */
export function accountYesterday(now = new Date()) {
  return dayString(dayNumber(accountToday(now)) - 1)
}

/**
 * The account's today as a local Date at noon, for date-fns arithmetic. Noon
 * keeps a daylight-saving shift from moving it to another day, and formatting
 * it locally gives back the account's date.
 */
export function accountTodayDate(now = new Date()) {
  const iso = accountToday(now)
  return new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12)
}

/** The `n` complete days ending yesterday (today, still filling, is left out). */
function lastCompleteDays(n, today, fmt) {
  return { start_date: fmt(subDays(today, n)), end_date: fmt(subDays(today, 1)) }
}

/**
 * Convert a preset key into { start_date, end_date } strings (yyyy-MM-dd).
 * Returns { start_date: null, end_date: null } for "maximum" (all-time).
 * "this_*" presets run to today; "last_Nd" presets end yesterday. Both are the
 * accounts' days (backend-provided, else Europe/London), never the browser's.
 */
export function presetToDateRange(preset, { now = new Date() } = {}) {
  const today = accountTodayDate(now)
  const fmt = (d) => format(d, "yyyy-MM-dd")

  switch (preset) {
    case "maximum":
      return { start_date: null, end_date: null }
    case "today":
      return { start_date: fmt(today), end_date: fmt(today) }
    case "yesterday": {
      const y = subDays(today, 1)
      return { start_date: fmt(y), end_date: fmt(y) }
    }
    case "this_week_mon_today":
      return {
        start_date: fmt(startOfWeek(today, { weekStartsOn: 1 })),
        end_date: fmt(today),
      }
    // "Last N days" is the N complete days ending yesterday, as Meta and the backend count them.
    case "last_7d":
    case "last_14d":
    case "last_30d":
      return lastCompleteDays(Number(/\d+/.exec(preset)[0]), today, fmt)
    case "this_month":
      return { start_date: fmt(startOfMonth(today)), end_date: fmt(today) }
    case "last_month": {
      const lm = subMonths(today, 1)
      return { start_date: fmt(startOfMonth(lm)), end_date: fmt(endOfMonth(lm)) }
    }
    case "this_quarter":
      return { start_date: fmt(startOfQuarter(today)), end_date: fmt(today) }
    case "last_quarter": {
      const lq = subQuarters(today, 1)
      return { start_date: fmt(startOfQuarter(lq)), end_date: fmt(endOfQuarter(lq)) }
    }
    case "this_year":
      return { start_date: fmt(startOfYear(today)), end_date: fmt(today) }
    case "last_year": {
      const ly = subYears(today, 1)
      return { start_date: fmt(startOfYear(ly)), end_date: fmt(endOfYear(ly)) }
    }
    default:
      return { start_date: null, end_date: null }
  }
}

/**
 * Convert a preset key into { start, end } strings (yyyy-MM-dd).
 * Alternate format used by campaigns page.
 */
export function presetToStartEnd(preset) {
  const { start_date, end_date } = presetToDateRange(preset)
  if (start_date === null) {
    return { start: "2010-01-01", end: accountToday() }
  }
  return { start: start_date, end: end_date }
}
