"use client"

// Refreshing a client's Meta and GoHighLevel data: start one, then ask the server every 5 seconds
// until it is done. "partial" counts as done: the scheduler retries the failed steps on its own.

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { apiRequest } from "@/lib/api"
import { startRefresh } from "@/lib/client-integrations-api"

const WORDS = { meta: "Meta", ghl: "GHL" }

/**
 * @param {{id: string}|null} group
 * @param {() => void} [onDone] called when a refresh finishes with fresh data
 * @returns {{status: {meta: string, ghl: string}, progress: object|null, errors: {meta: string|null, ghl: string|null}, start: (which: "meta"|"ghl") => Promise<void>, markRunning: (which: "meta"|"ghl") => void}}
 */
export function useRefresh(group, onDone) {
  const [status, setStatus] = useState({ meta: "idle", ghl: "idle" })
  const [progress, setProgress] = useState(null)
  const [errors, setErrors] = useState({ meta: null, ghl: null })
  const running = status.meta === "running" || status.ghl === "running"
  const groupId = group?.id

  useEffect(() => {
    if (!running || !groupId) return undefined
    const timer = setInterval(async () => {
      try {
        const res = await apiRequest(`/api/client-groups/${groupId}/refresh-status`)
        if (!res.ok) return
        const data = await res.json()
        if (data.meta_refresh_progress) setProgress(data.meta_refresh_progress)
        setErrors({ meta: data.meta_refresh_error || null, ghl: data.ghl_refresh_error || null })
        setStatus((prev) => {
          const next = { meta: data.meta_refresh_status || "idle", ghl: data.ghl_refresh_status || "idle" }
          for (const which of ["meta", "ghl"]) {
            if (prev[which] !== "running" || next[which] === "running") continue
            if (next[which] === "complete") { toast.success(`${WORDS[which]} data refresh complete`); onDone?.() }
            else if (next[which] === "partial") { toast.info(`${WORDS[which]} refresh partially complete — retrying failed steps automatically`); onDone?.() }
            else if (next[which] === "error" || next[which] === "failed") toast.error(data[`${which}_refresh_error`] || `${WORDS[which]} data refresh failed`)
            if (which === "meta") setProgress(null)
          }
          return next
        })
      } catch {
        // try again on the next tick
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [running, groupId, onDone])

  const markRunning = useCallback((which) => setStatus((prev) => ({ ...prev, [which]: "running" })), [])

  const start = useCallback(async (which) => {
    try {
      await startRefresh(groupId, which)
      markRunning(which)
      toast.info(`${WORDS[which]} refresh started — this may take a few minutes`)
    } catch (e) {
      toast.error(e?.message || "Failed to start refresh")
    }
  }, [groupId, markRunning])

  return { status, progress, errors, start, markRunning }
}
