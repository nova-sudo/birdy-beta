// The calls behind a client's Integrations page: status, Meta campaigns, refreshes.
import { apiRequest } from "@/lib/api"

const fail = async (res, fallback) => {
  const body = await res.json().catch(() => ({}))
  throw new Error(body?.detail || fallback)
}

/** Mark a client "Active" or "Inactive". */
export async function setClientStatus(groupId, status) {
  const res = await apiRequest(`/api/client-groups/${groupId}/client-status`, {
    method: "PATCH",
    body: JSON.stringify({ client_status: status }),
  })
  if (!res.ok) throw new Error("Failed to update status")
}

/** Choose the Meta campaigns a client owns (`null` = all). Resolves with the server's body. */
export async function saveMetaCampaigns(groupId, ids) {
  const res = await apiRequest(`/api/client-groups/${groupId}/meta-campaigns`, {
    method: "PATCH",
    body: JSON.stringify({ campaign_ids: ids }),
  })
  if (!res.ok) await fail(res, "Could not save campaigns.")
  return res.json().catch(() => ({}))
}

/** Start a refresh of one integration's data. */
export async function startRefresh(groupId, which) {
  const res = await apiRequest(`/api/client-groups/${groupId}/refresh/${which}`, { method: "POST" })
  if (!res.ok) await fail(res, "Failed to start refresh")
}
