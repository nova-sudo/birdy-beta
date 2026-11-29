// Shaping for the redesigned chat: how saved conversations are grouped and labelled.

const DAY_MS = 86_400_000;
export const GROUP_ORDER = ["Today", "Yesterday", "This week", "Earlier"];

/** Which group a conversation last touched at `iso` belongs to. */
export function groupLabel(iso, now = new Date()) {
  if (!iso) return "Earlier";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d >= startOfToday) return "Today";
  if (d >= new Date(startOfToday - DAY_MS)) return "Yesterday";
  if (d >= new Date(startOfToday - 6 * DAY_MS)) return "This week";
  return "Earlier";
}

/** Conversations in their groups, newest group first, empty groups left out. */
export function groupConversations(conversations, now = new Date()) {
  const groups = new Map();
  for (const c of conversations ?? []) {
    const label = groupLabel(c.updated_at, now);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(c);
  }
  return GROUP_ORDER.filter((l) => groups.has(l)).map((label) => ({ label, items: groups.get(label) }));
}

/** "8:30 AM" for today's and yesterday's rows, "12 Nov" for older ones. */
export function whenLabel(iso, now = new Date()) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const recent = ["Today", "Yesterday"].includes(groupLabel(iso, now));
  return recent
    ? d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toUpperCase()}`)
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** The second line of a conversation row: who it is about and when. */
export const scopeLine = (c, now = new Date()) =>
  [c.scope === "client" && c.client_name ? c.client_name : "All clients", whenLabel(c.updated_at, now)].filter(Boolean).join(" · ");

/**
 * The saved conversations that match a sidebar search.
 *
 * The server searches titles and message text when asked with `q` and gives each row a `snippet`
 * (the matching words from a message; null when the title matched). A server that doesn't know `q`
 * yet sends every row with no `snippet` at all: then the titles are matched here instead.
 *
 * @param {object[]} rows what GET /api/chat/conversations?q= sent
 * @param {string} query what the owner typed
 * @param {(title: string) => string} [titleOf] the title as the row shows it (markers taken off)
 * @returns {object[]} the matching rows, each with `snippet` (string, or null when the title holds the match)
 */
export function matchConversations(rows, query, titleOf = (t) => t ?? "") {
  const q = String(query ?? "").trim().toLowerCase();
  const list = rows ?? [];
  if (!q) return list;
  const has = (text) => String(text ?? "").toLowerCase().includes(q);
  const searched = list.some((c) => Object.prototype.hasOwnProperty.call(c, "snippet"));
  if (!searched) return list.filter((c) => has(titleOf(c.title))).map((c) => ({ ...c, snippet: null }));
  // The server's matches, with the snippet kept only where the title doesn't already show the words.
  return list.map((c) => ({ ...c, snippet: !has(titleOf(c.title)) && c.snippet ? leadToMatch(String(c.snippet), q) : null }));
}

/** The snippet starting just before the match, so a one-line (truncated) row still shows the matched words. */
export function leadToMatch(snippet, q, before = 16) {
  const at = snippet.toLowerCase().indexOf(q);
  if (at <= before) return snippet;
  const cut = snippet.lastIndexOf(" ", at - 1);
  const from = cut >= at - before * 2 && cut > 0 ? cut + 1 : at - before;
  return `…${snippet.slice(from).replace(/^…/, "")}`;
}

/** "4 chats", "1 chat". */
export const chatCount = (n) => `${n} ${n === 1 ? "chat" : "chats"}`;
