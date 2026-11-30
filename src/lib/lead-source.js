// Which leads a lead total counts, as the backend labels it (QA round 5, B5/F3). Agency Ops' /dashboard said 783
// leads where chat said 726, with nothing saying which count either was. The backend now sends `leads_source`
// ("ghl_collected" | "meta") beside the total, and the label says which: "Leads collected" or "Meta leads".

import { percentDelta } from "./portfolio-aggregate";

const LABELS = { ghl_collected: "Leads collected", meta: "Meta leads" };

/**
 * The backend's lead total and where it comes from, from a response's meta (or under `totals` / `leads`).
 * @param {object} [meta]
 * @returns {{source: "ghl_collected"|"meta"|null, total: number|null} | null} null when the backend said nothing
 */
export function backendLeads(meta) {
  for (const src of [meta, meta?.totals, meta?.leads]) {
    if (!src || typeof src !== "object") continue;
    const source = LABELS[src.leads_source] ? src.leads_source : null;
    if (!source) continue;
    const raw = src.leads_total ?? src.total_leads ?? (typeof src.leads === "number" ? src.leads : null);
    return { source, total: Number.isFinite(raw) ? raw : null };
  }
  return null;
}

/** The label for a lead total: "Leads collected" or "Meta leads", or `fallback` when the source is unknown. */
export function leadsLabel(source, fallback = "Leads") {
  return LABELS[source] ?? fallback;
}

/** The tooltip-length note for a lead total's source. */
export function leadsSourceNote(source) {
  return source === "ghl_collected" ? "Leads collected in GoHighLevel" : source === "meta" ? "Leads Meta reports" : null;
}

/**
 * The headline figures with the leads tile labelled by its source, and showing the backend's total when it sent one,
 * so the label and the number come from the same place. Its change is then against the previous period's backend
 * total, or dropped when there is none, never against a sum of the other source.
 * @param {object[]} kpis buildKpis' output
 * @param {ReturnType<typeof backendLeads>} leads this period's
 * @param {ReturnType<typeof backendLeads>} [previousLeads] the period before's
 */
export function withLeadSource(kpis, leads, previousLeads = null) {
  if (!leads) return kpis;
  return kpis.map((k) => {
    if (k.key !== "leads") return k;
    const labelled = { ...k, label: leadsLabel(leads.source, k.label) };
    if (leads.total == null) return labelled;
    const { direction, delta, ...rest } = labelled;
    const before = previousLeads?.source === leads.source ? previousLeads.total : null;
    return {
      ...rest,
      value: Math.round(leads.total).toLocaleString(),
      ...(before != null ? percentDelta(leads.total, before) ?? {} : {}),
    };
  });
}
