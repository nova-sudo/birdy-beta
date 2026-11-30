"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useClientGroupsWithSeries } from "@/lib/useClientGroupsWithSeries";
import getSymbolFromCurrency from "currency-symbol-map";
import { useCurrency } from "@/hooks/useCurrency";
import { presetToDateRange } from "@/lib/date-utils";
import { DATE_PRESETS, DEFAULT_DATE_PRESET } from "@/lib/constants";
import {
  aggregatePortfolio,
  buildCallInsights,
  buildFunnel,
  buildKpis,
  buildLeaderboards,
  sharedCurrency,
} from "@/lib/portfolio-aggregate";
import {
  PREVIOUS_PERIOD,
  bucketSeries,
  fillDays,
  callTimestamps,
  scaleSeriesToTotal,
  subtractPeriods,
} from "@/lib/portfolio-series";
import { MAX_LEADS_TO_FETCH } from "@/constants/sales-hub-constants";
import { isChangeActivity } from "@/lib/activity";
import { previousValues, previousWindow } from "@/lib/birds-eye";
import { portfolioHasCallCentre } from "@/lib/call-centre-availability";
import { backendLeads, leadsLabel, leadsSourceNote, withLeadSource } from "@/lib/lead-source";
import { backendCallCounts } from "@/lib/saleshub-totals";

// ─── Where the figures come from ───────────────────────────────────────────
//
// Everything on this screen is real, from endpoints that already exist:
//
//   /api/client-groups?date_preset=      per-client Meta / GHL / HotProspector
//                                        caches → KPIs, leaderboards, funnel,
//                                        call insights
//   /api/client-groups?date_preset=<prev> the preceding period, for deltas
//   /api/facebook-leads/series           per-day lead and close counts across
//                                        the whole range → the leads and
//                                        closes trend series
//   /api/hotprospector/call-center       leads with nested call logs →
//                                        the calls series, fetched only when
//                                        that tab is opened
//   /api/dashboard/summary               Birdy suggestions and activity
//
// Two things the design asks for that no endpoint provides, and which are
// therefore absent rather than invented:
//
//   * A spend-over-time curve. Meta insights arrive pre-aggregated per date
//     preset — there is no daily breakdown anywhere in the payload — so spend
//     is a KPI here but not a chart metric. Unlocking it means asking Meta for
//     time_increment=1 on the backend, not more client-side arithmetic.
//   * A "Shows" funnel stage. GHL opportunity stats carry won/lost/open/
//     abandoned and nothing about attendance.
//
// The funnel is a cohort: every stage counts the contacts created inside the
// selected window, so Closes as a share of Leads is a real close rate. The
// backend derives it (ghl_funnel_cache) because doing it per request meant
// scanning ghl_contacts on every load. See buildFunnel.
//
// Deltas appear only for presets whose previous period is expressible as
// another preset (see PREVIOUS_PERIOD). Elsewhere the pills are simply absent.

export function usePortfolioData({
  preset = DEFAULT_DATE_PRESET,
  granularity = "Daily",
  chartMetric = "leads",
  // One client's id narrows every figure to that client; null is the whole agency.
  clientId = null,
} = {}) {
  // useClientGroups takes its argument as an *initial* value — it holds the
  // preset in its own state and expects callers to move it with setDatePreset.
  // Passing a new one on re-render does nothing, so the date range has to be
  // pushed in explicitly or the client groups stay on whatever was asked for
  // first while everything fetched here quietly moves on without them.
  const {
    clientGroups: allGroups,
    meta,
    loading: groupsLoading,
    error: groupsError,
    datePreset,
    setDatePreset,
  } = useClientGroupsWithSeries(preset);

  useEffect(() => {
    if (datePreset !== preset) setDatePreset(preset);
  }, [preset, datePreset, setDatePreset]);

  // Everything below is computed from this list, so narrowing it here narrows
  // the tiles, the chart, the funnel and the per-day requests together.
  const clientGroups = useMemo(
    () => (clientId ? (allGroups ?? []).filter((g) => g.id === clientId) : allGroups),
    [allGroups, clientId]
  );

  // Suggestions and activity come for the whole account and name their client,
  // so one client's view keeps the ones carrying its name.
  const clientName = clientId ? clientGroups?.[0]?.name ?? null : null;

  // The lead fetch keys off this rather than the array itself: which clients
  // are in the portfolio is what the request depends on, and an identity check
  // on the array would re-fire on any render that happened to rebuild it.
  const groupIds = useMemo(
    () => (clientGroups ?? []).map((g) => g.id).join(","),
    [clientGroups]
  );

  // One render sits between asking for a window and the fetch for it starting.
  // Without this the screen would show the old window's figures under the new
  // window's label — the one wrong state worse than a spinner.
  const presetSyncing = datePreset !== preset;

  const { currencySymbol: defaultSymbol } = useCurrency("GBP");
  // Money reads in the accounts' own currency: one client's, or the portfolio's when every
  // active client shares one. Only a mixed portfolio falls back to the owner's default.
  const accountCurrency = useMemo(() => sharedCurrency(clientGroups), [clientGroups]);
  const currencySymbol = (accountCurrency && getSymbolFromCurrency(accountCurrency)) || defaultSymbol;

  const [previousGroups, setPreviousGroups] = useState(null);
  const [previousMeta, setPreviousMeta] = useState(null);
  // One row per day: { date, leads, closes }. Counted in Mongo, so this is the
  // whole range rather than the newest 5,000 rows.
  const [leadDaysState, setLeadDays] = useState([]);
  const [rail, setRail] = useState({
    suggestions: [],
    activity: [],
    activityCount: 0,
    wins: [],
  });
  const [seriesLoading, setSeriesLoading] = useState(true);
  // Call logs are only fetched once the Calls tab is opened — it is a second
  // heavyweight request, and most visits never look at it.
  const [callRows, setCallRows] = useState(null);
  const [callsLoading, setCallsLoading] = useState(false);
  const callsFetchedFor = useRef(null);

  const formatMoney = useCallback(
    (value, decimals = 0) =>
      `${currencySymbol}${Number(value || 0).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`,
    [currencySymbol]
  );

  // ── Previous period, for the delta pills ────────────────────────────────
  useEffect(() => {
    const comparison = PREVIOUS_PERIOD[preset];
    if (!comparison) {
      setPreviousGroups(null);
      setPreviousMeta(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await apiRequest(`/api/client-groups?date_preset=${comparison.preset}`);
        if (!res.ok) throw new Error(`client-groups ${comparison.preset} → ${res.status}`);
        const data = await res.json();
        const groups = data.client_groups ?? [];
        if (!cancelled) {
          setPreviousGroups(clientId ? groups.filter((g) => g.id === clientId) : groups);
          setPreviousMeta(data.meta ?? null);
        }
      } catch {
        // No comparison is a fine outcome — the pills just don't render.
        if (!cancelled) {
          setPreviousGroups(null);
          setPreviousMeta(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [preset, clientId]);

  // ── Lead rows, for the trend chart and its closes series ────────────────
  useEffect(() => {
    // Wait for the groups to match the requested window before fetching leads
    // for it — otherwise the series is built for one window and the group ids
    // come from another.
    if (groupsLoading || presetSyncing) return;
    if (!groupIds) {
      setLeadDays([]);
      setSeriesLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    (async () => {
      setSeriesLoading(true);
      try {
        const { start_date, end_date } = presetToDateRange(preset);
        const params = new URLSearchParams({ groups: groupIds });
        // Asked for from one window earlier, so the chart can draw the period before as a dashed line.
        const before = previousWindow(start_date, end_date);
        if (start_date) params.set("start_date", before?.start ?? start_date);
        if (end_date) params.set("end_date", end_date);

        const res = await apiRequest(`/api/facebook-leads/series?${params}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`facebook-leads/series → ${res.status}`);
        const data = await res.json();
        if (!cancelled) setLeadDays(data.series ?? []);
      } catch (err) {
        if (err.name === "AbortError") return;
        if (!cancelled) setLeadDays([]);
      } finally {
        if (!cancelled) setSeriesLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [groupIds, groupsLoading, presetSyncing, preset]);

  // ── Call logs, for the calls series ─────────────────────────────────────
  useEffect(() => {
    if (chartMetric !== "calls") return;
    if (groupsLoading || presetSyncing) return;
    if (callsFetchedFor.current === preset) return;

    let cancelled = false;
    const controller = new AbortController();
    callsFetchedFor.current = preset;

    (async () => {
      setCallsLoading(true);
      try {
        const { start_date, end_date } = presetToDateRange(preset);
        const params = new URLSearchParams({ skip: "0", limit: String(MAX_LEADS_TO_FETCH) });
        if (start_date) params.set("start_date", start_date);
        if (end_date) params.set("end_date", end_date);

        const res = await apiRequest(`/api/hotprospector/call-center?${params}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`call-center → ${res.status}`);
        const data = await res.json();
        if (!cancelled) setCallRows(data.data ?? []);
      } catch (err) {
        if (err.name === "AbortError") return;
        if (!cancelled) {
          setCallRows([]);
          // Let a later visit retry rather than caching the failure.
          callsFetchedFor.current = null;
        }
      } finally {
        if (!cancelled) setCallsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [chartMetric, preset, groupsLoading, presetSyncing]);

  // A new window invalidates whatever calls we hold.
  useEffect(() => {
    if (callsFetchedFor.current !== preset) setCallRows(null);
  }, [preset]);

  // ── Suggestions and activity ────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await apiRequest("/api/dashboard/summary");
        if (!res.ok) throw new Error(`dashboard/summary → ${res.status}`);
        const data = await res.json();
        if (cancelled) return;

        // Read-only analysis passes and raw proposals are dropped here, so the
        // feed and its badge both count only changes that were made.
        const changes = (data.activity ?? []).filter(isChangeActivity);

        setRail({
          suggestions: (data.suggestions ?? []).map((s) => ({
            id: s.id,
            severity: s.severity ?? "MEDIUM",
            client: s.client ?? "",
            title: s.title ?? "",
            why: s.description ?? s.why ?? "",
            creative_test_id: s.creative_test_id ?? null,
            rule_id: s.rule_id ?? null,
          })),
          activity: changes.map((a) => ({
            id: a.id,
            action: a.title ?? a.action ?? "",
            client: a.client ?? "",
            // The feed distinguishes what Birdy did on standing approval from
            // what the user signed off; `actor` is where that lives.
            mode: a.actor === "birdy" ? "Auto-run" : "Approved",
            time: a.time ?? "",
          })),
          activityCount: changes.length,
          // Client wins had no home outside the page this screen replaces, so
          // they move into the rail rather than disappearing with it.
          wins: (data.wins ?? []).map((w) => ({
            id: w.id,
            client: w.client ?? "",
            title: w.title ?? "",
            why: w.description ?? "",
          })),
        });
      } catch {
        if (!cancelled) {
          setRail({ suggestions: [], activity: [], activityCount: 0, wins: [] });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // ── Shaping ─────────────────────────────────────────────────────────────

  const current = useMemo(() => aggregatePortfolio(clientGroups), [clientGroups]);

  // Does anybody in this portfolio actually dial? The call figures below are
  // sums over `hotprospector.call_stats`, and a client whose
  // `call_log_provider` is "none" contributes nothing to them — which sums to
  // a clean 0 and reads as "a very quiet week" rather than "we have no source
  // for this". Where no active client has a call centre, the screen renders
  // the placeholder instead of that 0.
  //
  // A *mixed* portfolio keeps its real numbers: the sums are still true, just
  // of fewer clients. The one ratio that needed telling which clients count is
  // calls-per-close, whose denominator is a GHL figure rather than a
  // HotProspector one — it now divides by `callCentreCloses`, summed only over
  // clients that could have contributed a call. See buildCallInsights.
  const hasCallCentre = useMemo(() => portfolioHasCallCentre(clientGroups), [clientGroups]);

  const previous = useMemo(() => {
    if (!previousGroups) return null;
    const enclosing = aggregatePortfolio(previousGroups);
    const comparison = PREVIOUS_PERIOD[preset];
    return comparison?.subtractCurrent ? subtractPeriods(enclosing, current) : enclosing;
  }, [previousGroups, preset, current]);

  const chartMetrics = useMemo(() => {
    // Leads and closes are counted server-side across the whole range, so
    // there is no sample to scale — the days roll straight up into whichever
    // granularity is selected.
    // The per-day rows reach one window further back than the range (see the
    // request above); `leadDays` here is the range itself, `allLeadDays` both.
    const allLeadDays = leadDaysState;
    const range = presetToDateRange(preset);
    const before = previousWindow(range.start_date, range.end_date);
    // A day with no leads has no row; it is still a day, at zero, so the line does not jump over it.
    const leadDays = fillDays(
      range.start_date ? allLeadDays.filter((d) => d.date >= range.start_date) : allLeadDays,
      range.start_date, range.end_date, (date) => ({ date, leads: 0, closes: 0 }),
    );
    // The dashed line only makes sense point for point, so it is offered at daily granularity only.
    const plotted = [...new Set(leadDays.map((d) => d.date))].sort();
    const earlier = (rows, valueOf) =>
      before && granularity === "Daily" ? previousValues(plotted, rows, before.days, valueOf) : null;

    const leadSeries = {
      ...bucketSeries(leadDays, (d) => d.date, granularity, (d) => d.leads),
      previousValues: earlier(allLeadDays, (d) => d.leads),
      estimated: false,
    };
    const closeSeries = {
      ...bucketSeries(leadDays, (d) => d.date, granularity, (d) => d.closes),
      previousValues: earlier(allLeadDays, (d) => d.closes),
      estimated: false,
    };

    // Measured per-day spend, summed across clients. The API serves the whole
    // retained window in one go, so the range is applied here rather than by
    // refetching whenever the preset changes.
    //
    // Falls back to nothing rather than to a derived shape: an absent curve
    // reads as "not cached yet", where a fabricated one reads as fact.
    const { start_date, end_date } = presetToDateRange(preset);
    const spendDays = (current.dailySpend ?? []).filter(
      (d) => (!start_date || d.date >= start_date) && (!end_date || d.date <= end_date)
    );
    const spendDates = [...new Set(spendDays.map((d) => d.date))].sort();
    const spendSeries = {
      ...bucketSeries(spendDays, (d) => d.date, granularity, (d) => d.spend),
      previousValues: before && granularity === "Daily" ? previousValues(spendDates, current.dailySpend, before.days, (d) => d.spend) : null,
      estimated: false,
    };

    const calls = callTimestamps(callRows);
    const callsCapped = (callRows?.length ?? 0) >= MAX_LEADS_TO_FETCH;
    const callSeries = scaleSeriesToTotal(
      bucketSeries(calls, (c) => c.at, granularity),
      current.totalCalls,
      callsCapped
    );

    // Cost per lead for each day: that day's spend over that day's leads. A
    // day with no leads has no cost per lead, drawn as zero.
    const spendByDay = new Map(spendDays.map((d) => [d.date, Number(d.spend) || 0]));
    const cplDays = leadDays.map((d) => ({
      date: d.date,
      cpl: d.leads > 0 ? (spendByDay.get(d.date) ?? 0) / d.leads : 0,
    }));
    const cplSeries = {
      ...bucketSeries(cplDays, (d) => d.date, "Daily", (d) => d.cpl),
      estimated: false,
    };

    return {
      cpl: {
        tab: "CPL",
        title: "Cost per lead",
        subtitle: "Spend over leads, day by day",
        total: formatMoney(current.cpl, 2),
        valuePrefix: currencySymbol,
        ...cplSeries,
      },
      leads: {
        tab: "Leads",
        title: "Total leads",
        subtitle: "Lead volume across the portfolio",
        total: Math.round(current.leads).toLocaleString(),
        ...leadSeries,
      },
      spend: {
        tab: "Ad spend",
        title: "Total ad spend",
        subtitle: "Combined Meta spend across the portfolio",
        total: formatMoney(current.spend),
        valuePrefix: currencySymbol,
        // Measured, not inferred. This used to be the preset total spread
        // across days in proportion to that day's leads, which assumed CPL
        // held steady AND inherited every gap in lead capture: while lead
        // ingestion was running at 37%, the all-time curve drew £2,554 for a
        // day that actually cost £718. The backend now asks Meta for
        // time_increment=1 rows, so each day is what that day cost.
        ...spendSeries,
      },
      calls: {
        tab: "Calls",
        title: "Total calls",
        subtitle: "Call volume across client call centres",
        total: Math.round(current.totalCalls).toLocaleString(),
        loading: callsLoading,
        // Distinguishes "not fetched yet" from "fetched and there were none".
        pending: callRows === null,
        ...callSeries,
      },
      closes: {
        tab: "Closes",
        title: "Total closes",
        subtitle: "Leads that reached a won opportunity",
        total: Math.round(current.closes).toLocaleString(),
        ...closeSeries,
      },
    };
  }, [
    leadDaysState,
    callRows,
    callsLoading,
    granularity,
    formatMoney,
    currencySymbol,
    current.leads,
    current.closes,
    current.totalCalls,
    current.spend,
    current.dailySpend,
    preset,
  ]);

  const dateRangeLabel = useMemo(
    () => DATE_PRESETS.find((p) => p.value === preset)?.label ?? preset,
    [preset]
  );

  const scopedRail = useMemo(() => {
    if (!clientId) return rail;
    const mine = (item) => clientName != null && sameClient(item.client, clientName);
    const activity = rail.activity.filter(mine);
    return {
      ...rail,
      suggestions: rail.suggestions.filter(mine),
      activity,
      activityCount: activity.length,
      wins: (rail.wins ?? []).filter(mine),
    };
  }, [rail, clientId, clientName]);

  // The backend's agency-wide figures (QA round 5, F1/F3). They describe the whole agency, so one client's view
  // keeps its own sums and labels.
  const agencyLeads = useMemo(() => (clientId ? null : backendLeads(meta)), [clientId, meta]);
  const callCounts = useMemo(() => (clientId ? null : backendCallCounts(meta)), [clientId, meta]);
  const kpis = useMemo(
    () => withLeadSource(buildKpis(current, previous, formatMoney), agencyLeads, clientId ? null : backendLeads(previousMeta)),
    [current, previous, formatMoney, agencyLeads, clientId, previousMeta]
  );
  const labelledChartMetrics = useMemo(
    () =>
      agencyLeads
        ? {
            ...chartMetrics,
            leads: {
              ...chartMetrics.leads,
              title: leadsLabel(agencyLeads.source),
              subtitle: leadsSourceNote(agencyLeads.source),
              // The headline over the chart is the tile's figure.
              ...(agencyLeads.total != null ? { total: Math.round(agencyLeads.total).toLocaleString() } : {}),
            },
          }
        : chartMetrics,
    [chartMetrics, agencyLeads]
  );

  return {
    clientCount: current.clientCount,
    dateRangeLabel,
    // The totals behind every figure, for screens that lay them out their own way.
    current,
    previous,
    // The client the figures are narrowed to, when they are.
    client: clientId ? (allGroups ?? []).find((g) => g.id === clientId) ?? null : null,
    // The client groups behind the figures (narrowed like them), and the comparison
    // period's, for screens that rank or chart clients one by one.
    groups: clientGroups ?? [],
    previousGroups,

    kpis,
    callInsights: buildCallInsights(current),
    funnel: buildFunnel(current, previous),
    leaderboards: buildLeaderboards(current, formatMoney),
    chartMetrics: labelledChartMetrics,
    // Where the lead total comes from, and the backend's client counts for the call figures; null when not sent.
    leadsSource: agencyLeads?.source ?? null,
    callCounts,

    ...scopedRail,
    // The client the figures are narrowed to, once its group has loaded.
    clientName,

    loading: groupsLoading || presetSyncing,
    seriesLoading: seriesLoading || presetSyncing,
    callsLoading,
    error: groupsError,
    hasClients: current.clientCount > 0,
    hasComparison: previous != null,
    hasCallCentre,
  };
}

// ─── Actions ────────────────────────────────────────────────────────────────
// The rail's two buttons act against the same endpoints the old homepage used,
// so a suggestion applied here and one applied there do the same thing.

export async function applySuggestionRequest(id) {
  try {
    const res = await apiRequest(`/api/dashboard/suggestions/${id}/apply`, { method: "POST" });
    if (!res.ok) return null;
    return await res.json().catch(() => ({ ok: true }));
  } catch {
    return null;
  }
}

export async function completeWinRequest(id) {
  try {
    const res = await apiRequest(`/api/dashboard/wins/${id}/complete`, { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function dismissSuggestionRequest(id) {
  try {
    const res = await apiRequest(`/api/dashboard/suggestions/${id}`, { method: "DELETE" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Whether a suggestion's or activity row's client is this client, by name. */
const sameClient = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
