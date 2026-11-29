// Shaping for Birdy's Suggestions tab, from the dashboard summary the app already serves.

import { isChangeActivity } from "@/lib/activity";

const IMPACT = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const TONE = { CRITICAL: "danger", HIGH: "danger", MEDIUM: "warning", LOW: "accent" };

/** A money figure from a stat's text ("£1,234", "$8", "NZ$12.50"), or null. */
const amount = (text) => {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(String(text ?? ""));
  return m ? Number(m[0].replace(/,/g, "")) : null;
};

/**
 * What a suggestion puts at stake: the spend its stats name ("Spent", "Spent (7d)", "Spent now",
 * "Prior 14d spend"), the largest when there are several. Null when it names none.
 */
export function stakeOf(stats) {
  const spends = (Array.isArray(stats) ? stats : [])
    .filter((st) => /spen[dt]/i.test(st?.label ?? ""))
    .map((st) => amount(st.value))
    .filter((n) => n != null && Number.isFinite(n));
  return spends.length ? Math.max(...spends) : null;
}

// What "Do it for me" does, by the rule that raised it, then by the wording of its title.
const ACTION_BY_RULE = { pause_over_target: "Pause the ads", revive_winner: "Turn it back on" };
const ACTION_BY_TITLE = [
  [/run it in more accounts/i, "Run it in more accounts"],
  [/pause the failing ads/i, "Pause the failing ads"],
  [/could not be posted/i, "Retry the post"],
  [/^track\b/i, "Track the ad"],
  [/^turn back on\b/i, "Turn it back on"],
  [/^pause\b/i, "Pause the ad"],
];

/** The button's words: the action it takes ("Pause the ads"), "Got it" for a flag with nothing to do. */
export function actionLabel({ ruleKind, title, hasAction = true } = {}) {
  if (!hasAction) return "Got it";
  return ACTION_BY_RULE[ruleKind] ?? ACTION_BY_TITLE.find(([re]) => re.test(title ?? ""))?.[1] ?? "Do it for me";
}

/**
 * What the tab lists, from `/api/dashboard/summary`.
 * Suggestions come back with the most spend at stake first (the largest "Spent" stat), then by
 * severity for those that name none. History keeps what was done and what was dismissed
 * (not Birdy's read-only analysis passes or the suggestions themselves), newest first as served.
 */
export function shapeSummary(data) {
  const suggestions = (data?.suggestions ?? [])
    .map((s, order) => {
      const severity = String(s.severity ?? "MEDIUM").toUpperCase();
      return {
        id: s.id,
        title: s.title ?? "",
        why: s.description ?? s.why ?? "",
        client: s.client ?? "",
        severity,
        tone: TONE[severity] ?? "warning",
        agentId: s.agent_id ?? null,
        // Where it acts ("Meta Ads") and which rule raised it: how a section tells its own suggestions apart.
        platform: s.platform ?? "",
        ruleKind: s.rule_kind ?? "",
        stake: stakeOf(s.stats),
        action: actionLabel({ ruleKind: s.rule_kind, title: s.title, hasAction: s.has_action !== false }),
        // A proposal: approving it makes a change. A flag with nothing to do only gets "Got it".
        hasAction: s.has_action !== false,
        order,
      };
    })
    .sort((a, b) =>
      (a.stake == null) - (b.stake == null)
      || (b.stake ?? 0) - (a.stake ?? 0)
      || (IMPACT[a.severity] ?? 2) - (IMPACT[b.severity] ?? 2)
      || a.order - b.order);

  const dismissed = (a) => a?.kind === "suggestion_dismissed";
  const history = (data?.activity ?? []).filter((a) => dismissed(a) || isChangeActivity(a)).map((a) => ({
    id: a.id,
    what: a.title ?? a.action ?? "",
    client: a.client ?? "",
    // A suggestion turned down, what Birdy did on standing approval, or what a person signed off.
    mode: dismissed(a) ? "Dismissed" : a.actor === "birdy" ? "Auto-run" : "Approved",
    when: a.time ?? "",
  }));

  return { suggestions, history };
}

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Only the rows about one client, matched on its name (the summary carries no client id). */
export const forClient = (rows, clientName) => (clientName ? rows.filter((r) => same(r.client, clientName)) : rows);

/**
 * The page's heading for a number of suggestions.
 * @param {string|null} [from] the section's name when it is not Birdy: "8 suggestions from Marketing Guru"
 */
export function suggestionsHeading(count, clientName, from = null) {
  if (count === 0) return clientName ? `No suggestions for ${clientName}` : "All looking good";
  return `${count} ${count === 1 ? "suggestion" : "suggestions"} ${clientName ? `for ${clientName}` : from ? `from ${from}` : "across your agency"}`;
}
