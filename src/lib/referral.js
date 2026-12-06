// A visitor who arrives through an affiliate's link carries their code in the
// address (?ref=<code>, or ?a=<code>, the parameter Whop's own links use). The
// code has to survive until checkout, which is usually a different page and
// often a different day, so it is kept in localStorage for the same 30 days
// Whop's affiliate cookie lasts. The latest link wins, as it does for Whop.

export const REFERRAL_KEY = "birdy_referral";
export const REFERRAL_DAYS = 30;

const CODE = /^[A-Za-z0-9_-]{1,64}$/;

/** The code in a query string, or null when there is none or it is malformed. */
export function codeFromSearch(search) {
  const params = new URLSearchParams(search ?? "");
  const raw = params.get("ref") ?? params.get("a");
  const code = raw?.trim();
  return code && CODE.test(code) ? code : null;
}

function store() {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Remember the code an address carries. Returns it, or null when it carries none. */
export function captureReferral(search, now = Date.now(), storage = store()) {
  const code = codeFromSearch(search);
  if (!code || !storage) return null;
  const expires_at = now + REFERRAL_DAYS * 24 * 60 * 60 * 1000;
  try {
    storage.setItem(REFERRAL_KEY, JSON.stringify({ code, expires_at }));
  } catch {
    return null;
  }
  return code;
}

/** The remembered code, or null when there is none or it has lapsed. */
export function getReferral(now = Date.now(), storage = store()) {
  if (!storage) return null;
  try {
    const saved = JSON.parse(storage.getItem(REFERRAL_KEY));
    if (!saved?.code || !CODE.test(saved.code)) return null;
    if (!(saved.expires_at > now)) {
      storage.removeItem(REFERRAL_KEY);
      return null;
    }
    return saved.code;
  } catch {
    return null;
  }
}
