// Pure pieces of Settings › Plan & credits: which plan an account is on, its
// client slots, and where its AI credits went. Shapes are the backend's
// GET /api/billing/status, /api/credits/status and /api/credits/usage.

/** The most slots drawn one dot each; past this the grid would be noise. */
export const MAX_SLOT_DOTS = 100;

/** Price of one extra client slot on the plans that allow them, in dollars a month. */
export const EXTRA_CLIENT_PRICE = 10;

export const STATUS_WORDS = {
  active: "Active",
  trialing: "Trial",
  past_due: "Past due",
  canceling: "Canceling",
  canceled: "Canceled",
  inactive: "No plan",
};

/** Pill tone per subscription status. */
export const STATUS_TONE = {
  active: "success",
  trialing: "accent",
  past_due: "warning",
  canceling: "warning",
  canceled: "danger",
  inactive: "neutral",
};

/** The plan from `plans` the account is subscribed to, or null. */
export function currentPlan(status, plans) {
  if (!status?.subscribed) return null;
  return plans.find((p) => p.id === status.plan?.id) ?? null;
}

/** The tier above `plan` in `order`, or null at the top. */
export function nextPlan(plan, plans, order) {
  if (!plan) return null;
  const id = order[order.indexOf(plan.id) + 1];
  return plans.find((p) => p.id === id) ?? null;
}

/**
 * What a tier's button does for this account.
 * @returns {"current"|"checkout"|"upgrade"|"downgrade"}
 */
export function planAction(plan, status, order) {
  if (!status?.subscribed) return "checkout";
  const current = status.plan?.id;
  if (current === plan.id) return "current";
  return order.indexOf(plan.id) < order.indexOf(current) ? "downgrade" : "upgrade";
}

/**
 * The client slots as the grid draws them: one entry per slot, "included"
 * and "extra" for slots in use (inside the plan's allowance, or paid on top),
 * "free" for the rest. Null when there is nothing to draw: no plan, no limit,
 * or more slots than a grid can show.
 */
export function slotGrid(status) {
  const limit = Number(status?.client_limit) || 0;
  if (!status?.subscribed || limit <= 0 || limit > MAX_SLOT_DOTS) return null;
  const used = Math.max(0, Number(status.client_count) || 0);
  const included = Math.max(0, limit - (Number(status.extra_clients_paid) || 0));
  return Array.from({ length: Math.max(limit, Math.min(used, MAX_SLOT_DOTS)) }, (_, i) => (i >= used ? "free" : i < included ? "included" : "extra"));
}

/** "6 Nov 2026". */
export function dateLabel(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The billing period's end, or null when there is none or it is already past. The backend can hold
 * a period end it never rolled forward (2026-10-04 on 30 Nov): a renewal date in the past is wrong
 * either way, so it is not shown (QA round 4, F6).
 */
export function periodEnd(status, now = new Date()) {
  const iso = status?.current_period_end;
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getTime() < now.getTime() ? null : iso;
}

/** The plan card's line under its title: renewal or cancellation date; null without a plan. */
export function periodLine(status, now = new Date()) {
  if (!status?.subscribed) return null;
  const end = periodEnd(status, now);
  const when = end ? dateLabel(end) : null;
  if (!when) return "Billed monthly";
  return `Billed monthly · ${status.cancel_at_period_end ? "ends" : "next bill"} ${when}`;
}

/**
 * Share of this period's allowance still left, 0 to 100, or null when the
 * account has no allowance to measure against.
 */
export function allowanceLeft(allowance, remaining) {
  if (!(allowance > 0)) return null;
  return Math.min(100, Math.max(0, (remaining / allowance) * 100));
}

const FEATURE_WORDS = { ask_birdy: "Ask Birdy", suggestions: "Suggestions" };

/** Where credits went, largest first, with each one's share of the largest. */
export function creditBreakdown(usage) {
  const rows = Object.entries(usage?.by_feature ?? {})
    .map(([key, credits]) => ({ key, label: FEATURE_WORDS[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), credits: Math.round(Number(credits) || 0) }))
    .filter((r) => r.credits > 0)
    .sort((a, b) => b.credits - a.credits);
  const max = rows[0]?.credits ?? 0;
  return rows.map((r) => ({ ...r, share: max ? Math.max(1, (r.credits / max) * 100) : 0 }));
}

/** The packs offered: the 10k bulk tier is sold separately. */
export const offeredPacks = (packs = []) => packs.filter((p) => p.credits < 10_000);

/**
 * The address without one of its query flags (a Whop return flag once read),
 * keeping the rest, Settings' ?section= included.
 */
export function withoutParam(href, ...keys) {
  const url = new URL(href, "http://x");
  for (const key of keys) url.searchParams.delete(key);
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

/** Where the plan and its credits are managed. */
export const BILLING_HREF = "/settings?section=plan";

/**
 * Credits used past the plan's allowance this period, when the backend says how many: it reports
 * `used` capped at the allowance, so an overage only exists when it sends one (`overage`,
 * `over_plan` or `extra_used`), or when an older payload's `used` runs past the allowance.
 * @returns {number|null} null when the figure isn't known
 */
export function overPlanCredits(status, { allowance = 0, used = 0 } = {}) {
  for (const key of ["overage", "over_plan", "extra_used"]) {
    const v = Number(status?.[key]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return used > allowance ? used - allowance : null;
}

/**
 * The plan's state in words for the rail and the AI credits card, when "N credits left" would mislead.
 * - "topup": the allowance is spent and replies draw on top-ups.
 * - "over": nothing is left but credits aren't enforced, so replies keep running and the extra is
 *   counted: calm, since nothing has stopped.
 * - "out": nothing is left and credits are enforced: AI is paused until a top-up.
 * @returns {{state: "topup"|"over"|"out", label: string, short: string} | null}
 */
export function creditsState({ status, allowance = 0, used = 0, balance = 0, topupBalance = 0, remainingAllowance, enforced = false } = {}) {
  if (status == null) return null;
  const n = (v) => Math.round(v).toLocaleString("en-GB");
  const left = Math.max(0, balance);
  const planLeft = remainingAllowance ?? Math.max(0, allowance - used);
  if (left > 0) {
    return planLeft <= 0 && topupBalance > 0 && allowance > 0
      ? { state: "topup", label: `Using top-up credits · ${n(left)} left`, short: "Using top-ups" }
      : null;
  }
  if (enforced) return { state: "out", label: "Out of credits · top up to keep using AI", short: "Out of credits" };
  const over = overPlanCredits(status, { allowance, used });
  return {
    state: "over",
    label: over ? `Over plan · ${n(over)} extra ${over === 1 ? "credit" : "credits"} this month` : "Over plan · extra use this month is counted",
    short: "Over plan",
  };
}

/**
 * The rail's credits ring, from useCredits(): what is left (plan allowance plus top-ups), its share of
 * everything the period gave, the words from creditsState() when "N credits left" would mislead, and
 * where it opens (billing).
 * @returns {{left: number, percent: number, label?: string, href: string} | null} null when there is no plan allowance
 */
export function railCredits(credits = {}) {
  const { status, allowance = 0, balance = 0, topupBalance = 0 } = credits;
  if (status == null || !(allowance > 0)) return null;
  const total = allowance + Math.max(0, topupBalance);
  const left = Math.max(0, balance);
  const percent = total > 0 ? Math.min(100, (left / total) * 100) : 0;
  return { left, percent, label: creditsState(credits)?.label, href: BILLING_HREF };
}
