// What a trend chart says to a screen reader about the series it draws. It names the curve's own
// total and its low and high points with their dates, so it can be checked against the figure
// above the chart, instead of the first and last readings, which said nothing about the series.

/**
 * @param {{values: number[], pointValues?: string[], tooltipLabels?: string[], labels?: string[], total?: string}} chart
 * @param {string} [unit] what one point is ("point" by default: a point can be a day, a week or a month); pluralised with "s"
 * @returns {string} e.g. "7 points plotted, 3,702 in total. Lowest 412 on 22 Nov, highest 655 on 26 Nov."
 */
export function describeSeries(chart, unit = "point") {
  const values = Array.isArray(chart?.values) ? chart.values : [];
  if (!values.length) return "";
  const text = (i) => chart.pointValues?.[i] ?? String(values[i]);
  const when = (i) => chart.tooltipLabels?.[i] || chart.labels?.[i] || "";
  const at = (i) => (when(i) ? `${text(i)} on ${when(i)}` : text(i));
  let lo = 0;
  let hi = 0;
  values.forEach((v, i) => {
    if (v < values[lo]) lo = i;
    if (v > values[hi]) hi = i;
  });
  const count = `${values.length} ${unit}${values.length === 1 ? "" : "s"} plotted`;
  const total = chart.total ? `, ${chart.total} in total` : "";
  if (values.length === 1) return `${count}${total}.`;
  if (values[lo] === values[hi]) return `${count}${total}. Every point is ${text(0)}.`;
  return `${count}${total}. Lowest ${at(lo)}, highest ${at(hi)}.`;
}
