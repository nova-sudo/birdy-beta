// One word for "1 lead" against "2 leads", so a count never reads "1 new leads". Sales-hub copy and
// Bird's Eye use it for every count followed by its noun.

/**
 * The noun for a count: `one` for exactly 1 (after rounding, as the figure is shown), else `many`.
 * @param {number} n
 * @param {string} one "lead", "new lead"
 * @param {string} [many] defaults to `one` + "s"
 */
export function noun(n, one, many = `${one}s`) {
  return Math.round(Number(n) || 0) === 1 ? one : many;
}

/**
 * The count and its noun: plural(1, "new lead") is "1 new lead", plural(1240, "call") "1,240 calls".
 * @param {number} n
 * @param {string} one
 * @param {string} [many]
 * @param {(n: number) => string} [format] how the number is written; whole numbers with en-GB separators by default
 */
export function plural(n, one, many, format = (v) => Math.round(Number(v) || 0).toLocaleString("en-GB")) {
  return `${format(n)} ${noun(n, one, many)}`;
}
