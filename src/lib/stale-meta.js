// The API serves a client's Meta rows empty, with `stale`, when its cache stopped
// refreshing before the selected dates (Meta connection expired). Say so in the
// empty table instead of a bare "no data".
const shortDay = (iso) =>
  iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : null

export function staleMetaMessage(stale) {
  if (!stale) return undefined
  const synced = shortDay(stale.last_synced || stale.covers?.end)
  const why = stale.reason === "meta_token_expired" ? "The Meta connection has expired." : "Meta data stopped refreshing."
  return {
    title: "No Meta data for these dates",
    subtitle: `${why}${synced ? ` Last synced ${synced}.` : ""}`,
  }
}
