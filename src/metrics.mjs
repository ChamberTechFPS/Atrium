// Turns a PresentMon capture into one benchmark run.
//
// Average FPS counts the frames the game sent, like an in-game counter does. Slow frames are
// timed at the screen instead, because a frame that is late, dropped or part of a burst only
// matters once the player can see it.

/** Interval columns by PresentMon version, best first. 1.x writes "ms", 2.x writes "Ms". */
const SENT = ["msbetweenpresents", "frametime", "cpuframetime"];
const SHOWN = ["msbetweendisplaychange", "displayedtime"];
const FEWEST_FRAMES = 100;
const SLICES = 240;

const sum = (values) => values.reduce((total, value) => total + value, 0);

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The text of a CSV file. PowerShell's ">" saves UTF-16, so the byte order mark decides. */
export function decode(buffer) {
  const [first, second] = new Uint8Array(buffer.slice(0, 2));
  const encoding =
    first === 0xff && second === 0xfe
      ? "utf-16le"
      : first === 0xfe && second === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(buffer);
}

/** One line as cells. Quoted cells may contain the delimiter or doubled quotes. */
function cells(line, delimiter) {
  if (!line.includes('"')) return line.split(delimiter);
  const row = [];
  let cell = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') cell += line[++i];
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) {
      row.push(cell);
      cell = "";
    } else cell += char;
  }
  return [...row, cell];
}

/** Milliseconds, or NaN for "NA", blanks and dropped frames. Accepts decimal commas. */
function duration(text = "") {
  const value = Number(text.trim().replace(",", "."));
  return value > 0 && value < Infinity ? value : NaN;
}

/**
 * The swap chain that shows the game. Menus and overlays can have their own, so take the
 * chains that span the capture and pick the busiest.
 */
function mainChain(chains) {
  const spans = chains.map((chain) => ({
    ...chain,
    // The first interval started before the capture did.
    span: sum(chain.sent) - (chain.sent[0] ?? 0),
  }));
  const longest = Math.max(...spans.map((chain) => chain.span));
  return spans
    .filter((chain) => chain.span >= 0.9 * longest)
    .sort((a, b) => b.sent.length - a.sent.length)[0];
}

/** Every frame interval of one program, as sent by the game and as shown on screen. */
function readFrames(csv, exe) {
  const header = /^.*?\bApplication"?([,;\t]).*$/im.exec(csv);
  if (!header)
    throw Error(
      "No frame data found. Keep the game running while you record, or choose a CSV file saved by PresentMon.",
    );
  const [line, delimiter] = header;
  const names = cells(line, delimiter).map((name) => name.trim());
  const find = (options) =>
    options
      .map((option) => names.findIndex((name) => name.toLowerCase() === option))
      .find((index) => index >= 0) ?? -1;
  const application = find(["application"]),
    process = find(["processid"]),
    swapChain = find(["swapchainaddress"]),
    sent = find(SENT),
    shown = find(SHOWN);
  if (sent < 0)
    throw Error(
      "This CSV has no frame times Atrium can read. Save it again with PresentMon’s default columns.",
    );

  const wanted = exe.toLowerCase();
  const chains = new Map();
  const others = new Set();
  for (let at = header.index + line.length; at < csv.length;) {
    let end = csv.indexOf("\n", at);
    if (end < 0) end = csv.length;
    const row = cells(csv.slice(at, end), delimiter);
    at = end + 1;
    const program = row[application]?.trim();
    if (program?.toLowerCase() !== wanted) {
      if (program) others.add(program);
      continue;
    }
    const interval = duration(row[sent]);
    if (!interval) continue;
    const key = row[process] + "/" + row[swapChain];
    if (!chains.has(key)) chains.set(key, { sent: [], shown: [] });
    const chain = chains.get(key);
    chain.sent.push(interval);
    const visible = duration(row[shown]);
    if (visible) chain.shown.push(visible);
  }
  if (!chains.size && others.size)
    throw Error(
      `This file holds frames from ${[...others].slice(0, 3).join(", ")}, not from ${exe}. Choose that program as the game, then import the file again.`,
    );
  const { sent: sentFrames, shown: shownFrames } = chains.size
    ? mainChain([...chains.values()])
    : { sent: [], shown: [] };
  if (sentFrames.length < FEWEST_FRAMES)
    throw Error(
      `Only ${sentFrames.length} frames from ${exe}, and a run needs at least ${FEWEST_FRAMES}. Check the selected game and keep it in front.`,
    );
  return { sent: sentFrames, shown: shownFrames, column: names[sent] };
}

/** Usual and longest frame time in equal slices of the run, for the chart. */
function trace(intervals) {
  const slices = Array.from({ length: SLICES }, () => []);
  const total = sum(intervals);
  let at = 0;
  for (const interval of intervals) {
    const first = Math.floor((at / total) * SLICES);
    at += interval;
    // A freeze also fills every slice it covers, so it looks as long as it was.
    const next = Math.floor((at / total) * SLICES);
    for (let i = first; i < Math.max(next, first + 1); i++)
      slices[i].push(interval);
  }
  const round = (value) => +value.toFixed(2);
  return {
    usual: slices.map((slice) => round(median(slice))),
    longest: slices.map((slice) => round(Math.max(...slice))),
  };
}

/** Speed and smoothness of one program in a PresentMon CSV. */
export function measure(csv, exe) {
  const { sent, shown, column } = readFrames(csv, exe);
  const total = sum(sent);
  // Files saved without display tracking still give sound numbers from the game's side.
  const screen = sum(shown) >= 0.9 * total;
  const intervals = screen ? shown : sent;
  const slowest = [...intervals]
    .sort((a, b) => b - a)
    .slice(0, Math.ceil(intervals.length / 100));
  return {
    fps: (1000 * sent.length) / total,
    /** 1% low: average speed of the slowest 1% of frames. */
    low: (1000 * slowest.length) / sum(slowest),
    basis: screen ? "screen" : "game",
    metric: column,
    count: sent.length,
    seconds: total / 1000,
    usual: median(intervals),
    longest: slowest[0],
    /** Share of frames that reached the screen. */
    shown: screen ? Math.min(1, shown.length / sent.length) : undefined,
    trace: trace(intervals),
  };
}
