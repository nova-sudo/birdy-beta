// lib/useCustomMetricDefs.js
// The account's custom metrics, shaped as table columns, for the tables that
// offer them (Clients, Leads, Marketing).
//
// Each page fetched them on mount and added their columns when they came back,
// so a saved view's custom columns popped in a moment after the rest. The last
// answer is now kept for the session and in the browser (lib/views-storage):
// a table opens with its custom columns, and `loaded` says when a page may
// draw rows without them still to come. The fetch still runs each mount.

import { useEffect, useLayoutEffect, useState } from "react"
import { apiRequest } from "@/lib/api"
import { readStoredViews, storeViews } from "@/lib/views-storage"

const STORE = "custom-metrics"
let memory = null

/** Test hook: forget the metrics held in memory. */
export function clearCustomMetricDefs() {
  memory = null
}

function toColumn(m) {
  return {
    id: m.id, name: m.name, description: m.description || "",
    source: "Custom Formula", dashboard: (m.dashboards || []).join(", "),
    dashboards: m.dashboards || [], formula: m.formula_display || "",
    formulaParts: m.formula_parts || [], formatType: m.format_type || "integer",
    displayOnDashboard: true, category: "custom", enabled: true,
  }
}

export function useCustomMetricDefs() {
  const [metrics, setMetrics] = useState(memory ?? [])
  const [loaded, setLoaded] = useState(memory !== null)

  // Before paint, and not during render: the server has no storage.
  useLayoutEffect(() => {
    if (memory !== null) return
    const stored = readStoredViews(STORE)
    if (Array.isArray(stored)) {
      memory = stored
      setMetrics(stored)
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    apiRequest("/api/custom-metrics")
      .then(async (res) => {
        if (!res.ok) return
        const data = await res.json()
        const next = (data.custom_metrics || []).map(toColumn)
        memory = next
        storeViews(STORE, next)
        if (!cancelled) setMetrics((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      })
      .catch(() => {})
      // A failed load settles it too: the table draws without custom columns
      // rather than waiting for ever.
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [])

  return { metrics, loaded }
}
