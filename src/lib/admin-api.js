"use client"

import useSWR from "swr"
import { apiRequest } from "@/lib/api"
import { rewriteSessionRole } from "@/lib/session"

/**
 * Data layer for the internal Admin console. Thin SWR hooks over the
 * `/api/admin/*` endpoints (all gated by require_admin on the backend), plus
 * the impersonation + identity mutations. Mirrors the app's existing
 * apiRequest pattern (cookie auth, 401 -> logout).
 */

async function fetcher(endpoint) {
  const res = await apiRequest(endpoint)
  if (!res.ok) {
    const err = new Error(`Request failed: ${res.status}`)
    err.status = res.status
    throw err
  }
  return res.json()
}

export function useAgencies(search = "") {
  const qs = search ? `?search=${encodeURIComponent(search)}` : ""
  return useSWR(`/api/admin/agencies${qs}`, fetcher, { keepPreviousData: true })
}

export function usePlatformStats() {
  return useSWR("/api/admin/stats", fetcher)
}

export function useAiQueries(days = 7) {
  return useSWR(`/api/admin/ai-queries?days=${days}`, fetcher)
}

export function useUserConversations(email) {
  return useSWR(
    email ? `/api/admin/users/${encodeURIComponent(email)}/conversations` : null,
    fetcher,
  )
}

export function useConversation(sessionId) {
  return useSWR(
    sessionId ? `/api/admin/conversations/${encodeURIComponent(sessionId)}` : null,
    fetcher,
  )
}

export function useCreditsConfig() {
  return useSWR("/api/admin/credits/config", fetcher)
}

export function useCreditsAccounts(search = "") {
  const qs = search ? `?search=${encodeURIComponent(search)}` : ""
  return useSWR(`/api/admin/credits${qs}`, fetcher, { keepPreviousData: true })
}

export function usePromoCodes() {
  return useSWR("/api/admin/promo-codes", fetcher)
}

// ── Mutations ──────────────────────────────────────────────────────────────

export async function startImpersonation(targetEmail) {
  const res = await apiRequest("/api/admin/impersonate", {
    method: "POST",
    body: JSON.stringify({ target_email: targetEmail }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || "Failed to start impersonation")
  }
  return res.json()
}

/**
 * Sign in as an agency and reload into the app at `landing`. Local identity is synced first so the
 * admin-only chrome flips at once, and the session cookie's role is rewritten (still saying "admin",
 * the proxy would send the admin straight back to the console).
 */
export async function signInAs(targetEmail, landing = "/dashboard") {
  await startImpersonation(targetEmail)
  const me = await fetchMe()
  if (me) {
    localStorage.setItem("user", JSON.stringify({
      email: me.email, name: me.name, role: me.role,
      default_currency: me.default_currency,
    }))
    window.dispatchEvent(new Event("userUpdated"))
    rewriteSessionRole(me.role)
  }
  window.location.href = landing
}

export function useIntakes(status = "", search = "") {
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(search ? { search } : {}) }).toString()
  return useSWR(`/api/admin/intakes${qs ? `?${qs}` : ""}`, fetcher, { keepPreviousData: true })
}

export function useIntake(intakeId) {
  return useSWR(intakeId ? `/api/admin/intakes/${encodeURIComponent(intakeId)}` : null, fetcher)
}

async function intakeCall(intakeId, path, init) {
  const res = await apiRequest(`/api/admin/intakes/${encodeURIComponent(intakeId)}${path}`, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || "Request failed")
  return data
}

export const rerunIntakeReading = (intakeId) => intakeCall(intakeId, "/analyse", { method: "POST" })
export const setIntakeChecklist = (intakeId, patch) => intakeCall(intakeId, "/checklist", { method: "PATCH", body: JSON.stringify(patch) })
export const markIntakeSetupDone = (intakeId) => intakeCall(intakeId, "/setup-done", { method: "POST" })

export async function stopImpersonation() {
  const res = await apiRequest("/api/admin/impersonate/stop", { method: "POST" })
  if (!res.ok) throw new Error("Failed to stop impersonation")
  return res.json()
}

export async function updateCreditsConfig({ markup, rate_mode, enforce, ...mcpRates }) {
  const res = await apiRequest("/api/admin/credits/config", {
    method: "PUT",
    // mcpRates: mcp_base_fee, mcp_per_10k_chars, mcp_live_fee, mcp_max_per_call
    body: JSON.stringify({ markup, rate_mode, enforce, ...mcpRates }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || "Failed to update credits settings")
  }
  return res.json()
}

export async function createPromoCode(body) {
  const res = await apiRequest("/api/admin/promo-codes", {
    method: "POST",
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || "Failed to create promo code")
  }
  return res.json()
}

export async function deletePromoCode(id) {
  const res = await apiRequest(`/api/admin/promo-codes/${encodeURIComponent(id)}`, {
    method: "DELETE",
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || "Failed to delete promo code")
  }
  return res.json()
}

// Permanently deletes an account and every collection Birdy keyed to it. This
// is the only deletion path in the product — users can no longer delete
// themselves from Settings — so the errors surfaced here are the ones support
// actually hits: 409 while a Whop subscription is still live (it has to be
// cancelled in Whop first), 400 for your own or a colleague's admin account.
export async function deleteUserAccount(email) {
  const res = await apiRequest(`/api/admin/users/${encodeURIComponent(email)}`, {
    method: "DELETE",
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(
      typeof data.detail === "string" ? data.detail : "Failed to delete account",
    )
  }
  return res.json()
}

export async function grantCredits({ email, amount, note }) {
  const res = await apiRequest("/api/admin/credits/grant", {
    method: "POST",
    body: JSON.stringify({ email, amount, note }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || "Failed to grant credits")
  }
  return res.json()
}

export async function fetchMe() {
  try {
    const res = await apiRequest("/api/me")
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

/**
 * Override how many clients an account may have, whatever its plan allows.
 * `limit: null` removes the override. Audited server-side.
 */
export async function setClientLimit(email, { limit, note }) {
  const res = await apiRequest(`/api/admin/agencies/${encodeURIComponent(email)}/client-limit`, {
    method: "PUT",
    body: JSON.stringify({ limit, note: note || null }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(typeof data.detail === "string" ? data.detail : "Failed to update the client limit")
  }
  return res.json()
}
