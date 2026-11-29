import { describe, it, expect } from "vitest";

import { agencyCallGroups, overviewCountLine, sumCallStats, mergeDailyCalls, windowCallSeries, windowCallTotals } from "../saleshub-totals";

const clientGroups = [
  {
    id: "g1",
    hotprospector: {
      call_stats: { total_calls: 999, leads_with_calls: 50, transfers: 999 },
      daily_calls: [
        { date: "2026-08-13", calls: 5, inbound: 2, talk_min: 12, called: 3 },
        { date: "2026-08-20", calls: 4, inbound: 1, talk_min: 8, called: 1 },
      ],
    },
  },
  {
    id: "g2",
    hotprospector: {
      call_stats: { total_calls: 999, leads_with_calls: 20, transfers: 999 },
      daily_calls: [{ date: "2026-08-13", calls: 3, inbound: 0, talk_min: 6, called: 2 }],
    },
  },
];

describe("mergeDailyCalls", () => {
  it("sums same-date rows across scoped clients", () => {
    const merged = mergeDailyCalls(clientGroups, "all");
    const aug13 = merged.find((d) => d.date === "2026-08-13");

    expect(aug13).toEqual({ date: "2026-08-13", calls: 8, inbound: 2, talk_min: 18, called: 5 });
  });

  it("scopes to one client when selected", () => {
    const merged = mergeDailyCalls(clientGroups, "g2");

    expect(merged).toEqual([{ date: "2026-08-13", calls: 3, inbound: 0, talk_min: 6, called: 2 }]);
  });
});

describe("windowCallTotals", () => {
  it("sums only rows inside the window and derives outbound from calls minus inbound", () => {
    const totals = windowCallTotals(
      [
        { date: "2026-08-13", calls: 5, inbound: 2, talk_min: 12 },
        { date: "2026-01-01", calls: 100, inbound: 100, talk_min: 100 },
      ],
      "today"
    );

    // "today" excludes both rows on a fixed test date — the point here is
    // just that a window preset filters, not what it resolves to right now.
    expect(totals).toEqual({ calls: 0, inbound: 0, outbound: 0, talk: 0 });
  });

  it("includes everything under the all-time preset and derives outbound", () => {
    const totals = windowCallTotals(
      [
        { date: "2026-08-13", calls: 5, inbound: 2, talk_min: 12 },
        { date: "2026-01-01", calls: 3, inbound: 1, talk_min: 4 },
      ],
      "maximum"
    );

    expect(totals).toEqual({ calls: 8, inbound: 3, outbound: 5, talk: 16 });
  });

  it("returns zeros for a missing series rather than throwing", () => {
    expect(windowCallTotals(null, "maximum")).toEqual({ calls: 0, inbound: 0, outbound: 0, talk: 0 });
  });
});

describe("windowCallSeries", () => {
  it("lists the window's calls per day in date order, whatever order the rows arrived in", () => {
    const series = windowCallSeries(
      [
        { date: "2026-08-20", calls: 4, inbound: 1, talk_min: 8 },
        { date: "2026-08-13", calls: 5, inbound: 2, talk_min: 12 },
        { date: "2026-01-01", calls: 3, inbound: 1, talk_min: 4 },
      ],
      "maximum"
    );

    expect(series).toEqual([3, 5, 4]);
  });

  it("applies the same window the totals do, so a sparkline never shows days its figure left out", () => {
    // "today" excludes every fixed-date row, exactly as windowCallTotals does.
    expect(windowCallSeries([{ date: "2026-08-13", calls: 5 }], "today")).toEqual([]);
    expect(windowCallSeries(null, "maximum")).toEqual([]);
  });
});

describe("sumCallStats", () => {
  it("sources calls/inbound/outbound/talk from the daily series, not call_stats", () => {
    const totals = sumCallStats(clientGroups, "all", "maximum");

    // 12 calls across both clients' daily rows (5+3 on 08-13, 4 on 08-20) —
    // not call_stats' 999+999.
    expect(totals.calls).toBe(12);
    expect(totals.inbound).toBe(3);
    expect(totals.outbound).toBe(9);
  });

  it("still sources leads-called and transfers from call_stats, unchanged", () => {
    const totals = sumCallStats(clientGroups, "all", "maximum");

    expect(totals.called).toBe(70);
    expect(totals.transfers).toBe(1998);
  });

  it("counts a client off the windowed daily calls, as the Dashboard keeps its rows", () => {
    expect(sumCallStats(clientGroups, "all", "maximum").clients).toBe(2);
    // call_stats says 999 but the window's days have no calls: not counted, as the Dashboard drops the row.
    const quiet = { id: "g3", hotprospector: { call_stats: { total_calls: 999 }, daily_calls: [] } };
    expect(sumCallStats([...clientGroups, quiet], "all", "maximum").clients).toBe(2);
  });
});

describe("the agency's call set (QA round 3, F5)", () => {
  const paused = { id: "p", client_status: "Inactive", hotprospector: { call_stats: { total_calls: 1, leads_with_calls: 1 }, daily_calls: [{ date: "2026-08-13", calls: 1, inbound: 0, talk_min: 1, called: 1 }] } };
  const noDialler = { id: "n", call_log_provider: "none", hotprospector: { call_stats: { total_calls: 9, leads_with_calls: 9 }, daily_calls: [{ date: "2026-08-13", calls: 9, inbound: 0, talk_min: 9, called: 9 }] } };

  it("is the active clients with a call centre", () => {
    expect(agencyCallGroups([...clientGroups, paused, noDialler]).map((g) => g.id)).toEqual(["g1", "g2"]);
  });

  it("leaves a paused client and one with no call centre out of the agency totals, not out of its own", () => {
    const all = sumCallStats([...clientGroups, paused, noDialler], "all", "maximum");
    expect(all).toMatchObject({ clients: 2, calls: 12, called: 70 });
    expect(mergeDailyCalls([...clientGroups, paused, noDialler], "all").find((d) => d.date === "2026-08-13").calls).toBe(8);
    expect(sumCallStats([...clientGroups, paused], "p", "maximum").calls).toBe(1);
  });

  it("says what the Dashboard's rows count", () => {
    expect(overviewCountLine(19, 20)).toBe("19 of 20 active clients with a call centre made calls in this range");
    expect(overviewCountLine(1, 1)).toBe("1 active client with a call centre, all with calls in this range");
  });
});
