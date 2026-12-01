"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import {
  ActivityRow,
  DiagnosticBanner,
  FunnelStepper,
  Leaderboard,
  LoadingPulse,
  CHART_LOADING,
  FUNNEL_LOADING,
  PdCard,
  PdMenu,
  SidePanel,
  StatStrip,
  SuggestionCard,
  TrendChart,
} from "@/components/portfolio";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientHistoryBook } from "@/components/clients/ClientHistoryBook";
import { useDashboardControls } from "@/components/dashboard-controls";
import { diagnoseFunnel } from "@/lib/portfolio-metrics";
import {
  CALL_CENTRE_FUNNEL_KEYS,
  CALL_CENTRE_STAT_KEYS,
  CALL_PRESENTATION,
  FUNNEL_PRESENTATION,
  KPI_PRESENTATION,
  withPresentation,
} from "./presentation";
import {
  CallCentreUnavailable,
  UnavailableNote,
  withUnavailable,
} from "@/components/callcenter/CallCentreUnavailable";
import { Stagger, StaggerItem } from "@/components/motion";
import { pdFontClass } from "@/lib/pd-fonts";
import { callCentreScopeNote } from "@/lib/saleshub-totals";
import { revalidateAgentWork } from "@/lib/agents-api";
import {
  applySuggestionRequest,
  dismissSuggestionRequest,
  usePortfolioData,
} from "./usePortfolioData";

// ─── Portfolio Dashboard ────────────────────────────────────────────────────
// Agency-level view: across all clients, what is happening and where is the
// problem? Built from the "variant 3e" handoff, on Birdy's own data.
//
// This is the old Dashboard page (commit 6ada1fe), brought back as Birdy's
// Dashboard tab. It sits under the section header (see ops-dashboard.jsx),
// which carries its date range and granularity chips where the old top bar
// did; the content column and right rail scroll independently below it.
//
// This file is only composition and wiring. What it renders comes from
// @/components/portfolio, which knows nothing about where figures came from;
// the fetching is in usePortfolioData and the arithmetic in @/lib/portfolio-*.

// The two panels that take real time to arrive say what they are waiting on;
// the rest are plain skeletons, because a screen of competing progress bars is
// harder to read than one that points at the slow parts.
function LoadingColumn() {
  return (
    <div className="min-w-0 flex-1 px-6 py-[22px]">
      <Skeleton className="mb-[18px] h-[74px] rounded-xl" />
      <LoadingPulse className="mb-[18px] h-[340px]" statements={CHART_LOADING} />
      <div className="mb-[18px] flex gap-[18px]">
        <Skeleton className="h-[280px] flex-[0.85] rounded-xl" />
        <LoadingPulse className="h-[280px] flex-[1.45]" statements={FUNNEL_LOADING} />
      </div>
      <Skeleton className="h-[150px] rounded-xl" />
    </div>
  );
}

function EmptyState({ title, body }) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center px-6 py-[22px]">
      <div className="max-w-sm text-center">
        <p className="font-pd-display text-[15px] font-semibold text-pd-ink">{title}</p>
        <p className="mt-1.5 text-[12px] leading-[1.45] text-pd-body">{body}</p>
      </div>
    </div>
  );
}

/**
 * @param {string|null} [props.clientId] narrows every figure, and the suggestions and activity, to one client
 * @param {(name: string|null) => void} [props.onClientName] told the client's name once it is known
 * @param {boolean} [props.footSpace] leaves room at the foot for an ask bar floating over the page
 * @param {boolean} [props.showRail] the Suggestions / Activity column beside the page; Agency Ops leaves it out (it has a Suggestions tab)
 */
export function PortfolioDashboard({ clientId = null, onClientName, showRail = true, footSpace = false } = {}) {
  // The date preset picks the window every figure covers; granularity only
  // changes how finely the chart buckets that same window.
  // The date range and granularity chips live in the global top bar, so their
  // state sits above this page rather than in it.
  const { preset, granularity, setClientCount } = useDashboardControls();
  const [chartMetric, setChartMetric] = useState("leads");
  const [topMetric, setTopMetric] = useState(null);
  const [panel, setPanel] = useState("suggestions");

  const {
    clientCount,
    kpis,
    callInsights,
    funnel,
    leaderboards,
    chartMetrics,
    suggestions,
    activity,
    activityCount,
    loading,
    seriesLoading,
    callsLoading,
    error,
    hasClients,
    hasComparison,
    hasCallCentre,
    clientName,
    callCounts,
  } = usePortfolioData({ preset, granularity, chartMetric, clientId });

  useEffect(() => {
    onClientName?.(clientName ?? null);
  }, [clientName, onClientName]);

  // Optimistic rail state layered over what the hook fetched, so acting on a
  // card is immediate and a failed request puts it back.
  const [removed, setRemoved] = useState({});
  const [applied, setApplied] = useState([]);

  const visibleSuggestions = useMemo(
    () => suggestions.filter((s) => !removed[s.id]),
    [suggestions, removed]
  );
  const visibleActivity = useMemo(() => [...applied, ...activity], [applied, activity]);

  const { mutate: mutateCache } = useSWRConfig();

  const router = useRouter();

  const handleApply = useCallback(async (suggestion) => {
    setRemoved((prev) => ({ ...prev, [suggestion.id]: true }));
    const entry = {
      id: `applied-${suggestion.id}`,
      action: suggestion.title,
      client: suggestion.client,
      mode: "Approved",
      time: "just now",
    };
    setApplied((prev) => [entry, ...prev]);

    const result = await applySuggestionRequest(suggestion.id);
    if (suggestion.agent_id) revalidateAgentWork(mutateCache);
    if (!result) {
      setRemoved((prev) => ({ ...prev, [suggestion.id]: false }));
      setApplied((prev) => prev.filter((a) => a.id !== entry.id));
      toast.error("Couldn't apply that", { description: suggestion.title });
      return;
    }
    if (result.ok === false) {
      setRemoved((prev) => ({ ...prev, [suggestion.id]: false }));
      setApplied((prev) => prev.filter((a) => a.id !== entry.id));
      toast.warning("Not done", { description: result.blocked_reason?.message ?? suggestion.title });
      return;
    }

    // Some suggestions finish in another screen (scale a creative test opens the wizard).
    if (typeof result.redirect === "string" && result.redirect) {
      router.push(result.redirect);
      return;
    }

    const count = (result.succeeded ?? []).length;
    toast.success(count ? `Applied to ${count} ad${count === 1 ? "" : "s"}` : "Applied", {
      description: suggestion.title,
    });
  }, [mutateCache, router]);

  const handleDismiss = useCallback(async (suggestion) => {
    setRemoved((prev) => ({ ...prev, [suggestion.id]: true }));
    const ok = await dismissSuggestionRequest(suggestion.id);
    if (suggestion.agent_id) revalidateAgentWork(mutateCache);
    if (!ok) {
      setRemoved((prev) => ({ ...prev, [suggestion.id]: false }));
      toast.error("Couldn't dismiss that", { description: suggestion.title });
      return;
    }
    toast("Suggestion dismissed", { description: suggestion.title });
  }, [mutateCache]);

  // The title block lives in the top bar, which is above this page in the
  // tree and has no other way to learn the count.
  useEffect(() => {
    setClientCount(clientCount);
  }, [clientCount, setClientCount]);

  const kpiStats = useMemo(() => withPresentation(kpis, KPI_PRESENTATION), [kpis]);

  // Where no client in the portfolio has a dialler, the call-centre figures
  // are replaced by the grey placeholder rather than drawn as the zeroes they
  // sum to. Everything the placeholder touches is enumerated in
  // presentation.js — notably NOT the whole card: conversion rate is closes
  // over leads and stays real, and the funnel keeps three of its four stages.
  const callStats = useMemo(
    () =>
      withUnavailable(withPresentation(callInsights, CALL_PRESENTATION), {
        keys: CALL_CENTRE_STAT_KEYS,
        when: !hasCallCentre,
      }),
    [callInsights, hasCallCentre]
  );

  // Dimmed *after* the presentation table rather than before it: that table
  // hands the Called stage its amber tone, and applying it second would paint
  // the icon chip back in beside the grey dash.
  const funnelStages = useMemo(
    () =>
      withUnavailable(withPresentation(funnel, FUNNEL_PRESENTATION), {
        keys: CALL_CENTRE_FUNNEL_KEYS,
        // FunnelStepper's figure lives in `count`, not `value`.
        field: "count",
        when: !hasCallCentre,
      }),
    [funnel, hasCallCentre]
  );

  // Diagnosed from the very rows the funnel draws, so the verdict can never
  // name a stage the screen has just admitted it cannot see. withUnavailable
  // strips the deltas, and diagnoseFunnel only considers stages that carry
  // one — "Problem found: call coverage" for a portfolio with no call centre
  // would be a verdict about nothing.
  const diagnosis = useMemo(() => diagnoseFunnel(funnelStages), [funnelStages]);

  // The data hook also carries a cost-per-lead series for the newer screens;
  // this page has always offered four tabs, so it is left out here.
  const chartTabs = useMemo(
    () =>
      Object.entries(chartMetrics)
        .filter(([key]) => key !== "cpl")
        .map(([key, m]) => ({ key, tab: m.tab })),
    [chartMetrics]
  );

  const chart = useMemo(() => {
    const metric = chartMetrics[chartMetric] ?? chartMetrics.leads;
    if (!metric?.values?.length) return null;

    // The chart's headline delta is the same period-over-period figure the KPI
    // strip shows for that metric — one number, computed once.
    const kpi = kpis.find((k) => k.key === chartMetric);

    return {
      ...metric,
      subtitle: `${granularity} · ${metric.subtitle}`,
      pointValues: metric.values.map(
        (v) => `${metric.valuePrefix ?? ""}${Math.round(v).toLocaleString()}`
      ),
      direction: kpi?.direction,
      delta: kpi?.delta,
    };
  }, [chartMetrics, chartMetric, granularity, kpis]);

  const leaderboardMetrics = Object.keys(leaderboards);
  const activeTopMetric =
    topMetric && leaderboardMetrics.includes(topMetric) ? topMetric : leaderboardMetrics[0];

  const panels = [
    {
      key: "suggestions",
      label: "Suggestions",
      badge: visibleSuggestions.length,
      isEmpty: visibleSuggestions.length === 0,
      emptyMessage: "No suggestions right now",
      status: `${visibleSuggestions.length} suggestion${
        visibleSuggestions.length === 1 ? "" : "s"
      } outstanding`,
      render: () =>
        visibleSuggestions.map((suggestion) => (
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            onApply={handleApply}
            onDismiss={handleDismiss}
          />
        )),
    },
    {
      key: "activity",
      label: "Activity",
      badge: activityCount + applied.length,
      isEmpty: visibleActivity.length === 0,
      emptyMessage: "Nothing has happened yet",
      render: () => (
        <ul>
          {visibleActivity.map((entry) => (
            <ActivityRow key={entry.id} entry={entry} />
          ))}
        </ul>
      ),
    },
  ];

  return (
    <div
      className={`${pdFontClass} flex min-h-0 flex-1 flex-col overflow-hidden bg-pd-canvas`}
    >

      <div className="flex min-h-0 flex-1">
        {loading ? (
          <LoadingColumn />
        ) : error ? (
          <EmptyState
            title="Couldn't load your portfolio"
            body={`${error}. Nothing here is out of date — we just couldn't reach your client data.`}
          />
        ) : !hasClients ? (
          <EmptyState
            title="No active clients yet"
            body="Once a client group is connected and has Meta or GoHighLevel data, its figures roll up here."
          />
        ) : (
          <Stagger className={`pd-scrolly min-w-0 flex-1 px-6 pt-[22px] ${footSpace ? "pb-28" : "pb-[22px]"}`}>
            <StaggerItem><StatStrip stats={kpiStats} label="Portfolio KPIs" className="mb-[18px]" /></StaggerItem>

            {/* The Calls tab stays in the strip rather than being hidden: the
                reader picked a metric and deserves an answer about it, and a
                tab that quietly disappears when a client is onboarded a
                certain way is harder to explain than one that says why. */}
            <StaggerItem>
            {chartMetric === "calls" && !hasCallCentre ? (
              <CallCentreUnavailable
                className="mb-[18px] h-[340px]"
                title="No call data across your clients"
                body="None of your clients use a call centre, so there's no call volume to plot. Ad spend, leads and closes are unaffected."
              />
            ) : (chartMetric === "calls"
              ? callsLoading || chartMetrics.calls?.pending
              : seriesLoading) ? (
              <LoadingPulse
                className="mb-[18px] h-[340px]"
                statements={CHART_LOADING}
              />
            ) : chart ? (
              <TrendChart
                className="mb-[18px]"
                chart={chart}
                metrics={chartTabs}
                activeMetric={chartMetric}
                onMetricChange={setChartMetric}
                redrawKey={`${chartMetric}-${granularity}-${preset}`}
              />
            ) : (
              <PdCard className="mb-[18px]" title="Trend">
                <p className="py-8 text-center text-[12px] text-pd-faint">
                  {chartMetric === "calls"
                    ? "No dated calls in this window yet."
                    : "No dated leads in this window yet."}
                </p>
              </PdCard>
            )}

            </StaggerItem>

            <StaggerItem className="mb-[18px] flex gap-[18px]">
{/* One client: a ranking of clients has nothing to rank, so its
                  history book takes the place — what happened to it, and notes. */}
              {clientId ? (
                <ClientHistoryBook
                  className="flex min-w-0 flex-[0.85] flex-col [&>div]:flex-1"
                  clientId={clientId}
                  clientName={clientName}
                />
              ) : (
                            <PdCard
                className="min-w-0 flex-[0.85]"
                title="Top performing clients"
                action={
                  leaderboardMetrics.length > 0 && (
                    <PdMenu
                      size="sm"
                      label="Rank clients by"
                      value={activeTopMetric}
                      options={leaderboardMetrics}
                      onChange={setTopMetric}
                    />
                  )
                }
              >
                <Leaderboard
                  rows={leaderboards[activeTopMetric] ?? []}
                  emptyMessage={`No client has ${activeTopMetric.toLowerCase()} data in this window`}
                />
              </PdCard>
              )}

              <PdCard
                className="min-w-0 flex-[1.45]"
                title="Performance funnel"
                headerClassName="mb-[18px]"
              >
                <FunnelStepper stages={funnelStages} />
                <DiagnosticBanner
                  className="mt-5"
                  state={diagnosis.state}
                  title={diagnosis.title}
                  body={
                    hasComparison
                      ? diagnosis.body
                      : "Pick Today, Last 7 Days, This Month, This Quarter or This Year to compare against the period before it."
                  }
                />
              </PdCard>
            </StaggerItem>

            {/* The cells stay even when none of them can be filled in — the
                reader still needs to know which six figures Birdy tracks here,
                and an empty card answers "what am I missing out on?" with
                nothing at all. The heading note carries the reason and the way
                out of it. */}
            <StaggerItem>
            <PdCard
              title="Call insights"
              action={
                <span className="text-[12px] text-pd-faint">{callCentreScopeNote(callCounts)}</span>
              }
            >
              {!hasCallCentre && (
                <UnavailableNote
                  className="mb-3.5"
                  body="None of your clients use a call centre, so these figures have no source. Conversion rate is unaffected — it comes from your CRM."
                />
              )}
              <StatStrip stats={callStats} variant="separate" label="Call insights" />
            </PdCard>
            </StaggerItem>
          </Stagger>
        )}

        {showRail && (
          <SidePanel
            panels={panels}
            active={panel}
            onChange={setPanel}
            label="Rail panel"
          />
        )}
      </div>
    </div>
  );
}
