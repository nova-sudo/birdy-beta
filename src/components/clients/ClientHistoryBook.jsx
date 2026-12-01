"use client"

// components/clients/ClientHistoryBook.jsx
// The history book for one client, with its data: Birdy's activity on that
// client and the notes people wrote. Used where a page is scoped to one client
// and has no history of its own to hand over (the client-scoped Bird's Eye).

import { useMemo } from "react"
import { useDashboardData } from "@/app/dashboard/useDashboardData"
import { isFeedActivity } from "@/components/activity/ActivityItem"
import { HistoryBook } from "@/components/clients/HistoryBook"
import { useClientNotes } from "@/lib/useClientNotes"

export function ClientHistoryBook({ clientId, clientName, className }) {
  const { activity, loading: activityLoading } = useDashboardData()
  const { notes, loading: notesLoading, addNote, deleteNote } = useClientNotes(clientId)

  const clientActivity = useMemo(
    () =>
      activity.filter(
        (a) =>
          // Older rows carry only a name, which is why it's still checked.
          (a.client_group_id ? a.client_group_id === clientId : !!clientName && a.client === clientName) &&
          isFeedActivity(a)
      ),
    [activity, clientId, clientName]
  )

  return (
    <div className={className}>
      <HistoryBook
        clientName={clientName ?? ""}
        notes={notes}
        activity={clientActivity}
        loading={activityLoading || notesLoading}
        onAddNote={addNote}
        onDeleteNote={deleteNote}
      />
    </div>
  )
}
