import { describe, it, expect } from "vitest";
import { describeSeries } from "../series-label";

const chart = (values, over = {}) => ({
  values,
  pointValues: values.map((v) => v.toLocaleString("en-GB")),
  tooltipLabels: values.map((_, i) => `${22 + i} Nov`),
  ...over,
});

describe("describeSeries", () => {
  it("names the series' own total and its low and high points, not the first and last readings", () => {
    const text = describeSeries(chart([480, 655, 412, 530, 600, 525, 500], { total: "3,702" }));
    expect(text).toBe("7 points plotted, 3,702 in total. Lowest 412 on 24 Nov, highest 655 on 23 Nov.");
    expect(text).not.toMatch(/from 480 to 500/);
  });

  it("handles a flat series, a single point and no data", () => {
    expect(describeSeries(chart([3, 3, 3], { total: "9" }))).toBe("3 points plotted, 9 in total. Every point is 3.");
    expect(describeSeries(chart([5], { total: "5" }))).toBe("1 point plotted, 5 in total.");
    expect(describeSeries(chart([]))).toBe("");
    expect(describeSeries(null)).toBe("");
  });

  it("leaves the total out when the chart states it elsewhere", () => {
    expect(describeSeries(chart([1, 2]))).toBe("2 points plotted. Lowest 1 on 22 Nov, highest 2 on 23 Nov.");
  });
});
