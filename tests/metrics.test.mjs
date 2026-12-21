import test from "node:test";
import assert from "node:assert/strict";
import { measure, median, verdict } from "../src/metrics.mjs";

test("average FPS, slowest percentile and dominant swap chain", () => {
  const csv =
    "Application,ProcessID,SwapChainAddress,MsBetweenPresents\r\n" +
    "game.exe,1,A,10\r\n".repeat(99) +
    "game.exe,1,A,40\r\n" +
    "game.exe,1,B,20\r\n".repeat(90) +
    "other.exe,1,A,100\r\n".repeat(200);
  const { fps, low, time, count, tail, peaks } = measure(csv, "GAME.EXE");
  assert.deepEqual(
    { fps, low, time, count },
    { fps: 1000 / 10.3, low: 25, time: 10.3, count: 100 },
  );
  assert.equal(tail, null);
  assert.equal(peaks.at(-1), 40);
});
test("0.1% lows and bounded chronological peaks", () => {
  const result = measure(
    "Application,FrameTime\n" + "a.exe,5\n".repeat(999) + "a.exe,20\n",
    "a.exe",
  );
  assert.equal(result.tail, 50);
  assert.equal(result.peaks.length, 250);
  assert.equal(result.peaks.at(-1), 20);
});
test("median and cautious run comparisons", () => {
  assert.equal(median([20, 30, 10, 40]), 25);
  const runs = [1, 2, 3].map((i) => ({
    fps: 99 + i,
    low: 80,
    time: 10,
    count: 3000,
    scenario: "demo",
  }));
  assert.match(verdict(runs, runs), /No clear change/);
  assert.match(verdict(runs, runs.slice(0, 1)), /Preliminary/);
  assert.match(
    verdict(
      runs,
      runs.map((r) => ({ ...r, conditions: "different" })),
    ),
    /differ/,
  );
  assert.match(
    verdict(
      runs,
      runs.map((r) => ({ ...r, fps: r.fps + 20 })),
    ),
    /higher/,
  );
});
test("ignore nonpositive and missing frames, reject short captures", () => {
  const csv =
    "Application,FrameTime\n" + "a.exe,0\na.exe,NA\na.exe,5\n".repeat(99);
  assert.throws(() => measure(csv, "a.exe"), /100 frames/);
  assert.equal(measure(csv + "a.exe,5", "a.exe").fps, 200);
  assert.throws(() => measure("", "a.exe"), /No frame data/);
});
