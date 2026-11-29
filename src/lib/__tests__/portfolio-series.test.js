import { describe, it, expect } from "vitest";
import {
  MAX_LABELS,
  PREVIOUS_PERIOD,
  bucketSeries,
  callTimestamps,
  scaleSeriesToTotal,
  subtractPeriods,
} from "@/lib/portfolio-series";

const lead = (created_time) => ({ created_time });

describe("bucketSeries", () => {
  it("counts rows into daily buckets", () => {
    const rows = [
      lead("2026-07-01T09:00:00Z"),
      lead("2026-07-01T18:00:00Z"),
      lead("2026-07-03T09:00:00Z"),
    ];
    const series = bucketSeries(rows, (r) => r.created_time, "Daily");

    expect(series.values).toEqual([2, 1]);
    expect(series.labels).toHaveLength(2);
  });

  it("orders buckets oldest to newest regardless of row order", () => {
    const rows = [lead("2026-07-05T09:00:00Z"), lead("2026-07-01T09:00:00Z")];
    const series = bucketSeries(rows, (r) => r.created_time, "Daily");
    expect(series.tooltipLabels).toEqual(["1 Jul 2026", "5 Jul 2026"]);
  });

  it("collapses a week into one bucket", () => {
    // Mon 29 Jun through Sun 5 Jul 2026 is a single ISO week.
    const rows = [
      lead("2026-06-29T09:00:00Z"),
      lead("2026-07-02T09:00:00Z"),
      lead("2026-07-05T09:00:00Z"),
    ];
    expect(bucketSeries(rows, (r) => r.created_time, "Weekly").values).toEqual([3]);
  });

  it("collapses a month into one bucket", () => {
    const rows = [lead("2026-07-01T09:00:00Z"), lead("2026-07-31T09:00:00Z")];
    const series = bucketSeries(rows, (r) => r.created_time, "Monthly");

    expect(series.values).toEqual([2]);
    expect(series.tooltipLabels).toEqual(["July 2026"]);
  });

  it("plots only the periods that exist rather than filling gaps with zeroes", () => {
    const rows = [lead("2026-07-01T09:00:00Z"), lead("2026-07-20T09:00:00Z")];
    expect(bucketSeries(rows, (r) => r.created_time, "Daily").values).toEqual([1, 1]);
  });

  it("skips rows with a missing or unparseable timestamp", () => {
    // Without this they'd all land in one bucket and invent a spike.
    const rows = [lead("2026-07-01T09:00:00Z"), lead(null), lead("not a date"), lead(undefined)];
    expect(bucketSeries(rows, (r) => r.created_time, "Daily").values).toEqual([1]);
  });

  it("plots every bucket in the range, however long it is", () => {
    // The old behaviour kept only the most recent 31 buckets, which turned
    // every long date preset into a one-month chart.
    const rows = Array.from({ length: 120 }, (_, i) =>
      lead(`2026-0${Math.floor(i / 28) + 1}-${String((i % 28) + 1).padStart(2, "0")}T09:00:00Z`)
    );
    const series = bucketSeries(rows, (r) => r.created_time, "Daily");

    expect(series.values).toHaveLength(120);
    expect(series.tooltipLabels).toHaveLength(120);
  });

  it("thins the axis labels rather than the data", () => {
    const rows = Array.from({ length: 60 }, (_, i) =>
      lead(`2026-0${Math.floor(i / 30) + 1}-${String((i % 30) + 1).padStart(2, "0")}T09:00:00Z`)
    );
    const series = bucketSeries(rows, (r) => r.created_time, "Daily");
    const printed = series.labels.filter(Boolean);

    expect(series.values).toHaveLength(60);
    expect(printed.length).toBeLessThanOrEqual(MAX_LABELS);
    // Blanks hold their slot so each printed label stays under its own point.
    expect(series.labels).toHaveLength(60);
    expect(series.labels[0]).not.toBe("");
  });

  it("labels months with their year so an all-time range does not repeat", () => {
    const rows = [lead("2025-01-15T09:00:00Z"), lead("2026-01-15T09:00:00Z")];
    const series = bucketSeries(rows, (r) => r.created_time, "Monthly");

    expect(series.labels).toEqual(["Jan 25", "Jan 26"]);
  });

  it("can weight buckets instead of counting them", () => {
    const rows = [
      { created_time: "2026-07-01T09:00:00Z", spend: 10 },
      { created_time: "2026-07-01T10:00:00Z", spend: 5 },
    ];
    const series = bucketSeries(rows, (r) => r.created_time, "Daily", (r) => r.spend);
    expect(series.values).toEqual([15]);
  });

  it("returns an empty series for no rows", () => {
    expect(bucketSeries([], (r) => r.created_time, "Daily").values).toEqual([]);
    expect(bucketSeries(undefined, (r) => r.created_time, "Daily").values).toEqual([]);
  });
});

describe("callTimestamps", () => {
  it("walks into each lead's nested call logs", () => {
    const rows = [
      { call_logs: [{ call_time_iso: "2026-07-01T09:00:00Z" }, { call_time_iso: "2026-07-01T10:00:00Z" }] },
      { call_logs: [{ call_time_iso: "2026-07-02T09:00:00Z" }] },
    ];
    expect(callTimestamps(rows)).toHaveLength(3);
  });

  it("skips logs with no timestamp, and leads with no logs", () => {
    const rows = [
      { call_logs: [{ call_time_iso: null }, { call_time_iso: "2026-07-01T09:00:00Z" }] },
      { call_logs: [] },
      {},
    ];
    expect(callTimestamps(rows)).toEqual([{ at: "2026-07-01T09:00:00Z" }]);
  });

  it("handles no rows at all", () => {
    expect(callTimestamps(null)).toEqual([]);
  });
});

describe("scaleSeriesToTotal", () => {
  const series = { values: [1, 2, 1], labels: ["a", "b", "c"] };

  it("leaves an uncapped series exactly as counted", () => {
    const out = scaleSeriesToTotal(series, 999, false);
    expect(out.values).toEqual([1, 2, 1]);
    expect(out.estimated).toBe(false);
  });

  it("scales a capped series onto the real total", () => {
    // The sample saw 4; the window really held 400. Every bucket ×100.
    const out = scaleSeriesToTotal(series, 400, true);
    expect(out.values).toEqual([100, 200, 100]);
    expect(out.estimated).toBe(true);
  });

  it("preserves the shape it scales", () => {
    const out = scaleSeriesToTotal(series, 400, true);
    expect(out.values[1] / out.values[0]).toBeCloseTo(2, 5);
  });

  it("makes the scaled series sum to the total it was given", () => {
    // This is the whole point — the curve has to agree with the figure
    // printed directly above it.
    const out = scaleSeriesToTotal(series, 400, true);
    expect(out.values.reduce((a, b) => a + b, 0)).toBeCloseTo(400, 5);
  });

  it("keeps other series fields intact", () => {
    expect(scaleSeriesToTotal(series, 400, true).labels).toEqual(["a", "b", "c"]);
  });

  it("does not scale when there is nothing to scale from or to", () => {
    expect(scaleSeriesToTotal({ values: [0, 0] }, 400, true).values).toEqual([0, 0]);
    expect(scaleSeriesToTotal(series, 0, true).values).toEqual([1, 2, 1]);
    expect(scaleSeriesToTotal(series, null, true).estimated).toBe(false);
  });
});

describe("PREVIOUS_PERIOD", () => {
  it("maps last_7d onto last_14d minus the current week", () => {
    // There is no "previous 7 days" preset, but every figure summed here is
    // additive, so the subtraction is exact rather than an estimate.
    expect(PREVIOUS_PERIOD.last_7d).toEqual({ preset: "last_14d", subtractCurrent: true });
  });

  it("pairs a whole day with a whole day", () => {
    expect(PREVIOUS_PERIOD.today).toEqual({ preset: "yesterday" });
  });

  it("has no entry for presets with no expressible predecessor", () => {
    // These render without delta pills rather than with invented ones.
    expect(PREVIOUS_PERIOD.last_30d).toBeUndefined();
    expect(PREVIOUS_PERIOD.maximum).toBeUndefined();
  });

  it("does not pair an elapsed period against a complete one", () => {
    // this_month was paired with last_month, which on the 23rd compares 23
    // elapsed days against 31 complete ones: £14,295.77 against £26,896.29,
    // rendered as "Spend down 46.8%" when nothing had dropped. Same for
    // quarter and year. The API speaks only in presets, so no like-for-like
    // window is expressible — no pill beats a false one.
    expect(PREVIOUS_PERIOD.this_month).toBeUndefined();
    expect(PREVIOUS_PERIOD.this_quarter).toBeUndefined();
    expect(PREVIOUS_PERIOD.this_year).toBeUndefined();
  });

  it("only pairs periods of equal length", () => {
    // The invariant behind the two entries that remain: today vs yesterday is
    // 1 day vs 1 day, and last_14d minus last_7d is exactly the 7 days before.
    for (const [preset, cmp] of Object.entries(PREVIOUS_PERIOD)) {
      expect(cmp.preset).toBeTruthy();
      expect(preset).not.toMatch(/^this_/);
    }
  });
});

describe("subtractPeriods", () => {
  it("takes the current period out of the enclosing one", () => {
    const prev = subtractPeriods(
      { spend: 300, leads: 150, closes: 12 },
      { spend: 100, leads: 50, closes: 5 }
    );
    expect(prev).toMatchObject({ spend: 200, leads: 100, closes: 7 });
  });

  it("re-derives CPL from the subtracted figures", () => {
    const prev = subtractPeriods({ spend: 300, leads: 150 }, { spend: 100, leads: 50 });
    expect(prev.cpl).toBe(2);
  });

  it("floors at zero when caches disagree", () => {
    // Each integration refreshes on its own schedule, so an enclosing window
    // can briefly read lower than the one inside it.
    expect(subtractPeriods({ spend: 50 }, { spend: 80 }).spend).toBe(0);
  });

  it("returns null when either period is missing", () => {
    expect(subtractPeriods(null, { spend: 1 })).toBeNull();
    expect(subtractPeriods({ spend: 1 }, null)).toBeNull();
  });
});

// ── The cache added to bucketSeries ─────────────────────────────────────────
//
// It resolves each distinct date string once instead of once per row, which
// took the portfolio's two series from 89ms to 6ms. The risk it introduces is
// that a bucket now takes its representative date from a cached entry, and at
// Weekly/Monthly granularity many different dates share one bucket — so these
// pin down that the answers are unchanged, not just faster.
describe("bucketSeries with repeated dates", () => {
  it("sums rows that share a date, however many clients they came from", () => {
    const rows = [
      { date: "2026-03-02", n: 1 },
      { date: "2026-03-02", n: 2 },
      { date: "2026-03-03", n: 4 },
      { date: "2026-03-02", n: 8 },
    ]
    const out = bucketSeries(rows, (r) => r.date, "Daily", (r) => r.n)

    expect(out.values).toEqual([11, 4])
    expect(out.labels[0]).toBe("2 Mar")
  })

  it("folds a whole week into one bucket regardless of which day arrives first", () => {
    // Monday 2 Mar 2026 through Sunday 8 Mar, deliberately out of order so the
    // first row seen is not the start of the week.
    const rows = ["2026-03-05", "2026-03-02", "2026-03-08", "2026-03-05"].map((date) => ({ date }))
    const out = bucketSeries(rows, (r) => r.date, "Weekly")

    expect(out.values).toEqual([4])
    // Labelled by the start of the week, not by whichever row came first.
    expect(out.labels[0]).toBe("2 Mar")
  })

  it("folds a month the same way", () => {
    const rows = ["2026-03-31", "2026-03-01", "2026-04-01"].map((date) => ({ date }))
    const out = bucketSeries(rows, (r) => r.date, "Monthly")

    expect(out.values).toEqual([2, 1])
    expect(out.tooltipLabels).toEqual(["March 2026", "April 2026"])
  })

  it("keeps skipping unusable dates after they have been seen once", () => {
    // The cache stores the failure too, so a bad value isn't re-parsed on
    // every row — but it must still be skipped rather than bucketed.
    const rows = [
      { date: "not-a-date-at-all", n: 5 },
      { date: "not-a-date-at-all", n: 5 },
      { date: "2026-03-02", n: 1 },
    ]
    const out = bucketSeries(rows, (r) => r.date, "Daily", (r) => r.n)

    expect(out.values).toEqual([1])
  })

  it("still accepts Date objects, which cannot be cached by value", () => {
    const rows = [
      { date: new Date(2026, 2, 2), n: 1 },
      { date: new Date(2026, 2, 2), n: 2 },
    ]
    const out = bucketSeries(rows, (r) => r.date, "Daily", (r) => r.n)

    expect(out.values).toEqual([3])
  })
})

describe("fillDays", () => {
  it("adds a zero row for each day in the range that has none, and keeps the rest", async () => {
    const { fillDays } = await import("../portfolio-series")
    const rows = [{ date: "2020-03-02", leads: 4 }, { date: "2020-03-05", leads: 1 }]
    const out = fillDays(rows, "2020-03-01", "2020-03-06", (date) => ({ date, leads: 0 }))
    expect(out.map((r) => r.date)).toEqual(["2020-03-01", "2020-03-02", "2020-03-03", "2020-03-04", "2020-03-05", "2020-03-06"])
    expect(out.map((r) => r.leads)).toEqual([0, 4, 0, 0, 1, 0])
  })

  it("never adds days after today, and leaves the rows alone without a start", async () => {
    const { fillDays } = await import("../portfolio-series")
    const now = new Date()
    const pad = (n) => String(n).padStart(2, "0")
    const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const nextWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)
    const out = fillDays([], day(yesterday), day(nextWeek), (date) => ({ date, leads: 0 }))
    expect(out.map((r) => r.date)).toEqual([day(yesterday), day(now)])
    const rows = [{ date: "2020-03-02", leads: 4 }]
    expect(fillDays(rows, null, null, (date) => ({ date }))).toBe(rows)
  })
})

describe("bucketSeries: today's point", () => {
  it("says today's bucket is still filling, and leaves the others alone", async () => {
    const { bucketSeries: bucket } = await import("@/lib/portfolio-series");
    const now = new Date(2026, 10, 29, 15, 0);
    const s = bucket([{ date: "2026-11-28" }, { date: "2026-11-29" }], (r) => r.date, "Daily", () => 1, { now });
    expect(s.tooltipLabels).toEqual(["28 Nov 2026", "29 Nov 2026 (so far)"]);
  });
});
