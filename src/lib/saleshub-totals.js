import { groupHasCallCentre } from "./call-centre-availability";
import { activeGroups, isActive } from "./client-status";
import { presetToDateRange } from "./date-utils";

// The Sales Hub's figures, summed straight from the client groups already on
// the page. Nothing here fetches — each figure is a sum of what
// /api/client-groups already returned, the way it returned it.
//
// Two different caches feed these numbers, and which one a figure comes from
// is deliberate, not incidental:
//
//   calls / inbound / outbound / talk  <- hotprospector.daily_calls, the same
//     per-day series the trend chart sums. hotprospector.call_stats (the
//     other, preset-scoped cache) only gets recomputed by the once-a-day
//     hp-tick cron per location, so it can run up to 24h stale against
//     whatever's actually in storage; the daily series is derived from
//     current storage on every refresh. Investigated 2026-08-20: re-deriving
//     it fresh didn't close the gap against call_stats, confirming this is a
//     cadence mismatch between the two caches rather than a rounding error —
//     summing the same source the chart draws keeps the tile and the curve
//     in agreement and gives both the fresher number.
//   called / transfers / clients  <- hotprospector.call_stats, unchanged.
//     "Leads called" here means "distinct leads with any call in the
//     window" — call_stats.leads_with_calls answers exactly that.
//     daily_calls.called answers a different question on purpose (see
//     mergeDailyCalls below); summing it here would just be a smaller,
//     more confusing number for the same tile. "Transfers" is HP's own
//     upstream field, already 1:1 with total_calls on their side — no
//     version of it lives in daily_calls to switch to anyway.

/**
 * The clients the agency's call figures count: active, with a call centre. One set for Sales Coach's
 * Bird's Eye (tiles, chart, briefing, cards) and its Dashboard rows, the set the Portfolio Dashboard
 * rolls up too, so "N clients" means the same thing everywhere (QA round 3, F5). A paused client still
 * dialling, or one marked "no call centre", stays out.
 */
export const agencyCallGroups = (clientGroups) => activeGroups(clientGroups ?? []).filter(groupHasCallCentre);

/**
 * The line over the Sales Coach Dashboard's client rows: what they count.
 * @param {number} shown rows with calls in the range
 * @param {number} total active clients with a call centre
 */
export function overviewCountLine(shown, total) {
  const set = `${total} active ${total === 1 ? "client" : "clients"} with a call centre`;
  return shown === total ? `${set}, all with calls in this range` : `${shown} of ${set} made calls in this range`;
}

/**
 * The backend's list of clients left out of the agency's call totals, wherever a response put it
 * (`not_counted`, or under `call_totals` / `calls`). Null when it sent none.
 * @param {object} [meta] the client-groups response's meta
 * @returns {{client: string, calls: number, reason: string, client_group_id?: string}[] | null}
 */
export function backendNotCounted(meta) {
  const list = meta?.not_counted ?? meta?.call_totals?.not_counted ?? meta?.calls?.not_counted;
  return Array.isArray(list) ? list : null;
}

const sentenceCase = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * The clients the agency's call totals leave out, and why, so none disappears silently (QA round 4,
 * F2): every active client with no call centre linked, and any paused client that still logged calls
 * in the range. Calls come from the backend's `not_counted` when it sent one, else from the client's
 * own daily rows; null when neither says (a client with no call centre is served no call rows).
 *
 * @param {object[]} clientGroups every group on the page
 * @param {string} datePreset the range
 * @param {object[]|null} [notCounted] the backend's `not_counted`, see backendNotCounted
 * @returns {{id: string|null, name: string, reason: string, calls: number|null, linked: boolean}[]} busiest first, then by name
 */
export function notCountedCallClients(clientGroups, datePreset, notCounted = null) {
  const groups = clientGroups ?? [];
  const counted = new Set(agencyCallGroups(groups).map((g) => g.id));
  const backend = Array.isArray(notCounted) ? notCounted : [];
  const used = new Set();
  const backendFor = (g) => {
    const i = backend.findIndex((r) => (r.client_group_id && r.client_group_id === g.id) || (!r.client_group_id && r.client === g.name));
    if (i < 0) return null;
    used.add(i);
    return backend[i];
  };

  const rows = [];
  for (const g of groups) {
    if (counted.has(g.id)) continue;
    const linked = groupHasCallCentre(g) && g.call_centre?.linked !== false;
    const active = isActive(g);
    const fromBackend = backendFor(g);
    const daily = g.hotprospector?.daily_calls;
    const calls = Number.isFinite(fromBackend?.calls) ? fromBackend.calls : Array.isArray(daily) ? windowCallTotals(daily, datePreset).calls : null;
    // A paused client only matters here when it still dialled: otherwise it is simply paused.
    if (!active && !(calls > 0)) continue;
    const reason = fromBackend?.reason
      ? sentenceCase(fromBackend.reason)
      : !linked
        ? (g.call_centre?.label ?? "No call centre linked") + (active ? "" : ", paused")
        : "Paused";
    rows.push({ id: g.id ?? null, name: g.name || "Unnamed client", reason, calls, linked });
  }
  // Anything the backend named that isn't on the page still gets its line.
  backend.forEach((r, i) => {
    if (used.has(i) || !r?.client) return;
    rows.push({ id: r.client_group_id ?? null, name: r.client, reason: sentenceCase(r.reason ?? "Not counted"), calls: Number.isFinite(r.calls) ? r.calls : null, linked: false });
  });
  return rows.sort((a, b) => (b.calls ?? -1) - (a.calls ?? -1) || a.name.localeCompare(b.name));
}

/**
 * Bird's Eye's not-counted line, or null when nothing is left out: the clients that logged calls
 * the totals leave out, by name, then how many active clients have no call centre.
 * "Not counted: Beaulea Clinic 1 call (paused), The Bodi Genie 1 call (paused); 13 active clients have no call centre linked."
 */
export function notCountedLine(rows) {
  const list = rows ?? [];
  if (!list.length) return null;
  const dialled = list.filter((r) => r.calls > 0);
  const quiet = list.filter((r) => !(r.calls > 0) && !r.linked);
  const parts = [];
  if (dialled.length) {
    parts.push(dialled.map((r) => `${r.name} ${r.calls.toLocaleString("en-GB")} ${r.calls === 1 ? "call" : "calls"} (${r.reason.toLowerCase()})`).join(", "));
  }
  if (quiet.length) {
    parts.push(`${quiet.length} active ${quiet.length === 1 ? "client has" : "clients have"} no call centre linked`);
  }
  return parts.length ? `Not counted: ${parts.join("; ")}.` : null;
}

/** One client when one is picked (whatever its status), else the agency's set above. */
function scopedGroups(clientGroups, selectedClientGroup) {
  return selectedClientGroup && selectedClientGroup !== "all"
    ? (clientGroups ?? []).filter((g) => g.id === selectedClientGroup)
    : agencyCallGroups(clientGroups);
}

/**
 * Sums a client's (or several, already-merged) daily rows down to one
 * window's calls/inbound/outbound/talk — the shared slice-and-sum both
 * sumCallStats (portfolio-wide) and CallCentreContent's Overview rows
 * (per-client) do against the same daily_calls series.
 */
export function windowCallTotals(dailyRows, datePreset) {
  const rows = windowCallRows(dailyRows, datePreset);
  const calls = rows.reduce((sum, d) => sum + (d.calls ?? 0), 0);
  const inbound = rows.reduce((sum, d) => sum + (d.inbound ?? 0), 0);
  const talk = rows.reduce((sum, d) => sum + (d.talk_min ?? 0), 0);
  return { calls, inbound, outbound: calls - inbound, talk };
}

/**
 * The daily rows that fall inside the preset's window, in date order — the
 * one place the window is applied to a client's series, so a total and a
 * sparkline drawn from the same client can never disagree about which days
 * they cover.
 */
export function windowCallRows(dailyRows, datePreset) {
  const { start_date, end_date } = presetToDateRange(datePreset);
  return (dailyRows ?? [])
    .filter((d) => d?.date && (!start_date || d.date >= start_date) && (!end_date || d.date <= end_date))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * One client's calls per day inside the window, for a row-sized sparkline.
 * Days the series has no row for are simply absent: the backend writes a row
 * for every day it counted, so a gap is a day before the client's history
 * starts, not a day with zero calls.
 */
export function windowCallSeries(dailyRows, datePreset) {
  return windowCallRows(dailyRows, datePreset).map((d) => d.calls ?? 0);
}

/** Sums the call stats across whichever clients are in scope, for the hero figures and the briefing. */
export function sumCallStats(clientGroups, selectedClientGroup, datePreset) {
  const scoped = scopedGroups(clientGroups, selectedClientGroup);

  const windowed = scoped.reduce(
    (acc, g) => {
      const cs = g.hotprospector?.call_stats ?? {};
      // A client counts when it made calls in the window, by the same daily series the calls are summed
      // from and the Dashboard's rows are kept by, so "across N clients" is the Dashboard's row count.
      return {
        clients: acc.clients + (windowCallTotals(g.hotprospector?.daily_calls, datePreset).calls > 0 ? 1 : 0),
        called: acc.called + (cs.leads_with_calls ?? 0),
        transfers: acc.transfers + (cs.transfers ?? 0),
      };
    },
    { clients: 0, called: 0, transfers: 0 }
  );

  const daily = windowCallTotals(mergeDailyCalls(clientGroups, selectedClientGroup), datePreset);

  return { ...windowed, ...daily };
}

/**
 * Merges each scoped client's daily call series (`hotprospector.daily_calls`)
 * into one, summed by date — the trend chart's input, and sumCallStats' for
 * calls/inbound/outbound/talk above.
 *
 * `called` here is a lifetime cohort (see hp_service.py's
 * _compute_daily_call_series): each lead counted once, on the day of their
 * first-ever call. sumCallStats deliberately does not sum this field for the
 * "Leads called" tile — see the file header.
 */
export function mergeDailyCalls(clientGroups, selectedClientGroup) {
  const scoped = scopedGroups(clientGroups, selectedClientGroup);

  const byDate = new Map();
  for (const g of scoped) {
    for (const row of g.hotprospector?.daily_calls ?? []) {
      if (!row?.date) continue;
      const acc = byDate.get(row.date) ?? { date: row.date, calls: 0, inbound: 0, talk_min: 0, called: 0 };
      acc.calls += row.calls ?? 0;
      acc.inbound += row.inbound ?? 0;
      acc.talk_min += row.talk_min ?? 0;
      acc.called += row.called ?? 0;
      byDate.set(row.date, acc);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Talk time reads as minutes and keeps its decimal; everything else is a count. */
const formatTalk = (v) => (Math.round(v * 10) / 10).toLocaleString();
const formatCount = (v) => Math.round(v).toLocaleString();

const FORMAT = { talk: formatTalk };

/**
 * Render a figure the way its metric is read. Talk time keeps a decimal — the
 * table has always shown 251.7 rather than 252, and the tile above it should
 * agree.
 */
export function formatTotal(key, value) {
  return (FORMAT[key] ?? formatCount)(value);
}
