// Saved benchmark runs, newest first. Atrium 0.6 and 0.7 stored them in other shapes, and
// those still load.

/** @type {("Before" | "After")[]} */
export const sides = ["Before", "After"];

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 0.7 kept the setup of a recorded run as a JSON list. */
function setupFrom07(conditions) {
  const list = parse(conditions);
  if (!Array.isArray(list)) return {};
  const [, windows, drivers, width, height, refresh] = list;
  return {
    windows,
    driver: drivers?.[0],
    resolution: width && height ? `${width} × ${height}` : undefined,
    refresh,
  };
}

function upgrade(run) {
  if (!(run?.fps > 0 && run.low > 0 && sides.includes(run.side))) return null;
  const { peaks, time } = run;
  return {
    ...run,
    included: Boolean(run.included),
    scenario: run.scenario ?? "",
    note: run.note ?? "",
    profile: run.profile ?? "",
    // Older versions timed every frame when the game sent it.
    basis: run.basis ?? "game",
    seconds: run.seconds ?? ((run.count ?? 0) * (time ?? 0)) / 1000,
    usual: run.usual ?? time,
    longest: run.longest ?? (peaks && Math.max(...peaks)),
    setup: run.setup ?? setupFrom07(run.conditions),
    trace:
      run.trace ?? (peaks && { usual: peaks.map(() => time), longest: peaks }),
  };
}

/** Readable runs from storage. A damaged entry is skipped and never breaks the page. */
export function restore(saved, savedBy06) {
  const list = parse(saved);
  if (Array.isArray(list)) return list.map(upgrade).filter(Boolean);
  const pair = parse(savedBy06) ?? {};
  return sides
    .map((side) => upgrade({ ...pair[side], side, source: "0.6" }))
    .filter(Boolean);
}

/** The same capture imported twice would look like a perfectly repeatable run. */
export function isDuplicate(runs, run) {
  return runs.some(
    (other) =>
      other.fps === run.fps &&
      other.count === run.count &&
      other.seconds === run.seconds,
  );
}

/** How many runs the player left out of the open comparison. */
export const leftOut = (runs) => runs.filter((run) => run.skipped).length;

/** A break longer than this starts another test. */
const LONGEST_BREAK = 12 * 60 * 60 * 1000;

/**
 * When a run was saved. Older versions wrote the date in the language of the PC, which can't be
 * read back safely.
 * @param {{ at: string }} run
 * @returns {number | null}
 */
export const savedAt = (run) =>
  /^\d{4}-\d\d-\d\dT/.test(run.at) ? Date.parse(run.at) || null : null;

const sceneOf = (run) =>
  String(run.scenario).trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Splits runs nobody grouped wherever a new test must have begun.
 * @template {{ at: string, side: string, scenario: string }} R
 * @param {R[]} runs Oldest first.
 * @returns {R[][]}
 */
export function split(runs) {
  /** @type {R[][]} */
  const groups = [];
  for (const run of runs) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    const [then, now] = [last && savedAt(last), savedAt(run)];
    const goesOn =
      last &&
      !(last.side === "After" && run.side === "Before") &&
      sceneOf(last) === sceneOf(run) &&
      !(then && now && now - then > LONGEST_BREAK);
    if (goesOn) group?.push(run);
    else groups.push([run]);
  }
  return groups;
}

const GROUPED = "grouped ";
/**
 * Named after its oldest run, so the same group always gets the same id.
 * @param {{ at: string, fps: number }[]} group Oldest first.
 */
export const groupId = (group) => GROUPED + group[0].at + " " + group[0].fps;
/** @param {string} id */
export const isGroupId = (id) => id.startsWith(GROUPED);

const hasBothSides = (group) =>
  sides.every((side) => group.some((run) => run.side === side));

/** Writes a test id into every run of these groups. */
function keepAsTests(runs, groups) {
  const ids = new Map(
    groups.flatMap((group) => group.map((run) => [run, groupId(group)])),
  );
  return runs.map((run) => {
    if (!ids.has(run)) return run;
    const { skipped, ...rest } = run;
    return { ...rest, tests: [ids.get(run)] };
  });
}

/**
 * Gives runs from before Atrium wrote tests down the test they came from. It has to happen before
 * anything is ticked. The next save stores it, and from then on no run is without a test, so it
 * never happens twice.
 */
export function groupOldRuns(runs) {
  const loose = runs
    .filter((run) => !run.tests && !run.aside && !run.skipped)
    .reverse();
  const groups = split(loose);
  const tests = [],
    skipped = new Set();
  for (const group of groups) {
    const unticked = group.filter((run) => !run.included);
    if (!unticked.length) continue;
    // Runs unticked among the newest ones were left out. Ticked runs of an older test were reused.
    const reused = group !== groups.at(-1) && hasBothSides(group);
    if (unticked.length === group.length || reused) tests.push(group);
    else unticked.forEach((run) => skipped.add(run));
  }
  return keepAsTests(runs, tests).map((run) =>
    skipped.has(run) ? { ...run, skipped: true } : run,
  );
}

/**
 * Unticking every run ends a comparison too. Before another one begins, its runs are kept as a test,
 * unless `ticked` picks it up again. Runs of only one side were never a test.
 */
export function beforeNext(runs, ticked) {
  if (runs.some((run) => run.included)) return runs;
  const groups = split(runs.filter((run) => run.skipped).reverse());
  return keepAsTests(
    runs,
    groups.filter((group) => hasBothSides(group) && !group.includes(ticked)),
  );
}

/**
 * Ticks or unticks a run. One that never was in a test is remembered as left out. A run and its
 * copy are the same measurement, so only one of them can count at a time.
 */
export function toggle(runs, run) {
  const flip = (one) => {
    const { skipped, ...rest } = one;
    const next = { ...rest, included: !one.included };
    if (one.included && !one.tests) next.skipped = true;
    return next;
  };
  return beforeNext(runs, run).map((other) =>
    other === run ||
    (!run.included && other.included && isDuplicate([run], other))
      ? flip(other)
      : other,
  );
}

/**
 * Drops the oldest tests, each one whole, as long as `kept` runs remain. Runs of the open comparison
 * and runs another test needs always stay.
 */
export function dropOldTests(runs, kept) {
  // A run that counted in several tests lists the newest one last.
  const newestFirst = runs.flatMap((run) => [...(run.tests ?? [])].reverse());
  for (const id of [...new Set(newestFirst)].reverse()) {
    const without = (ids) => {
      const others = ids?.filter((other) => other !== id);
      return others?.length ? others : undefined;
    };
    const left = runs.flatMap((run) => {
      if (!run.tests?.includes(id) && !run.aside?.includes(id)) return [run];
      const next = {
        ...run,
        tests: without(run.tests),
        aside: without(run.aside),
      };
      return next.tests || next.aside || run.included || run.skipped
        ? [next]
        : [];
    });
    if (left.length === runs.length) continue;
    if (left.length < kept) break;
    runs = left;
  }
  return runs;
}

/** Sent on the window whenever saved runs change. */
export const runsChanged = "atrium-runs";

/** @param {Pick<Storage, "getItem">} storage @param {string} exe */
export function loadRuns(storage, exe) {
  const key = exe.toLowerCase();
  return groupOldRuns(
    restore(storage.getItem("runs7/" + key), storage.getItem("runs/" + key)),
  );
}

/**
 * Saves the runs of one game. False when storage is full.
 * @param {Pick<Storage, "setItem">} storage @param {string} exe @param {object[]} runs
 */
export function saveRuns(storage, exe, runs) {
  try {
    storage.setItem("runs7/" + exe.toLowerCase(), JSON.stringify(runs));
    return true;
  } catch {
    return false;
  }
}

/** One saved run takes about this many characters, most of them for its frame times. */
const RUN_SIZE = 6000;
/**
 * Whether this many more runs fit. Asked before a recording, so nobody plays a scene for nothing.
 * @param {Pick<Storage, "setItem" | "removeItem">} storage @param {number} count
 */
export function hasRoom(storage, count) {
  const key = "room for runs";
  try {
    storage.setItem(key, "x".repeat(count * RUN_SIZE));
    return true;
  } catch {
    return false;
  } finally {
    storage.removeItem(key);
  }
}

/** Older versions saved the date as text in the language of the PC. @param {string} at */
export const when = (at) =>
  /^\d{4}-\d\d-\d\dT/.test(at)
    ? new Date(at).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : at;

/**
 * What decides whether a recorded run may be compared with another. All of it was read during the
 * recording, because a driver or a refresh rate can change while Atrium is open.
 * @param {import("./useRecorder").Recording} recording
 */
export function setupOf(recording) {
  const { width, height, gameBuild, gameChanged } = recording;
  return {
    resolution: width ? `${width} × ${height}` : undefined,
    refresh: recording.refresh || undefined,
    driver: recording.driver || undefined,
    windows: recording.windows || undefined,
    game: gameBuild
      ? "Steam build " + gameBuild
      : gameChanged
        ? "game files from " + when(new Date(gameChanged * 1000).toISOString())
        : undefined,
  };
}

/** Every game with saved runs, by lowercase process name. @param {string[]} keys */
export const gamesWithRuns = (keys) => [
  ...new Set(
    keys.flatMap((key) => /^runs7?\/(.+)$/.exec(key)?.[1].toLowerCase() ?? []),
  ),
];

/** Closes the open comparison and writes down which runs it was, so Replay can show it later. */
export function endComparison(runs, id) {
  return runs.map((run) => {
    if (run.included)
      return { ...run, included: false, tests: [...(run.tests ?? []), id] };
    const { skipped, ...rest } = run;
    return skipped ? { ...rest, aside: [...(run.aside ?? []), id] } : run;
  });
}

/**
 * Closes the open comparison like `endComparison` and opens the next one with copies of its after
 * runs as the before runs. The runs of the closed test stay as they are.
 */
export function keepChange(runs, id) {
  const copies = runs
    .filter((run) => run.included && run.side === "After")
    .map(({ tests, aside, skipped, ...run }) => ({
      ...run,
      side: "Before",
      note: "",
      reused: true,
    }));
  return [...copies, ...endComparison(runs, id)];
}
