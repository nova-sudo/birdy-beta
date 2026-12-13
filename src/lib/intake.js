// The sign-up intake behind /start (backend: routers/intake.py, services/intake.py).
import { apiRequest } from "@/lib/api"
import { CURRENCIES } from "@/lib/setup-steps"

/** The four screens on the right-hand rail, in order. `hint` is the line under each. */
export const INTAKE_STEPS = [
  { id: "share", label: "Share", hint: "Files, links or notes", done: "Complete" },
  { id: "integrations", label: "Integrations", hint: "No logins needed", done: "Complete" },
  { id: "confirm", label: "Confirm", hint: "Only what's missing", done: "Complete" },
  { id: "done", label: "Done", hint: "Intake received", done: "Complete" },
]

export const INTAKE_STEP_IDS = INTAKE_STEPS.map((s) => s.id)

/** Intake statuses that still belong on /start rather than in setup or the app. */
export const INTAKE_OPEN = ["draft", "submitted"]
export const isIntakeOpen = (status) => INTAKE_OPEN.includes(status)

/** The screen an intake resumes on: Done once submitted, otherwise the saved step. */
export function resumeStep(intake) {
  if (!intake) return "share"
  if (intake.status !== "draft") return "done"
  return INTAKE_STEP_IDS.includes(intake.step) && intake.step !== "done" ? intake.step : "share"
}

/** The currencies on the Share step, as the Lovable design lists them. */
/** A currency's symbol, as the browser writes it ("£", "US$", "AED"). */
export function currencySymbol(code) {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: code }).formatToParts(0).find((p) => p.type === "currency")?.value || code
  } catch {
    return code
  }
}

/** The currencies the account accepts (CURRENCIES, from SUPPORTED_CURRENCIES on the backend). */
export const INTAKE_CURRENCIES = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} ${currencySymbol(c.code)}` }))

/** Every IANA zone the browser knows, falling back to a short list. */
export function timezones() {
  try {
    const all = Intl.supportedValuesOf("timeZone")
    if (all?.length) return all
  } catch { /* older browser */ }
  return ["Europe/London", "Europe/Dublin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Australia/Sydney", "UTC"]
}

export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London"
  } catch {
    return "Europe/London"
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The Share step's required basics: agency name, your name, a valid email, timezone and currency. */
export function basicsComplete(basics = {}) {
  return Boolean(
    basics.agency_name?.trim() &&
    basics.contact_name?.trim() &&
    EMAIL.test(basics.contact_email || "") &&
    basics.timezone &&
    basics.currency,
  )
}

/** Notes count as something to read once they reach 100 characters, as the design asks. */
export const NOTES_MIN = 100

async function json(res) {
  let body = null
  try { body = await res.json() } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(body?.detail || "We couldn't save just now. Please try again.")
    err.code = body?.code
    err.status = res.status
    throw err
  }
  return body
}

export async function fetchIntake() {
  return json(await apiRequest("/api/intake"))
}

export async function patchIntake(patch) {
  return json(await apiRequest("/api/intake", { method: "PATCH", body: JSON.stringify(patch) }))
}

export async function addSource(source) {
  return json(await apiRequest("/api/intake/sources", { method: "POST", body: JSON.stringify(source) }))
}

export async function removeSource(id) {
  return json(await apiRequest(`/api/intake/sources/${encodeURIComponent(id)}`, { method: "DELETE" }))
}
