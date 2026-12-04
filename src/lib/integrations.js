// Pure helpers for Settings' connections: reading the cached status, telling
// an OAuth callback's provider apart, and the words each card shows.

/**
 * A connection's last known status from its localStorage copy. `token_expired`
 * is worked out again against the clock, so yesterday's `false` cannot claim a
 * token is still good after its `expires_at`.
 * @param {string|null} raw the stored JSON
 * @param {Date} [now]
 */
export function cachedConnection(raw, now = new Date()) {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || !parsed.connected) return { connected: false };
    if (parsed.expires_at) parsed.token_expired = new Date(parsed.expires_at) < now;
    return parsed;
  } catch {
    return { connected: false };
  }
}

/** Slack's last known status. Slack says `installed`, not `connected`. */
export function cachedSlack(raw) {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.installed ? parsed : { installed: false };
  } catch {
    return { installed: false };
  }
}

/** Which provider an OAuth callback's tokens came from: Meta's scope asks for insights. */
/**
 * What to tell the user when an OAuth callback comes back with ?error=….
 *
 * The parameter is part of a link anyone can send, so its text is never shown
 * as is: a known value maps to Birdy's own wording, and anything else (an
 * unknown provider code, a backend exception, text someone typed into a link)
 * gets the generic message. `error_description` is ignored for the same reason.
 */
export const CALLBACK_ERROR_GENERIC = "We couldn't finish connecting. Please try again.";
const CALLBACK_ERRORS = {
  // Provider codes
  access_denied: "The connection was cancelled before it finished.",
  invalid_scope: "The connection didn't grant the access Birdy needs. Please try again and approve every permission.",
  // Birdy backend codes (routers/slack.py)
  missing_code_or_state: "The connection request was incomplete. Please try again.",
  invalid_state: "The connection request expired. Please try again.",
};
// Messages the backend writes itself and sends as the error text: shown
// because the wording is ours, matched exactly so nothing else rides along.
const CALLBACK_ERROR_MESSAGES = new Set([
  "Sandbox accounts can only connect sandbox credentials.",
  "Sandbox credentials can only be used by sandbox accounts.",
  "This sandbox credential belongs to a different account.",
  "This Slack workspace is already connected to a different Birdy account.",
]);

export function callbackErrorMessage(error) {
  if (typeof error !== "string") return CALLBACK_ERROR_GENERIC;
  if (Object.hasOwn(CALLBACK_ERRORS, error)) return CALLBACK_ERRORS[error];
  if (CALLBACK_ERROR_MESSAGES.has(error)) return error;
  return CALLBACK_ERROR_GENERIC;
}

export const integrationFromScope =(scope) => (scope?.includes("read_insights") ? "facebook" : "gohighlevel");

/** How many connections need the owner: GoHighLevel or Meta connected with an expired token. */
export function needsYouCount({ ghl, facebook }) {
  return [ghl, facebook].filter((c) => c?.connected && c.token_expired).length;
}

/** An expiry date as "6 Nov 2026", or null when there is none or it is not a date. */
export function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The state a card shows.
 * @param {{connected?: boolean, installed?: boolean, token_expired?: boolean}} status
 * @param {boolean} checking the first status request has not come back yet
 * @returns {"checking"|"connected"|"expired"|"disconnected"}
 */
export function connectionState(status, checking) {
  const on = status?.connected || status?.installed;
  if (on) return status.token_expired ? "expired" : "connected";
  return checking ? "checking" : "disconnected";
}
