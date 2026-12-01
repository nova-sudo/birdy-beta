"use client"

// components/clients/ClientHistoryBook.jsx
// The history book for one client, with its notes loaded. Used where a page is
// scoped to one client and has no notes of its own to hand over (the
// client-scoped Bird's Eye).

import { HistoryBook } from "@/components/clients/HistoryBook"
import { useClientNotes } from "@/lib/useClientNotes"

export function ClientHistoryBook({ clientId, clientName, className }) {
  const { notes, loading, addNote, deleteNote } = useClientNotes(clientId)

  return (
    <div className={className}>
      <HistoryBook
        clientName={clientName ?? ""}
        notes={notes}
        loading={loading}
        onAddNote={addNote}
        onDeleteNote={deleteNote}
      />
    </div>
  )
}
