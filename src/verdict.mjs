// Decides what a set of before and after runs can honestly claim.

export const RUNS_NEEDED = 3;
const SHORTEST_SECONDS = 20;
const LENGTH_TOLERANCE = 1.1;
/** A change counts only when its whole likely range is at least this far from zero. */
const MARGIN = 0.01;
/** A change in average FPS up to this many percent goes unnoticed. */
const UNNOTICED = 3;
/** Student's t, two-sided 95%, by degrees of freedom. */
const T95 = [
  [2, 4.303],
  [3, 3.182],
  [4, 2.776],
  [5, 2.571],
  [6, 2.447],
  [8, 2.306],
  [10, 2.228],
  [15, 2.131],
  [30, 2.042],
  [Infinity, 1.96],
];

const percent = (value) => Math.abs(value) + "%";
const signed = (value) =>
  (value < 0 ? "−" : value > 0 ? "+" : "") + percent(value);
/** The likely range in whole percent, rounded outward so it never looks tighter than it is. */
const wholeRange = ({ low, high }) => [
  Math.floor(+(100 * low).toFixed(6)),
  Math.ceil(+(100 * high).toFixed(6)),
];
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const list = (items) =>
  items.length < 2
    ? items.join("")
    : items.slice(0, -1).join(", ") + " and " + items.at(-1);

function t95(freedom) {
  const next = T95.findIndex(([limit]) => freedom <= limit);
  if (next < 1) return T95[0][1];
  const [from, high] = T95[next - 1],
    [to, low] = T95[next];
  const share = (1 / from - 1 / freedom) / (1 / from - 1 / to);
  return high + share * (low - high);
}

function logs(runs, figure) {
  const values = runs.map((run) => Math.log(run[figure]));
  const mean =
    values.reduce((total, value) => total + value, 0) / values.length;
  const spread =
    values.reduce((total, value) => total + (value - mean) ** 2, 0) /
    (values.length - 1);
  return { mean, error: spread / values.length, freedom: values.length - 1 };
}

/**
 * How much a figure changed, with its likely range: Welch's 95% interval on the logarithms.
 * Runs vary in proportion to their speed, and the two sides may be unequally steady.
 */
export function change(beforeRuns, afterRuns, figure) {
  const before = logs(beforeRuns, figure),
    after = logs(afterRuns, figure);
  const error = before.error + after.error;
  const reach = error
    ? Math.sqrt(error) *
      t95(
        error ** 2 /
          (before.error ** 2 / before.freedom +
            after.error ** 2 / after.freedom),
      )
    : 0;
  const middle = after.mean - before.mean;
  const by = Math.expm1(middle),
    low = Math.expm1(middle - reach),
    high = Math.expm1(middle + reach);
  return {
    by,
    low,
    high,
    call: low > MARGIN ? "up" : high < -MARGIN ? "down" : "unclear",
  };
}

/** "up 6% (4% to 8%)", or the range a change could still hide in. */
export function describeChange(change) {
  const [low, high] = wholeRange(change);
  if (change.call === "unclear")
    return `no clear change (${signed(low)} to ${signed(high)})`;
  const [least, most] = change.call === "down" ? [high, low] : [low, high];
  return `${change.call} ${percent(Math.round(100 * change.by))} (${percent(least)} to ${percent(most)})`;
}

/** One figure for a set of runs. The geometric mean, so it agrees with the change in percent. */
export const typical = (runs, figure) => Math.exp(logs(runs, figure).mean);

/** What differs between the runs, as text, or null when every known value agrees. */
function difference(before, after, read, later = "after") {
  const known = (runs) => [
    ...new Set(runs.map(read).filter((value) => value != null && value !== "")),
  ];
  const left = known(before),
    right = known(after);
  const all = [...new Set([...left, ...right])];
  if (all.length < 2) return null;
  return left.length === 1 && right.length === 1
    ? `${left[0]} before, ${right[0]} ${later}.`
    : `${list(all)}.`;
}

const sources = {
  Live: "recorded here",
  CSV: "imported from a file",
};
export const sourceName = (source) =>
  sources[source] ?? "saved by Atrium " + source;

/** A CSV file says nothing about the PC it came from, so that check is left to the reader. */
const unchecked = (runs) =>
  runs.some((run) => run.source !== "Live")
    ? "Atrium can’t see the resolution, driver or game version of imported runs. Make sure both sides used the same."
    : "";

/** Runs carried over from another test were measured earlier than a reader would think. */
const carriedOver = (before) =>
  before.some((run) => run.reused)
    ? "The before runs are the after runs of an earlier test."
    : "";

const scene = (run) => run.scenario.trim().replace(/\s+/g, " ").toLowerCase();

/** What Atrium can also check before a recording: the difference, how to read it, and what to do. */
const pcChecks = {
  refresh: [
    "different refresh rates",
    (run) => run.setup.refresh && `${run.setup.refresh} Hz`,
    "Set the refresh rate back and record the side that differs again.",
  ],
  driver: [
    "different graphics drivers",
    (run) => run.setup.driver,
    "A driver can change the speed on its own. Record new before runs with the driver you have now.",
  ],
  windows: [
    "different Windows versions",
    (run) => run.setup.windows,
    "Record new before runs on the Windows version you have now.",
  ],
};

/**
 * What changed on this PC since the before runs, as text. Empty when nothing did, or nobody knows.
 * @param {import("./Benchmark").Run[]} before @param {import("./Benchmark").Run["setup"]} setup
 */
export function changedSince(before, setup) {
  const now = [{ setup }];
  const changes = Object.values(pcChecks).flatMap(([issue, read]) => {
    // Before runs that already differ from each other are the verdict's business.
    if (!read(now[0]) || difference(before, [], read)) return [];
    const found = difference(before, now, read, "now");
    return found ? [`${issue} (${found.slice(0, -1)})`] : [];
  });
  return list(changes);
}

/** Everything that makes a comparison unfair, and what to do about it. */
function findProblems(before, after) {
  const runs = [...before, ...after];
  const problems = [];
  if (runs.length < 2) return problems;
  const differs = (issue, read, redo) => {
    const found = difference(before, after, read);
    if (found) problems.push({ issue, found, redo });
  };
  const origins = [...new Set(runs.map((run) => sourceName(run.source)))];
  if (origins.length > 1)
    problems.push({
      issue: "different sources",
      found: `Some were ${origins[0]}, others ${origins[1]}.`,
      redo: "Compare recorded runs with recorded runs, or imported files with imported files.",
    });
  const unnamed = runs.filter((run) => !scene(run)).length;
  if (unnamed)
    problems.push({
      issue: "no scene note",
      found: `${plural(unnamed, "run")} without one, so nothing says these runs show the same scene.`,
      redo: "Name the scene in the recording panel. If these runs show it, add the note to them.",
      unnamed: true,
    });
  else if (new Set(runs.map(scene)).size > 1)
    differs(
      "different scenes",
      (run) => `“${run.scenario.trim()}”`,
      "Record both sides in the same scene.",
    );
  const seconds = runs.map((run) => run.seconds);
  const shortest = Math.min(...seconds),
    longest = Math.max(...seconds);
  if (shortest < SHORTEST_SECONDS)
    problems.push({
      issue: "too short",
      found: `The shortest run lasts ${plural(Math.round(shortest), "second")}.`,
      redo: `Use runs of at least ${SHORTEST_SECONDS} seconds. Atrium’s own recordings last 30.`,
    });
  if (longest > LENGTH_TOLERANCE * shortest)
    problems.push({
      issue: "different lengths",
      found: `They last from ${Math.round(shortest)} to ${Math.round(longest)} seconds.`,
      redo: "Record the same part of the game for the same time on both sides.",
    });
  differs(
    "different resolutions",
    (run) => run.setup.resolution,
    "Set the resolution back and record the side that differs again.",
  );
  differs(...pcChecks.refresh);
  differs(...pcChecks.driver);
  differs(
    "different game versions",
    (run) => run.setup.game,
    "An update can change the speed on its own. Record new before runs on the current version.",
  );
  differs(...pcChecks.windows);
  const timing = (run) =>
    run.basis === "screen" ? "screen" : (run.metric ?? "").toLowerCase();
  if (new Set(runs.map(timing)).size > 1)
    problems.push({
      issue: "different frame data",
      found: "The files time their frames in different ways.",
      redo: "Import the older files again, or save all of them with the same PresentMon options.",
    });
  return problems;
}

/** What to record next, given how many runs each side has. */
function nextStep(before, after) {
  const needBefore = Math.max(0, RUNS_NEEDED - before),
    needAfter = Math.max(0, RUNS_NEEDED - after);
  if (!needBefore)
    return after
      ? `Record ${plural(needAfter, "more after run")} of the same scene.`
      : `Now make one change, then record ${plural(needAfter, "after run")} of the same scene.`;
  if (!after)
    return `Record ${plural(needBefore, before ? "more before run" : "before run")} of the same scene, then make one change.`;
  return (
    "So few runs can’t tell a real change from normal variation. " +
    `Undo the change and record ${plural(needBefore, "more before run")}` +
    (needAfter
      ? `, then apply it again and record ${plural(needAfter, "more after run")}.`
      : ".")
  );
}

const headlines = {
  "up up": "Faster and smoother",
  "up unclear": "Faster",
  "up down": "Faster, but less smooth",
  "unclear up": "Smoother",
  "unclear unclear": "No clear change",
  "unclear down": "Less smooth",
  "down up": "Slower, but smoother",
  "down unclear": "Slower",
  "down down": "Slower and less smooth",
};

/** Why nothing stands out, and whether more runs could show it. */
function explainNoChange(average, runs) {
  const speeds = runs.map((run) => run.fps);
  const slowest = Math.min(...speeds),
    fastest = Math.max(...speeds);
  if (fastest < 1.005 * slowest)
    return `Every run sits at ${Math.round(fastest)} FPS. If a frame cap is on, turn it off to measure speed.`;
  const [low, high] = wholeRange(average);
  const most = Math.max(-low, high);
  if (most <= UNNOTICED)
    return `If the average changed at all, it was by less than ${most}%. You would not notice that.`;
  const bound = (value) =>
    value ? percent(value) + (value < 0 ? " lower" : " higher") : "unchanged";
  return `Your runs vary so much that the average could be anywhere from ${bound(low)} to ${bound(high)}. Close background apps, let the game warm up and record more runs to narrow it down.`;
}

/**
 * The verdict on a comparison. Speed (average FPS) and smoothness (1% low) are judged
 * separately, and neither is judged before both sides have enough comparable runs.
 */
export function compare(before, after) {
  const earlier = carriedOver(before);
  const waiting = {
    average: null,
    smoothness: null,
    problems: [],
    note: "",
    earlier,
  };
  const problems = findProblems(before, after);
  if (problems.length)
    return {
      ...waiting,
      state: "invalid",
      tone: "warn",
      headline: `Can’t compare these runs: ${list(problems.map((problem) => problem.issue))}`,
      detail: "",
      problems,
    };
  if (Math.min(before.length, after.length) < RUNS_NEEDED) {
    const have = (runs) =>
      `${Math.min(runs.length, RUNS_NEEDED)} of ${RUNS_NEEDED}`;
    return {
      ...waiting,
      state: "waiting",
      tone: "neutral",
      headline: `Not enough runs yet: ${have(before)} before, ${have(after)} after`,
      detail: nextStep(before.length, after.length),
    };
  }
  const average = change(before, after, "fps"),
    smoothness = change(before, after, "low");
  const calls = [average.call, smoothness.call];
  const claims = [
    average.call !== "unclear" && "average " + describeChange(average),
    smoothness.call !== "unclear" && "1% low " + describeChange(smoothness),
  ].filter(Boolean);
  const steadyAverage =
    claims.length === 1 && average.call === "unclear"
      ? Math.abs(average.by) < 0.02
        ? ", same average"
        : ", average unclear"
      : "";
  return {
    state: "judged",
    tone: calls.includes("up")
      ? calls.includes("down")
        ? "mixed"
        : "good"
      : calls.includes("down")
        ? "bad"
        : "neutral",
    headline:
      headlines[calls.join(" ")] +
      steadyAverage +
      (claims.length ? ": " + claims.join(", ") : ""),
    detail: claims.length
      ? "That is clearly more than your repeat runs differ from each other. To be sure, undo the change, record again and check that the difference goes away."
      : explainNoChange(average, [...before, ...after]),
    note: unchecked([...before, ...after]),
    earlier,
    problems,
    average,
    smoothness,
  };
}
