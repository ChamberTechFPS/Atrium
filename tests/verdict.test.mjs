import test from "node:test";
import assert from "node:assert/strict";
import { changedSince, compare, describeChange } from "../src/verdict.mjs";

const run = (fps, low = 70, more = {}) => ({
  fps,
  low,
  basis: "screen",
  seconds: 30,
  scenario: "Demo, tick 12000",
  source: "Live",
  setup: {},
  ...more,
});
const runs = (speeds, lows = [70, 71, 69], more) =>
  speeds.map((fps, i) => run(fps, lows[i], more));
const steady = [100, 101, 99];
const issues = (before, after) =>
  compare(before, after).problems.map((problem) => problem.issue);

test("nothing is judged before both sides have three runs", () => {
  const one = compare([run(100)], [run(125)]);
  assert.equal(
    one.headline,
    "Not enough runs yet: 1 of 3 before, 1 of 3 after",
  );
  assert.equal(one.tone, "neutral");
  assert.equal(one.average, null);
  assert.doesNotMatch(one.headline + one.detail, /%|[Ff]aster|smooth/);
  assert.match(one.detail, /2 more before runs.*2 more after runs/);
  assert.match(compare([], []).detail, /Record 3 before runs/);
  assert.match(compare(runs(steady), []).detail, /Now make one change/);
  assert.equal(
    compare(runs([...steady, 100, 100]), [run(125)]).headline,
    "Not enough runs yet: 3 of 3 before, 1 of 3 after",
  );
});

test("a clear change is named with its size and likely range", () => {
  const before = runs(steady);
  const faster = compare(before, runs([106, 107, 105.5]));
  assert.equal(faster.headline, "Faster: average up 6% (4% to 9%)");
  assert.equal(faster.tone, "good");
  const slower = compare(before, runs([94, 95, 93.5]));
  assert.equal(slower.headline, "Slower: average down 6% (3% to 8%)");
  assert.equal(slower.tone, "bad");
});

test("the range on screen is never tighter than the measured one", () => {
  const change = { by: 0.056, low: 0.009, high: 0.104 };
  // Rounding to the nearest percent would print +1% to +10%, as if it cleared the 1% rule.
  assert.equal(
    describeChange({ ...change, call: "unclear" }),
    "no clear change (0% to +11%)",
  );
  assert.equal(
    describeChange({ by: -0.056, low: -0.081, high: -0.038, call: "down" }),
    "down 6% (3% to 9%)",
  );
  assert.equal(
    describeChange({ by: 0.05, low: 0.03, high: 0.07, call: "up" }),
    "up 5% (3% to 7%)",
  );
});

test("a verdict on imported runs says what Atrium could not check", () => {
  const imported = (speeds) => runs(speeds, undefined, { source: "CSV" });
  const faster = [106, 107, 105.5];
  assert.match(
    compare(imported(steady), imported(faster)).note,
    /can’t see the resolution, driver or game version/,
  );
  assert.equal(compare(runs(steady), runs(faster)).note, "");
});

test("smoothness is judged on its own", () => {
  const before = runs(steady);
  const smoother = compare(before, runs([100.4, 101, 99], [90, 91, 92]));
  assert.match(smoother.headline, /^Smoother, same average: 1% low up 30% \(/);
  assert.equal(smoother.average.call, "unclear");
  const rougher = compare(before, runs([106, 107, 105.5], [50, 51, 52]));
  assert.match(
    rougher.headline,
    /^Faster, but less smooth: average up 6%.*1% low down 27%/,
  );
  assert.equal(rougher.tone, "mixed");
});

test("no clear change explains itself", () => {
  const before = runs(steady);
  const same = compare(before, runs([100.5, 99.5, 101]));
  assert.equal(same.headline, "No clear change");
  assert.equal(same.tone, "neutral");
  assert.match(same.detail, /by less than 3%/);
  const noisy = compare(before, runs([95, 118, 104]));
  assert.equal(noisy.headline, "No clear change");
  assert.match(noisy.detail, /anywhere from 20% lower to 38% higher/);
  const capped = compare(runs([240, 240.1, 239.9]), runs([240, 240.2, 240]));
  assert.match(capped.detail, /sits at 240 FPS.*frame cap/);
});

test("tiny but steady differences are not worth a claim", () => {
  const result = compare(
    runs([100, 100.02, 99.98]),
    runs([100.8, 100.82, 100.78]),
  );
  assert.equal(result.headline, "No clear change");
});

test("an unfair comparison is refused before anything else", () => {
  const before = [run(100, 70, { seconds: 10, scenario: "" })];
  const after = [run(125, 90, { seconds: 8, scenario: "" })];
  const result = compare(before, after);
  assert.equal(result.state, "invalid");
  assert.equal(
    result.headline,
    "Can’t compare these runs: no scene note, too short and different lengths",
  );
  assert.equal(result.average, null);
  assert.ok(result.problems.every((problem) => problem.found && problem.redo));
});

test("each difference in the setup is caught and named", () => {
  const setup = (name, value) =>
    runs(steady, undefined, { setup: { [name]: value } });
  for (const [name, one, other, issue] of [
    ["resolution", "1920 × 1080", "2560 × 1440", "different resolutions"],
    ["refresh", 144, 240, "different refresh rates"],
    ["driver", "560.09", "566.14", "different graphics drivers"],
    ["game", "Steam build 1", "Steam build 2", "different game versions"],
    ["windows", "24H2", "25H2", "different Windows versions"],
  ]) {
    assert.deepEqual(issues(setup(name, one), setup(name, other)), [issue]);
    assert.deepEqual(issues(setup(name, one), setup(name, one)), []);
    // Imported and older runs may not know their setup. Unknown is not a difference.
    assert.deepEqual(issues(setup(name, one), runs(steady)), []);
  }
  const before = runs(steady);
  const other = (more) => runs(steady, undefined, more);
  assert.deepEqual(issues(before, other({ source: "CSV" })), [
    "different sources",
  ]);
  assert.deepEqual(issues(before, other({ scenario: "Mirage" })), [
    "different scenes",
  ]);
  assert.deepEqual(
    issues(before, other({ scenario: " demo,  TICK 12000" })),
    [],
  );
  assert.deepEqual(issues(before, other({ seconds: 34 })), [
    "different lengths",
  ]);
  assert.deepEqual(issues(before, other({ seconds: 32 })), []);
  assert.deepEqual(issues(before, other({ basis: "game" })), [
    "different frame data",
  ]);
});

test("a mix inside one side is caught before the other side exists", () => {
  const mixed = [run(100), run(100, 70, { setup: { resolution: "4K" } })];
  assert.deepEqual(issues(mixed, []), []);
  mixed[0].setup = { resolution: "1080p" };
  assert.deepEqual(issues(mixed, []), ["different resolutions"]);
});

// A small, repeatable random source keeps the measured rates stable.
function randomNormal(seed) {
  const uniform = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () =>
    Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

test("repeating the same settings rarely looks like a change", () => {
  const normal = randomNormal(1);
  const side = (gain = 0) =>
    Array.from({ length: 3 }, () => {
      const speed = Math.exp(gain + 0.02 * normal());
      return run(144 * speed, 100 * speed * Math.exp(0.06 * normal()));
    });
  const total = 20000;
  let claims = 0,
    found = 0;
  for (let i = 0; i < total; i++) {
    if (compare(side(), side()).tone !== "neutral") claims++;
    if (compare(side(), side(Math.log(1.12))).average.call === "up") found++;
  }
  // Calling every pair of ranges that do not overlap a change is wrong 19% of the time.
  assert.ok(claims / total < 0.05, `false claims: ${claims / total}`);
  assert.ok(found / total > 0.85, `real gains found: ${found / total}`);
});

test("a PC that changed since the before runs is named before the next recording", () => {
  const setup = { refresh: 60, driver: "560.09", windows: "24H2" };
  const before = runs(steady, undefined, { setup });
  assert.equal(changedSince(before, setup), "");
  assert.equal(
    changedSince(before, { refresh: 240, driver: "570.10", windows: "24H2" }),
    "different refresh rates (60 Hz before, 240 Hz now) and different graphics drivers (560.09 before, 570.10 now)",
  );
  assert.equal(
    changedSince(before, { windows: "25H2" }),
    "different Windows versions (24H2 before, 25H2 now)",
  );
  // Nothing to say without before runs, without facts, or about runs that already differ.
  assert.equal(changedSince([], setup), "");
  assert.equal(changedSince(runs(steady), setup), "");
  assert.equal(changedSince(before, {}), "");
  const mixed = [
    ...before,
    run(100, 70, { setup: { ...setup, refresh: 144 } }),
  ];
  assert.equal(changedSince(mixed, { refresh: 240 }), "");
});
