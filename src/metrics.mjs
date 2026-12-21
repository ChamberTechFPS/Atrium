// PresentMon 1.x uses MsBetweenPresents. 2.x uses FrameTime.
export function measure(csv, exe) {
  const lines = csv.trim().split(/\r?\n/);
  const cells = (line) =>
    line.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
  const header = lines.findIndex(
    (l) => l.includes("Application,") || l.includes('"Application",'),
  );
  if (header < 0)
    throw Error(
      "No frame data. Check the game executable and keep the game running during capture.",
    );
  const fields = cells(lines[header]);
  const app = fields.indexOf("Application"),
    pid = fields.indexOf("ProcessID"),
    chain = fields.indexOf("SwapChainAddress");
  const ms = fields.findIndex((f) =>
    ["MsBetweenPresents", "FrameTime", "CPUFrameTime"].includes(f),
  );
  if (ms < 0) throw Error("This CSV needs a PresentMon frame time column.");
  const groups = new Map();
  for (const line of lines.slice(header + 1)) {
    const r = cells(line),
      t = Number(r[ms]);
    if (
      r[app]?.toLowerCase() !== exe.toLowerCase() ||
      !Number.isFinite(t) ||
      t <= 0
    )
      continue;
    const key = r[pid] + "/" + r[chain];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const frames = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  if (!frames || frames.length < 100)
    throw Error(
      "Need at least 100 frames from " +
        exe +
        ". Check the selected executable and try again.",
    );
  const avg = (a) => a.reduce((s, t) => s + t, 0) / a.length;
  const time = avg(frames);
  // Store peaks in chronological order so a single long frame stays visible.
  const stride = Math.ceil(frames.length / 256);
  const peaks = [];
  for (let i = 0; i < frames.length; i += stride)
    peaks.push(+Math.max(...frames.slice(i, i + stride)).toFixed(3));
  frames.sort((a, b) => b - a);
  return {
    fps: 1000 / time,
    low: 1000 / avg(frames.slice(0, Math.ceil(frames.length / 100))),
    tail:
      frames.length >= 1000
        ? 1000 / avg(frames.slice(0, Math.ceil(frames.length / 1000)))
        : null,
    peaks,
    stride,
    metric: fields[ms],
    time,
    count: frames.length,
  };
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function verdict(before, after) {
  if (!before.length || !after.length)
    return "Add runs on both sides to compare.";
  const runs = [...before, ...after];
  if (
    new Set(runs.map((r) => r.conditions)).size > 1 ||
    new Set(runs.map((r) => r.metric)).size > 1
  )
    return "Conditions or metrics differ. Review selected runs before drawing conclusions.";
  const durations = runs.map((r) => r.count * r.time);
  if (Math.max(...durations) > 1.2 * Math.min(...durations))
    return "Capture lengths differ by over 20%. Retest the same segment.";
  if (Math.min(before.length, after.length) < 3)
    return "Preliminary comparison. Aim for three runs per side.";
  if (!runs.every((r) => r.scenario?.trim()))
    return "No scene recorded. Confirm test conditions before comparing.";
  const trend = (key) => {
    const l = before.map((r) => r[key]),
      r = after.map((r) => r[key]);
    return Math.max(...l) < Math.min(...r)
      ? 1
      : Math.min(...l) > Math.max(...r)
        ? -1
        : 0;
  };
  const fps = trend("fps"),
    low = trend("low");
  if (!fps && !low) return "No clear change. Both FPS ranges overlap.";
  const direction = (value) =>
    value > 0 ? "higher" : value < 0 ? "lower" : "inconclusive";
  return (
    "Average FPS " +
    direction(fps) +
    " · 1% low " +
    direction(low) +
    ". Compare the individual runs below."
  );
}
