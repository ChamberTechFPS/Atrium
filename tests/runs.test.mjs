import test from "node:test";
import assert from "node:assert/strict";
import { isDuplicate, leftOut, restore } from "../src/runs.mjs";
import { compare } from "../src/verdict.mjs";

/** An imported run exactly as Atrium 0.7 saved it. */
const run07 = (side, fps) => ({
  fps,
  low: fps * 0.7,
  tail: fps * 0.5,
  peaks: [12, 48, 11],
  stride: 12,
  metric: "MsBetweenPresents",
  time: 1000 / fps,
  count: fps * 30,
  side,
  scenario: "Demo",
  note: "",
  included: true,
  profile: "",
  conditions: "Imported · Demo",
  at: "12/21/2026, 5:57:50 PM",
  source: "CSV",
});

test("runs saved by 0.7 load, chart and compare", () => {
  const saved = [106, 107, 105.5]
    .map((fps) => run07("After", fps))
    .concat([100, 101, 99].map((fps) => run07("Before", fps)));
  const runs = restore(JSON.stringify(saved), null);
  assert.equal(runs.length, 6);
  assert.equal(Math.round(runs[0].seconds), 30);
  assert.equal(runs[0].longest, 48);
  assert.deepEqual(runs[0].trace.longest, [12, 48, 11]);
  const side = (name) => runs.filter((run) => run.side === name);
  assert.match(
    compare(side("Before"), side("After")).headline,
    /^Faster and smoother: average up 6%/,
  );
});

test("the setup 0.7 recorded still blocks an unfair comparison", () => {
  const live = (side, driver) => ({
    ...run07(side, 100),
    source: "Live",
    conditions: JSON.stringify(["Demo", "24H2", [driver], 2560, 1440, 240]),
  });
  const [after, before] = restore(
    JSON.stringify([live("After", "566.14"), live("Before", "560.09")]),
    null,
  );
  assert.deepEqual(before.setup, {
    windows: "24H2",
    driver: "560.09",
    resolution: "2560 × 1440",
    refresh: 240,
  });
  assert.deepEqual(
    compare([before], [after]).problems.map((problem) => problem.issue),
    ["different graphics drivers"],
  );
});

test("the pair saved by 0.6 loads outside any comparison", () => {
  const pair = {
    Before: { fps: 100, low: 80, time: 10, count: 3000, at: "yesterday" },
    After: { fps: 110, low: 85, time: 9.1, count: 3300, at: "today" },
  };
  const runs = restore(null, JSON.stringify(pair));
  assert.deepEqual(
    runs.map((run) => [run.side, run.source, run.included, run.scenario]),
    [
      ["Before", "0.6", false, ""],
      ["After", "0.6", false, ""],
    ],
  );
  assert.equal(runs[0].trace, undefined);
});

test("damaged storage never breaks the page", () => {
  for (const saved of [null, "", "{", "null", "7", '{"a":1}'])
    assert.deepEqual(restore(saved, "nonsense"), []);
  const mixed = [
    null,
    5,
    {},
    { side: "Before", fps: "x" },
    run07("Before", 90),
  ];
  assert.equal(restore(JSON.stringify(mixed), null).length, 1);
});

test("the same capture is only accepted once", () => {
  const [run] = restore(JSON.stringify([run07("Before", 100)]), null);
  assert.ok(isDuplicate([run], { ...run, side: "After" }));
  assert.ok(!isDuplicate([run], { ...run, fps: 100.01 }));
});

test("runs left out of the current comparison are counted, older ones are not", () => {
  const list = [{ skipped: true }, { included: true }, { tests: ["a"] }];
  assert.equal(leftOut([...list, { skipped: true }]), 2);
  assert.equal(leftOut([]), 0);
});
