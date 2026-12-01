// lib/useClientNotes.js
// The hand-written notes on one client, for the history book: load, add, delete.
// Shared by the client page and the client-scoped Bird's Eye, so both read and
// write the same notes the same way.

import { useCallback, useEffect, useState } from "react"
import { apiRequest } from "@/lib/api"

export function useClientNotes(clientId) {
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(!!clientId)

  useEffect(() => {
    if (!clientId) {
      setNotes([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    apiRequest(`/api/client-groups/${clientId}/notes`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!cancelled) setNotes(data.notes || [])
      })
      .catch((err) => console.warn("[client] Could not load notes:", err))
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [clientId])

  const addNote = useCallback(async (body) => {
    try {
      const res = await apiRequest(`/api/client-groups/${clientId}/notes`, {
        method: "POST",
        body: JSON.stringify({ body }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const note = await res.json()
      setNotes((prev) => [note, ...prev])   // newest first, as the API returns them
      return true
    } catch (err) {
      console.error("[client] Could not save note:", err)
      return false
    }
  }, [clientId])

  const deleteNote = useCallback(async (noteId) => {
    try {
      const res = await apiRequest(
        `/api/client-groups/${clientId}/notes/${noteId}`, { method: "DELETE" }
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setNotes((prev) => prev.filter((n) => n.id !== noteId))
      return true
    } catch (err) {
      console.error("[client] Could not delete note:", err)
      return false
    }
  }, [clientId])

  return { notes, loading, addNote, deleteNote }
}
