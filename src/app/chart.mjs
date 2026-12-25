// @ts-check

/**
 * SVG polyline points for a percentage chart of 590 by 140 units, newest value at the right
 * edge. A missing value ends one line and the next value starts another.
 * @param {(number | null | undefined)[]} values
 * @param {number} capacity How many values fill the full width.
 */
export function chartSegments(values, capacity) {
  /** @type {string[][]} */
  const lines = [[]];
  values.forEach((value, i) => {
    if (value == null) {
      lines.push([]);
      return;
    }
    const x = (590 / (capacity - 1)) * (capacity - values.length + i);
    const y = 138 - 1.36 * Math.min(100, Math.max(0, value));
    lines.at(-1)?.push(`${+x.toFixed(1)},${+y.toFixed(1)}`);
  });
  return lines.filter((line) => line.length).map((line) => line.join(" "));
}
