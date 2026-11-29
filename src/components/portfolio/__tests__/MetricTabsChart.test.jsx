import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricTabsChart } from "../MetricTabsChart";

describe("MetricTabsChart's screen-reader summary", () => {
  it("describes the plotted series by its total and extremes", () => {
    const values = [480, 655, 412, 530, 600, 525, 500];
    const chart = {
      title: "Calls", subtitle: "Last 7 days · Calls per day", total: "3,702", values,
      labels: values.map((_, i) => `${22 + i} Nov`), tooltipLabels: values.map((_, i) => `${22 + i} Nov`), pointValues: values.map(String),
    };
    render(<MetricTabsChart tabs={[{ key: "calls", label: "Calls", value: "3,702" }]} activeKey="calls" chart={chart} />);
    expect(screen.getByText(/7 points plotted, 3,702 in total\. Lowest 412 on 24 Nov, highest 655 on 23 Nov\./)).toBeInTheDocument();
    expect(screen.queryByText(/data points, from/)).toBeNull();
  });
});
