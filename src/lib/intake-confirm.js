// The Confirm step's bookkeeping, ported from the design build: which of the 20 settings were found,
// which the agency still has to answer, which are optional, and how each one reads in a row.
// The settings themselves come from the backend (GET /api/intake/schema, services/intake_schema.py).

import { apiRequest } from "@/lib/api"
import { INTAKE_CURRENCIES } from "@/lib/intake"

let schemaPromise = null
export function fetchIntakeSchema() {
  if (!schemaPromise) {
    schemaPromise = apiRequest("/api/intake/schema")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("schema"))))
      .catch((e) => {
        schemaPromise = null
        throw e
      })
  }
  return schemaPromise
}

/** Settings whose answers live in their own part of the intake, and the name each row shows. */
export const SECTION_LABELS = {
  client_roster: "Clients",
  crm_mapping: "Funnel definitions",
  scheduled_reports: "Reporting",
  cadence_and_autonomy: "Media Buying Agent",
}
export const AUTO_APPLY = "Auto-apply small changes"
export const AUTONOMY = ["Suggest only", "Ask before changes", AUTO_APPLY]
export const MAX_CHANGE_NEEDED = "Set the biggest budget change Birdy can make without asking."
export const HEADACHE_NEEDED = "Just pick your #1 headache so we know where to start."

const CALL_TOOL_LABEL = { hotprospector: "Hot Prospector", ghl_calls: "GoHighLevel calling", none: "No calling" }
export const callToolLabel = (v) => CALL_TOOL_LABEL[v] || ""

export const symbolOf = (code) => INTAKE_CURRENCIES.find((c) => c.value === code)?.label.split(" ")[1] || "£"

export function hasValue(v) {
  if (v == null || v === "") return false
  if (Array.isArray(v)) return v.some((x) => (x && typeof x === "object" ? Object.values(x).some(hasValue) : hasValue(x)))
  if (typeof v === "object") return Object.values(v).some(hasValue)
  return true
}

const filled = (value) => Object.entries(value || {}).some(([k, v]) => k !== "use_birdy_defaults" && hasValue(v))

/** A setting with Birdy defaults (ad decision rules) is on defaults until the agency sets its own. */
export function onDefaults(setting, value = {}) {
  if (!setting.defaults) return false
  if (value.use_birdy_defaults === true) return true
  return value.use_birdy_defaults !== false && !filled(value)
}

export const completeClient = (r) => Boolean(r.name?.trim() && r.ghl_sub_account?.trim() && r.meta_ad_account?.trim())

/** True when the agency shared something that looks like their client list. */
export function hasTracker(intake) {
  return (intake.sources || []).some(
    (s) => s.section === "docs" && /track|client|roster|account/i.test(`${s.label || ""} ${s.name || ""} ${s.url || ""}`),
  )
}

const blankItem = () => ({ status: "missing", value: {}, source: [], confidence: 0, answered_by: "ai" })
const clientItem = (value, complete = true) => ({
  status: hasValue(value) ? (complete ? "found" : "partial") : "missing",
  value: hasValue(value) ? value : {},
  source: [],
  confidence: hasValue(value) ? 1 : 0,
  answered_by: "client",
})

/** Every setting's item, with the parts the agency answered elsewhere folded in. */
export function itemsView(intake, settings) {
  const items = {}
  for (const s of settings) items[s.key] = { ...blankItem(), ...(intake.items?.[s.key] || {}) }
  const b = intake.basics || {}
  const basicsDone = Boolean(b.agency_name && b.contact_name && b.contact_email && b.timezone && b.currency)
  const aiBasics = items.agency_basics.value || {}
  items.agency_basics = clientItem(
    { ...aiBasics, agency_name: b.agency_name, website: b.website, contact_name: b.contact_name, contact_email: b.contact_email, timezone: b.timezone, currency: b.currency },
    basicsDone,
  )
  if (intake.integrations?.call_tool) items.calling_tool = clientItem({ tool: callToolLabel(intake.integrations.call_tool) })
  const rows = (intake.clients?.rows || []).filter((r) => r.name?.trim())
  if (rows.length) items.client_roster = { ...items.client_roster, status: "found", answered_by: rows.every((r) => r.from_ai) ? "ai" : "client", value: { ...items.client_roster.value, clients: rows.length }, confidence: 1 }
  if (hasValue(intake.funnel)) items.crm_mapping = { ...items.crm_mapping, status: "found", answered_by: "client", confidence: 1, value: { ...items.crm_mapping.value, ...intake.funnel } }
  if (hasValue(intake.reporting)) items.scheduled_reports = { ...items.scheduled_reports, status: "found", answered_by: "client", confidence: 1, value: { ...items.scheduled_reports.value, ...intake.reporting } }
  if (intake.agent?.autonomy) items.cadence_and_autonomy = { ...items.cadence_and_autonomy, status: "found", answered_by: "client", confidence: 1, value: { ...items.cadence_and_autonomy.value, autonomy: intake.agent.autonomy } }
  return items
}

const callingOff = (items, noCalling) => noCalling.includes(items.calling_tool?.value?.tool)

/** found / needed / optional, as the design counts them. */
export function tally(intake, schema) {
  const items = itemsView(intake, schema.settings)
  const live = schema.settings.filter((s) => !(s.conditional && callingOff(items, schema.no_calling)))
  const tracker = hasTracker(intake)
  const clients = intake.clients || {}
  const agent = intake.agent || {}
  const found = []
  const needed = []
  const optional = []
  for (const s of live) {
    const item = items[s.key]
    const answered = item.status !== "missing" && hasValue(item.value)
    if (
      (s.key === "client_roster" && !(tracker || clients.map_on_kickoff || (clients.rows || []).some(completeClient))) ||
      (s.key === "top_headache" && !hasValue(item.value)) ||
      (s.key === "cadence_and_autonomy" && agent.autonomy === AUTO_APPLY && (agent.max_budget_change == null || agent.max_budget_change === ""))
    ) needed.push(s.key)
    else if (answered || onDefaults(s, item.value)) found.push(s.key)
    else optional.push(s.key)
  }
  return { items, live, total: live.length, found, needed, optional, tracker }
}

export function tallyLine(t) {
  const opt = t.optional.length ? ` · ${t.optional.length} optional` : ""
  return t.needed.length
    ? `${t.found.length} of ${t.total} settings found · ${t.needed.length} left to answer${opt}`
    : `${t.found.length} of ${t.total} settings found · Ready to finish${opt}`
}

/** The status pill on a review row. */
export function pillOf(setting, item) {
  const byClient = item.answered_by !== "ai"
  if (onDefaults(setting, item.value) && !byClient) return { tone: "neutral", label: "Default" }
  if (item.status === "missing" || !hasValue(item.value)) return { tone: "neutral", label: "Optional" }
  if (byClient) return { tone: "success", label: "Confirmed" }
  if (item.status === "partial" || item.confidence < 0.6) return { tone: "warning", label: "Needs review" }
  return { tone: "accent", label: "From your docs" }
}

const money = (sym, n) => `${sym}${Number(n).toLocaleString("en-GB")}`

/** One line saying what a setting is set to. */
export function describe(setting, item, intake) {
  const sym = symbolOf(intake.basics?.currency)
  const v = item.value || {}
  if (onDefaults(setting, v)) return "Birdy's standard rules"
  switch (setting.key) {
    case "client_roster": {
      const rows = (intake.clients?.rows || []).filter((r) => r.name?.trim())
      if (rows.length) return `${rows.length} client${rows.length === 1 ? "" : "s"} · ${rows.map((r) => r.name).join(", ")}`
      if (hasTracker(intake)) return "From your client tracker"
      return intake.clients?.map_on_kickoff ? "Mapping on the kickoff call" : ""
    }
    case "crm_mapping": {
      const f = intake.funnel || {}
      const stages = [f.lead, f.booked_call, f.showed, f.closed].filter(Boolean).join(" → ")
      const own = [f.pipeline, stages].filter(Boolean).join(" · ")
      if (own) return own
      break
    }
    case "scheduled_reports": {
      const r = intake.reporting || {}
      const when = [r.frequency ? r.frequency + (r.frequency === "Weekly" && r.day ? `, ${r.day}` : "") : "", r.time ? `at ${r.time}` : ""].filter(Boolean).join(" ")
      const own = [when, r.audience].filter(Boolean).join(" · ")
      if (own) return own
      break
    }
    case "cadence_and_autonomy": {
      const a = intake.agent || {}
      if (a.autonomy) return [a.autonomy, a.autonomy === AUTO_APPLY && a.max_budget_change != null && a.max_budget_change !== "" ? `up to ${a.max_budget_change}%` : ""].filter(Boolean).join(" · ")
      break
    }
    case "monthly_revenue_goal":
      if (typeof v.amount === "number") return `${money(sym, v.amount)} a month`
      break
    default:
  }
  const parts = []
  for (const f of setting.fields) {
    const x = v[f.key]
    if (!hasValue(x)) continue
    if (f.type === "toggle") x === true && parts.push(f.label)
    else if (f.type === "number" && typeof x === "number") {
      const isMoney = f.money && !(setting.key === "performance_zones" && v.north_star === "ROAS")
      parts.push(`${f.label}: ${isMoney ? money(sym, x) : x}`)
    } else if (f.type === "rows" && Array.isArray(x)) {
      const rows = x.map((r) => f.columns.map((c) => r?.[c.key]).filter(Boolean).join(" – ")).filter(Boolean)
      if (rows.length) parts.push(rows.join("; "))
    } else if (Array.isArray(x)) parts.push(x.join(", "))
    else parts.push(String(x))
  }
  if (hasValue(v.other)) parts.push(String(v.other))
  return parts.join(" · ")
}

/** An answer the agency gave on the Confirm step. */
export const clientAnswer = (value) => ({ status: hasValue(value) ? "found" : "missing", value, source: [], confidence: 1, answered_by: "client" })

export const blankClient = (currency, callTool) => ({
  id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}`,
  name: "",
  ghl_sub_account: "",
  meta_ad_account: "",
  status: "active",
  currency,
  call_tool: callTool,
  monthly_ad_budget: null,
  targets: {},
})

export const TARGETS = [
  ["cpl", "CPL", true],
  ["cpa", "CPA", true],
  ["monthly_wins", "Monthly wins", false],
  ["monthly_revenue", "Monthly revenue", true],
  ["close_rate", "Close rate (%)", false],
  ["aov", "AOV", true],
]
export const REPORT_PARTS = ["Spend", "Leads", "CPL", "Booked calls", "Closes", "Revenue / ROAS", "Top ads"]
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
