import test from "node:test";
import assert from "node:assert/strict";
import {
  changesBetween,
  figures,
  newestFirst,
  resultText,
  settingsBetween,
  testsOf,
} from "../src/replay-model.mjs";
import {
  dropOldTests,
  endComparison,
  gamesWithRuns,
  groupOldRuns,
  beforeNext,
  isDuplicate,
  keepChange,
  loadRuns,
  toggle,
} from "../src/runs.mjs";

const minute = 60_000;
const start = Date.parse("2026-12-20T14:00:00.000Z");
let serial = 0;
const run = (side, fps, minutes, extra = {}) => ({
  fps,
  low: fps * 0.7,
  count: 6000 + serial++,
  seconds: 30,
  side,
  scenario: "Dust2 demo",
  note: "",
  included: false,
  profile: "",
  at: new Date(start + minutes * minute).toISOString(),
  source: "Live",
  setup: {},
  ...extra,
});
/** Newest first, as the app stores them. */
const stored = (...oldestFirst) => oldestFirst.reverse();
const session = (minutes) => ({
  at: (start + minutes * minute) / 1000,
  changes: [{ id: "game-mode-on" }],
});
const faster = [
  run("Before", 200, 0),
  run("Before", 201, 1),
  run("Before", 199, 2),
  run("After", 216, 10),
  run("After", 217, 11),
  run("After", 215, 12),
];

test("runs recorded in a row become one test, oldest first", () => {
  const [found, ...others] = testsOf("CS2.exe", stored(...faster));
  assert.equal(others.length, 0);
  assert.equal(found.exe, "cs2.exe");
  assert.equal(found.origin, "grouped");
  assert.deepEqual(
    found.before.map(({ fps }) => fps),
    [200, 201, 199],
  );
  assert.equal(found.at, start + 12 * minute);
  assert.match(found.result.headline, /^Faster and smoother/);
  assert.equal(Math.round(figures(found, "fps").after), 216);
});
test("a new before run, another scene or a long break starts another test", () => {
  const next = [
    ...faster,
    run("Before", 216, 20),
    run("Before", 216, 21, { scenario: "Mirage demo" }),
    run("Before", 216, 21 + 13 * 60, { scenario: "Mirage demo" }),
  ];
  const tests = testsOf("cs2.exe", stored(...next));
  assert.equal(tests.length, 4);
  // Later runs don't rename the first test.
  assert.equal(tests.at(-1).id, testsOf("cs2.exe", stored(...faster))[0].id);
});
test("closing a comparison keeps its runs together and counts the ones left out", () => {
  const open = faster.map((r) => ({ ...r, included: true }));
  open.splice(2, 0, run("Before", 120, 1.5, { skipped: true }));
  assert.equal(testsOf("cs2.exe", stored(...open))[0].origin, "open");
  assert.equal(testsOf("cs2.exe", stored(...open))[0].leftOut, 1);
  const closed = endComparison(stored(...open), "2026-12-20T15:00:00.000Z");
  assert.ok(closed.every(({ skipped }) => !skipped));
  assert.ok(closed.every(({ included }) => !included));
  const tests = testsOf("cs2.exe", closed);
  assert.equal(tests.length, 1);
  assert.equal(tests[0].origin, "finished");
  assert.equal(tests[0].leftOut, 1);
  assert.equal(tests[0].before.length, 3);
});
test("a finished test stays whole when one of its runs is compared again", () => {
  const closed = endComparison(
    stored(...faster.map((r) => ({ ...r, included: true }))),
    "a",
  );
  const again = closed.map((r) => ({ ...r, included: r.side === "After" }));
  const twice = testsOf("cs2.exe", endComparison(again, "b"));
  assert.deepEqual(
    Object.fromEntries(
      twice.map(({ id, before, after }) => [id, [before.length, after.length]]),
    ),
    { "cs2.exe/a": [3, 3], "cs2.exe/b": [0, 3] },
  );
});
test("a date that can’t be read is left out instead of guessed", () => {
  const old = faster.map((r) => ({ ...r, at: "12/21/2026, 5:57:50 PM" }));
  const [found] = testsOf("cs2.exe", stored(...old));
  assert.equal(found.at, null);
  const [dated] = testsOf("cod.exe", stored(...faster));
  assert.deepEqual(newestFirst([found, dated]), [dated, found]);
});
test("only sessions between the two sides are listed, and gaps are admitted", () => {
  const [found] = testsOf("cs2.exe", stored(...faster));
  const history = [session(30), session(5), session(-5)];
  assert.deepEqual(changesBetween(found, history), {
    complete: true,
    gap: null,
    sessions: [history[1]],
  });
  // Ten sessions that all came later: the one that mattered may have been dropped.
  const full = Array.from({ length: 10 }, (_, i) => session(60 - i));
  assert.equal(changesBetween(found, full).gap, "dropped");
  const [imported] = testsOf(
    "cs2.exe",
    stored(...faster.map((r) => ({ ...r, source: "CSV" }))),
  );
  assert.deepEqual(changesBetween(imported, history), {
    complete: false,
    gap: "imported",
    sessions: [],
  });
});
test("games are found in both storage formats, once each", () => {
  assert.deepEqual(
    gamesWithRuns(["runs7/cs2.exe", "runs/CS2.exe", "runs/cod.exe", "slug"]),
    ["cs2.exe", "cod.exe"],
  );
});
test("before runs recorded after the change can’t say what changed in between", () => {
  const mixed = [...faster, run("Before", 200, 20)].map((r) => ({
    ...r,
    tests: ["a"],
  }));
  const [found] = testsOf("cs2.exe", stored(...mixed));
  assert.equal(changesBetween(found, [session(5)]).gap, "mixed");
});
test("each setting is listed once, without other games and failed changes", () => {
  const [found] = testsOf("cs2.exe", stored(...faster));
  const row = (id, before, after, extra) => ({
    id,
    before,
    after,
    status: "Verified",
    ...extra,
  });
  const at = (minutes, ...report) => ({ ...session(minutes), report });
  const { settings, unlisted } = settingsBetween(found, [
    at(7, row("game-mode-on", "1", "2"), row("back", "1", "0")),
    at(
      5,
      row("game-mode-on", "0", "1"),
      row("back", "0", "1"),
      row("cs2", "1", "0", { key: "setting.mat_vsync" }),
      row("valorant", "1", "0", { key: "vsync" }),
      row("refused", "0", "1", { status: "Not changed" }),
    ),
  ]);
  assert.deepEqual(
    settings.map((s) => [s.id, s.before, s.after]),
    [
      ["game-mode-on", "0", "2"],
      ["cs2", "1", "0"],
    ],
  );
  assert.equal(unlisted, false);
  assert.equal(settingsBetween(found, [session(5)]).unlisted, true);
});
test("a copied result carries its range, runs, scene and PC", () => {
  const [found] = testsOf("cs2.exe", stored(...faster));
  const input = {
    test: found,
    game: "Counter-Strike 2",
    pc: { cpu: "Ryzen 7", ramGb: 32, gpus: [{ name: "RTX 4070" }] },
    settings: [],
  };
  const text = resultText(input);
  assert.match(text, /^Counter-Strike 2: Faster and smoother\n/);
  assert.match(text, /Average: 200\.0 → 216\.0 FPS, up 8% \(\d+% to \d+%\)/);
  assert.match(text, /Runs: 3 before, 3 after, 30 seconds each/);
  assert.match(text, /PC: Ryzen 7, RTX 4070, 32 GB RAM/);
  const [imported] = testsOf(
    "cs2.exe",
    stored(...faster.map((r) => ({ ...r, source: "CSV" }))),
  );
  assert.doesNotMatch(resultText({ ...input, test: imported }), /RTX 4070/);
});

/** Three before and three after runs, starting at this minute. */
const trio = (minutes, extra) =>
  ["Before", "Before", "Before", "After", "After", "After"].map((side, i) =>
    run(side, (side === "After" ? 216 : 200) + i / 7, minutes + i, extra),
  );
const shape = (runs) =>
  testsOf("cs2.exe", runs).map((found) => [
    found.origin,
    found.before.length,
    found.after.length,
    found.leftOut,
  ]);
const storage = (value) => ({
  getItem: (key) => (key === "runs7/cs2.exe" ? value : null),
});
const day = 24 * 60;
const whole = ["grouped", 3, 3, 0];

test("reusing before runs of an old test keeps every old test as it was", () => {
  const saved = stored(...trio(0), ...trio(day), ...trio(2 * day));
  let runs = loadRuns(storage(JSON.stringify(saved)), "cs2.exe");
  const names = testsOf("cs2.exe", runs).map(({ id }) => id);
  assert.deepEqual(shape(runs), [whole, whole, whole]);
  for (const i of [15, 16, 17]) runs = toggle(runs, runs[i]);
  assert.deepEqual(shape(runs).sort(), [
    whole,
    whole,
    whole,
    ["open", 3, 0, 0],
  ]);
  runs = endComparison(runs, "next");
  assert.deepEqual(
    testsOf("cs2.exe", runs)
      .filter(({ origin }) => origin === "grouped")
      .map(({ id }) => id),
    names,
  );
  assert.equal(shape(runs).length, 4);
});
test("old runs are grouped once, without touching what was measured", () => {
  const saved = stored(...trio(0), ...trio(day));
  const text = JSON.stringify(saved);
  const once = loadRuns(storage(text), "cs2.exe");
  // Before the first save, every page has to come to the same answer.
  assert.deepEqual(loadRuns(storage(text), "cs2.exe"), once);
  assert.deepEqual(loadRuns(storage(JSON.stringify(once)), "cs2.exe"), once);
  assert.equal(groupOldRuns(once)[0], once[0]);
  once.forEach(({ tests, ...rest }, i) => {
    assert.equal(tests.length, 1);
    for (const key in saved[i]) assert.deepEqual(rest[key], saved[i][key]);
  });
  // A run unticked later is left out. It never becomes a test of its own.
  const open = [run("Before", 200, 2 * day, { included: true }), ...once];
  const unticked = toggle(open, open[0]);
  assert.equal(groupOldRuns(unticked)[0].tests, undefined);
  for (const bad of [null, "", "{", "[null,5]", '{"a":1}'])
    assert.deepEqual(loadRuns(storage(bad), "cs2.exe"), []);
});
test("a run unticked by an older version belongs to the comparison it was made in", () => {
  const flags = [false, true, true, true, true, false];
  const open = trio(day).map((r, i) => ({ ...r, included: flags[i] }));
  assert.deepEqual(shape(groupOldRuns(stored(...trio(0), ...open))), [
    ["open", 2, 2, 2],
    whole,
  ]);
  // Before runs of the first test, ticked again for a newer one.
  const reused = trio(0).map((r, i) => ({ ...r, included: i < 3 }));
  const after = run("After", 220, day, { included: true });
  assert.deepEqual(shape(groupOldRuns(stored(...reused, after))), [
    ["open", 3, 1, 0],
    whole,
  ]);
});
test("a warm-up and an outlier stay left out of the open comparison", () => {
  const open = stored(...trio(0, { included: true }));
  let runs = toggle(open, open[0]);
  runs = toggle(runs, runs[5]);
  assert.deepEqual(shape(runs), [["open", 2, 2, 2]]);
  assert.deepEqual(shape(endComparison(runs, "a")), [["finished", 2, 2, 2]]);
  // Ticked again, nothing is left of it.
  runs = toggle(toggle(runs, runs[0]), runs[5]);
  assert.deepEqual(runs, open);
});
test("unticking every run hides nothing, and the next comparison keeps the test", () => {
  const old = groupOldRuns(stored(...trio(0)));
  let runs = [...stored(...trio(day, { included: true })), ...old];
  for (let i = 0; i < 6; i++) runs = toggle(runs, runs[i]);
  assert.deepEqual(shape(runs), [whole, whole]);
  // Picked up again: the others are left out as before.
  assert.deepEqual(shape(toggle(runs, runs[0]))[0], ["open", 0, 1, 5]);
  // Another run is ticked or recorded instead.
  assert.deepEqual(shape(toggle(runs, runs[11])).sort(), [
    whole,
    whole,
    ["open", 1, 0, 0],
  ]);
  assert.deepEqual(shape(beforeNext(runs)), [whole, whole]);
  // A warm-up alone was never a test.
  const [warmUp] = toggle(
    [run("Before", 90, 0, { included: true })],
    run("Before", 90, 0),
  );
  const alone = [{ ...warmUp, included: false, skipped: true }];
  assert.deepEqual(beforeNext(alone), alone);
});
test("the run limit removes whole tests and never a run in use", () => {
  let runs = [];
  for (let i = 0; i < 7; i++)
    runs = [...stored(...trio(i * day, { tests: ["t" + i] })), ...runs];
  // 42 runs. Without the oldest test only 36 would be left.
  assert.equal(dropOldTests(runs, 40), runs);
  const next = run("Before", 200, 8 * day, { included: true });
  const more = [...Array(4)].map(() => ({ ...next }));
  const left = dropOldTests([...more, ...runs], 40);
  assert.equal(left.length, 40);
  assert.deepEqual(shape(left).slice(1), Array(6).fill(["finished", 3, 3, 0]));
  // The oldest before runs are in use: they stay, and only the rest of their test goes.
  const reused = runs.map((r, i) => ({ ...r, included: i > 38 }));
  const kept = dropOldTests([...more, ...reused], 40);
  assert.equal(kept.length, 43);
  assert.equal(kept.filter(({ included }) => included).length, 7);
  assert.deepEqual(shape(kept)[0], ["open", 7, 0, 0]);
  assert.equal(shape(kept).length, 7);
  // Shared with a newer test, which stays whole.
  const shared = runs.map((r, i) =>
    i > 38 ? { ...r, tests: ["t0", "t6"] } : r,
  );
  const tests = testsOf("cs2.exe", dropOldTests([...more, ...shared], 40));
  assert.equal(tests.find(({ id }) => id === "cs2.exe/t6").before.length, 6);
  assert.ok(!tests.some(({ id }) => id === "cs2.exe/t0"));
});
test("a kept change starts the next test with copies and leaves the finished one alone", () => {
  const open = stored(...trio(0, { included: true, note: "Game Mode" }));
  const finished = testsOf("cs2.exe", endComparison(open, "a"))[0];
  let runs = keepChange(open, "a");
  assert.deepEqual(shape(runs), [
    ["open", 3, 0, 0],
    ["finished", 3, 3, 0],
  ]);
  const same = () =>
    assert.deepEqual(
      testsOf("cs2.exe", runs).find(({ id }) => id === "cs2.exe/a"),
      finished,
    );
  same();
  // The same capture is still refused, whether it is the original or the copy.
  for (const run of runs) assert.ok(isDuplicate(runs, { ...run }));
  runs = [
    ...stored(
      run("After", 230, 20, { included: true }),
      run("After", 231, 21, { included: true }),
      run("After", 232, 22, { included: true }),
    ),
    ...runs,
  ];
  const [next] = testsOf("cs2.exe", runs);
  assert.match(next.result.headline, /^Faster and smoother/);
  assert.match(next.result.earlier, /earlier test/);
  assert.equal(finished.result.earlier, "");
  // Only what was applied after the copied runs were recorded belongs to this test.
  assert.equal(
    changesBetween(next, [session(15), session(2)]).sessions.length,
    1,
  );
  const pc = { cpu: "", ramGb: 0, gpus: [] };
  const text = resultText({ test: next, game: "", pc, settings: [] });
  assert.match(text, /The before runs are the after runs of an earlier test\./);
  runs = endComparison(runs, "b");
  same();
  assert.deepEqual(shape(runs), Array(2).fill(["finished", 3, 3, 0]));
  assert.match(testsOf("cs2.exe", runs)[0].result.earlier, /earlier test/);
  // Without its original, a copy keeps its own test whole.
  assert.deepEqual(shape(dropOldTests(runs, 6)), [["finished", 3, 3, 0]]);
});
test("a run and its copy never count in the same comparison", () => {
  const open = stored(...trio(0, { included: true }));
  const runs = keepChange(open, "a");
  const original = runs.find((r) => r.side === "After");
  const ticked = toggle(runs, original);
  assert.deepEqual(shape(ticked)[0], ["open", 2, 1, 1]);
  assert.equal(
    ticked.filter((r) => r.included && isDuplicate([original], r)).length,
    1,
  );
});
