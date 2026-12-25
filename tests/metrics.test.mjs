import test from "node:test";
import assert from "node:assert/strict";
import { decode, measure, median } from "../src/metrics.mjs";

const near = (actual, expected, message) =>
  assert.ok(
    Math.abs(actual - expected) < 1e-6 * Math.abs(expected),
    `${message ?? "value"}: ${actual} is not ${expected}`,
  );

// The three headers PresentMon 2.6.1 can write, copied from the bundled program.
const v1 =
  "Application,ProcessID,SwapChainAddress,Runtime,SyncInterval,PresentFlags,Dropped,TimeInSeconds,msInPresentAPI,msBetweenPresents,AllowsTearing,PresentMode,msUntilRenderComplete,msUntilDisplayed,msBetweenDisplayChange,msFlipDelay";
const v2Default =
  "Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,TimeInMs,MsBetweenSimulationStart,MsBetweenPresents,MsBetweenDisplayChange,MsInPresentAPI,MsRenderPresentLatency,MsUntilDisplayed,CPUStartTimeInMs,MsBetweenAppStart,MsCPUBusy,MsCPUWait";
const v2Metrics =
  "Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,CPUStartTime,FrameTime,CPUBusy,CPUWait,DisplayLatency,DisplayedTime,AnimationError,AnimationTime,MsFlipDelay";

/** A row for one of the headers above. Columns that are not given stay "0.05". */
const row = (header, values) =>
  header
    .split(",")
    .map((name) => values[name] ?? "0.05")
    .join(",");
const capture = (header, frames, line = "\r\n") =>
  [
    header,
    ...frames.map((frame) =>
      row(header, {
        Application: "cs2.exe",
        ProcessID: "4242",
        SwapChainAddress: "0x1C5A0",
        Dropped: "0",
        ...frame,
      }),
    ),
  ].join(line);
const repeat = (count, frame) => Array.from({ length: count }, () => frame);

test("a live recording from the bundled PresentMon is readable", () => {
  const run = measure(
    capture(
      v1,
      repeat(3000, { msBetweenPresents: "10", msBetweenDisplayChange: "10" }),
    ),
    "CS2.exe",
  );
  near(run.fps, 100);
  near(run.low, 100);
  near(run.seconds, 30);
  assert.equal(run.basis, "screen");
  assert.equal(run.shown, 1);
});

test("average FPS is frames over time, not the mean of momentary FPS", () => {
  const run = measure(
    "Application,MsBetweenPresents\n" +
      "a.exe,5\n".repeat(100) +
      "a.exe,20\n".repeat(100),
    "a.exe",
  );
  // 200 frames in 2.5 seconds. Averaging 200 and 50 FPS would claim 125.
  near(run.fps, 80);
  assert.equal(run.basis, "game");
});

test("1% low is the average speed of the slowest 1% of frames", () => {
  const run = measure(
    "Application,FrameTime\n" +
      "a.exe,5\n".repeat(990) +
      "a.exe,40\n".repeat(5) +
      "a.exe,60\n".repeat(5),
    "a.exe",
  );
  near(run.low, 1000 / 50);
  assert.equal(run.usual, 5);
  assert.equal(run.longest, 60);
});

test("each PresentMon column set gives the frame time, whatever the column order", () => {
  const wrong = {
    MsBetweenSimulationStart: "99",
    MsBetweenAppStart: "99",
    MsCPUBusy: "99",
  };
  const modern = repeat(300, {
    ...wrong,
    MsBetweenPresents: "8",
    MsBetweenDisplayChange: "8",
  });
  near(measure(capture(v2Default, modern), "cs2.exe").fps, 125);
  const reversed = v2Default.split(",").reverse().join(",");
  near(measure(capture(reversed + ",End", modern), "cs2.exe").fps, 125);
  const run = measure(
    capture(v2Metrics, repeat(300, { FrameTime: "8", DisplayedTime: "8" })),
    "cs2.exe",
  );
  near(run.fps, 125);
  assert.equal(run.basis, "screen");
});

test("dropped frames count for speed, and slow frames are timed at the screen", () => {
  // Every third frame is dropped, so the next one stays up twice as long.
  const frames = Array.from({ length: 3000 }, (_, i) => ({
    msBetweenPresents: "4",
    Dropped: i % 3 === 1 ? "1" : "0",
    msBetweenDisplayChange: ["4", "0", "8"][i % 3],
  }));
  const run = measure(capture(v1, frames), "cs2.exe");
  near(run.fps, 250);
  near(run.low, 125);
  near(run.shown, 2 / 3);
  const noValue = frames.map((frame) => ({
    MsBetweenPresents: "4",
    MsBetweenDisplayChange:
      frame.Dropped === "1" ? "NA" : frame.msBetweenDisplayChange,
  }));
  near(measure(capture(v2Default, noValue), "cs2.exe").low, 125);
});

test("frames sent in bursts but shown evenly are not called stutter", () => {
  const frames = Array.from({ length: 4000 }, (_, i) => ({
    msBetweenPresents: i % 4 ? "0.5" : "18.5",
    msBetweenDisplayChange: "5",
  }));
  const run = measure(capture(v1, frames), "cs2.exe");
  near(run.fps, 200);
  near(run.low, 200);
});

test("files without usable display times are timed from the game's side", () => {
  const frames = Array.from({ length: 1000 }, (_, i) => ({
    msBetweenPresents: "10",
    msBetweenDisplayChange: i < 500 ? "10" : "0",
  }));
  const run = measure(capture(v1, frames), "cs2.exe");
  assert.equal(run.basis, "game");
  assert.equal(run.shown, undefined);
  near(run.low, 100);
});

test("the main window is measured, not a menu or an overlay", () => {
  const header = "Application,ProcessID,SwapChainAddress,MsBetweenPresents\n";
  const overlay =
    header +
    "game.exe,1,GAME,5\ngame.exe,1,GAME,5\ngame.exe,1,OVERLAY,10\n".repeat(
      1000,
    );
  near(measure(overlay, "game.exe").fps, 200, "overlay beside the game");
  const menu =
    header +
    "game.exe,1,MENU,2.5\n".repeat(2000) +
    "game.exe,1,GAME,16\n".repeat(1500);
  near(measure(menu, "game.exe").fps, 62.5, "menu before the game");
  const idle =
    header +
    "game.exe,1,IDLE,9000\ngame.exe,1,IDLE,5\n" +
    "game.exe,1,GAME,5\n".repeat(1000);
  near(measure(idle, "game.exe").fps, 200, "window that was idle before");
});

test("files saved again by a spreadsheet or PowerShell are read correctly", () => {
  const german =
    "Application;ProcessID;MsBetweenPresents\n" + "a.exe;1;10,5\n".repeat(200);
  near(measure(german, "a.exe").fps, 1000 / 10.5, "semicolons");
  near(measure(german.replaceAll(";", "\t"), "a.exe").fps, 1000 / 10.5, "tabs");
  const quoted =
    '"Application","PresentMode","MsBetweenPresents"\n' +
    '"a.exe","Composed: ""Copy"", GPU","10,5"\n'.repeat(200);
  near(measure(quoted, "a.exe").fps, 1000 / 10.5, "quoted cells");
  const plain =
    "Application,MsBetweenPresents\r\n" + "a.exe,10\r\n".repeat(200);
  for (const encoding of ["utf8", "utf16le"]) {
    const bytes = Buffer.from("\uFEFF" + plain, encoding);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.length,
    );
    near(measure(decode(buffer), "a.exe").fps, 100, encoding);
  }
});

test("a file that cannot be measured says what to do", () => {
  const csv =
    "Application,FrameTime\n" + "a.exe,0\na.exe,NA\na.exe,5\n".repeat(99);
  assert.throws(
    () => measure(csv, "a.exe"),
    /Only 99 frames from a\.exe.*at least 100/,
  );
  near(measure(csv + "a.exe,5", "a.exe").fps, 200);
  assert.throws(() => measure("", "a.exe"), /No frame data found/);
  assert.throws(() => measure("Name,Value\n1,2", "a.exe"), /No frame data/);
  assert.throws(
    () => measure(csv, "b.exe"),
    /holds frames from a\.exe, not from b\.exe/,
  );
  assert.throws(
    () => measure("Application,Other\na.exe,1\n", "a.exe"),
    /no frame times/,
  );
});

test("the chart keeps every freeze at its place in time", () => {
  const run = measure(
    "Application,FrameTime\n" +
      "a.exe,10\n".repeat(1000) +
      "a.exe,2000\n" +
      "a.exe,10\n".repeat(800),
    "a.exe",
  );
  assert.equal(run.trace.usual.length, 240);
  assert.equal(run.trace.longest.length, 240);
  const frozen = run.trace.longest.flatMap((ms, i) => (ms === 2000 ? [i] : []));
  // The freeze starts after 10 of 20 seconds and lasts 2 seconds, a tenth of the chart.
  assert.equal(frozen[0], 120);
  assert.ok(frozen.length >= 24 && frozen.length <= 25);
});

test("an ordinary slow frame is one spike in the chart, wherever it falls", () => {
  for (const place of [5, 12, 13, 700]) {
    const frames = Array.from({ length: 3000 }, (_, i) =>
      i === place ? "a.exe,60" : "a.exe,10",
    );
    const { trace } = measure(
      "Application,FrameTime\n" + frames.join("\n"),
      "a.exe",
    );
    assert.equal(trace.longest.filter((ms) => ms === 60).length, 1);
    assert.ok(trace.usual.every((ms) => ms === 10));
  }
});

test("median of even and odd lists", () => {
  assert.equal(median([20, 30, 10, 40]), 25);
  assert.equal(median([3, 1, 2]), 2);
});
