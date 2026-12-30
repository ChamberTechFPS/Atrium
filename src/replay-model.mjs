// @ts-check
// Turns saved benchmark runs back into the tests they came from, for Replay and Home.
import { groupId, isGroupId, leftOut, savedAt, split } from "./runs.mjs";
import { games, knownExe } from "./tested-games.mjs";
import { compare, describeChange, typical } from "./verdict.mjs";

export { savedAt };

/** @typedef {import("./Benchmark").Run} Run */
/** @typedef {import("./app/types").Session} Session */
/** @typedef {Parameters<typeof describeChange>[0]} Change */
/**
 * @typedef {object} Test One before-and-after comparison.
 * @property {string} id
 * @property {string} exe Lowercase process name.
 * @property {"open" | "finished" | "grouped"} origin Open: still being recorded. Grouped: runs from
 *   before Atrium wrote tests down, put together because they were recorded in a row.
 * @property {Run[]} before Oldest first.
 * @property {Run[]} after Oldest first.
 * @property {number} leftOut Runs recorded during this test that the player left out.
 * @property {number | null} at When its newest run was saved, in Unix milliseconds.
 * @property {ReturnType<typeof compare>} result
 */

/**
 * The tests in one game's saved runs, newest first.
 * @param {string} exe
 * @param {Run[]} runs Newest first, as they are stored.
 * @returns {Test[]}
 */
export function testsOf(exe, runs) {
  const key = exe.toLowerCase();
  const oldestFirst = [...runs].reverse();
  /** @param {string} id @param {Test["origin"]} origin @param {Run[]} group @param {number} [skipped] */
  const test = (id, origin, group, skipped = 0) => {
    const before = group.filter((run) => run.side === "Before");
    const after = group.filter((run) => run.side === "After");
    const times = group.map(savedAt).filter((time) => time !== null);
    return {
      id: key + "/" + id,
      exe: key,
      origin,
      before,
      after,
      leftOut: skipped,
      at: times.length ? Math.max(...times) : null,
      result: compare(before, after),
      newest: runs.indexOf(/** @type {Run} */ (group.at(-1))),
    };
  };
  const open = oldestFirst.filter((run) => run.included);
  const ids = [...new Set(runs.flatMap((run) => run.tests ?? []))];
  // Left-out runs belong to the open comparison. Without one, they must not vanish.
  const loose = oldestFirst.filter((run) =>
    run.skipped ? !open.length : !run.included && !run.tests && !run.aside,
  );
  return [
    ...(open.length ? [test("open", "open", open, leftOut(runs))] : []),
    ...ids.map((id) =>
      test(
        id,
        isGroupId(id) ? "grouped" : "finished",
        oldestFirst.filter((run) => run.tests?.includes(id)),
        runs.filter((run) => run.aside?.includes(id)).length,
      ),
    ),
    ...split(loose).map((group) => test(groupId(group), "grouped", group)),
  ]
    .sort((a, b) => a.newest - b.newest)
    .map(({ newest, ...rest }) => rest);
}

/** Newest first. Tests without a readable date go last. @param {Test[]} tests */
export const newestFirst = (tests) =>
  [...tests].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));

/** @param {Test} test @param {"fps" | "low"} figure */
export const figures = ({ before, after }, figure) => ({
  before: before.length ? typical(before, figure) : null,
  after: after.length ? typical(after, figure) : null,
});

/** How many sessions the engine keeps. Older ones are gone. */
const SESSIONS_KEPT = 10;

/**
 * Why nobody can say what changed. Imported: a CSV file doesn't tell when it was recorded. Undated:
 * an old run whose date can't be read. Mixed: the sides were recorded through each other. Dropped:
 * the session that mattered may be older than the ones the engine kept.
 * @typedef {"imported" | "undated" | "mixed" | "dropped"} Gap
 */

/**
 * What Atrium applied between the last before run and the first after run. `gap` is set when
 * nobody can say, and `complete` is false then. An undone session leaves the history too, so an empty list never proves that
 * nothing changed.
 * @param {Test} test @param {Session[]} history Newest first.
 * @returns {{ complete: boolean, gap: Gap | null, sessions: Session[] }}
 */
export function changesBetween({ before, after }, history) {
  const runs = [...before, ...after];
  if (runs.some((run) => run.source === "CSV"))
    return { complete: false, gap: "imported", sessions: [] };
  const times = (/** @type {Run[]} */ side) =>
    side.map(savedAt).filter((time) => time !== null);
  const [starts, ends] = [times(before), times(after)];
  if (
    !starts.length ||
    !ends.length ||
    starts.length + ends.length < runs.length
  )
    return { complete: false, gap: "undated", sessions: [] };
  const from = Math.max(...starts),
    to = Math.min(...ends);
  if (from >= to) return { complete: false, gap: "mixed", sessions: [] };
  const oldest = history.at(-1);
  const kept =
    history.length < SESSIONS_KEPT || (!!oldest && oldest.at * 1000 < from);
  return {
    complete: kept,
    gap: kept ? null : "dropped",
    sessions: history.filter(({ at }) => at * 1000 > from && at * 1000 < to),
  };
}

/** Rows the engine never wrote, or wrote and took back. */
const untouched = ["Not changed", "Restored"];

/**
 * Every setting Atrium changed between the two sides, once each, from its first old value to its
 * last new one. Settings of other games are left out: they can't matter here.
 * @param {Test} test @param {Session[]} history Newest first.
 */
export function settingsBetween(test, history) {
  const { gap, sessions } = changesBetween(test, history);
  const slug = games[knownExe(test.exe)]?.slug;
  const slugs = Object.values(games).map((game) => game.slug);
  const elsewhere = (/** @type {string} */ id) =>
    slugs.includes(id) && id !== slug;
  /** @type {Map<string, import("./app/types").ReportRow>} */
  const rows = new Map();
  let unlisted = false;
  for (const { report, changes } of [...sessions].reverse()) {
    if (!report?.length)
      unlisted ||= changes.some((change) => !elsewhere(change.id));
    for (const row of report ?? []) {
      if (elsewhere(row.id) || untouched.includes(row.status ?? "")) continue;
      const key = row.key ? row.id + "/" + row.key : row.id;
      rows.set(key, { ...row, before: (rows.get(key) ?? row).before });
    }
  }
  return {
    gap,
    /** A session between the two sides has no list of settings, so there may be more. */
    unlisted,
    settings: [...rows.values()].filter((row) => row.before !== row.after),
  };
}

/** The outcome without its numbers: "Faster and smoother". @param {Test["result"]} result */
export const outcomeOf = ({ headline }) => headline.split(":")[0];

/** "4% to 8%", the likely range of a change. @param {Change} change */
export const rangeOf = (change) =>
  /\((.*)\)$/.exec(describeChange(change))?.[1] ?? "";

/**
 * Every value the runs hold, as text. Usually one.
 * @param {Run[]} runs @param {(run: Run) => string | number | undefined | null | false} read
 */
export const known = (runs, read) =>
  [...new Set(runs.map(read).filter(Boolean))].join(", ");

/**
 * A judged test as plain text, for a chat or a forum post. It carries what a reader needs to doubt
 * it: how many runs, which scene, which PC and the likely range.
 * @param {object} input
 * @param {Test} input.test
 * @param {string} input.game
 * @param {{ cpu: string, ramGb: number, gpus: { name: string }[] }} input.pc
 * @param {string[]} input.settings For example "Windows Game Mode: Off → On".
 */
export function resultText({ test, game, pc, settings }) {
  const { before, after, result } = test;
  const runs = [...before, ...after];
  const line = (
    /** @type {string} */ name,
    /** @type {"fps" | "low"} */ figure,
    /** @type {Change | null} */ change,
  ) => {
    const { before: from, after: to } = figures(test, figure);
    return from && to && change
      ? `${name}: ${from.toFixed(1)} → ${to.toFixed(1)} FPS, ${describeChange(change)}`
      : "";
  };
  const seconds = known(runs, (run) => Math.round(run.seconds));
  const setup = [
    pc.cpu,
    pc.gpus.map(({ name }) => name).join(" + "),
    pc.ramGb && `${pc.ramGb} GB RAM`,
    known(runs, (run) => run.setup.resolution),
    known(runs, (run) => run.setup.refresh && run.setup.refresh + " Hz"),
    known(runs, (run) => run.setup.driver && "driver " + run.setup.driver),
  ];
  const note = known(after, (run) => run.note);
  // An imported file may come from another PC.
  const imported = runs.some((run) => run.source === "CSV");
  return [
    `${game}: ${outcomeOf(result)}`,
    line("Average", "fps", result.average),
    line("1% low", "low", result.smoothness),
    `Runs: ${before.length} before, ${after.length} after, ${seconds} seconds each`,
    result.earlier,
    `Scene: ${known(runs, (run) => run.scenario.trim())}`,
    note && `Note: ${note}`,
    settings.length && `Changed in Atrium: ${settings.join("; ")}`,
    imported ? result.note : `PC: ${setup.filter(Boolean).join(", ")}`,
    "The range in brackets is where the real change most likely sits (95%). Judged by Atrium.",
  ]
    .filter(Boolean)
    .join("\n");
}
