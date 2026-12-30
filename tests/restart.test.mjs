import test from "node:test";
import assert from "node:assert/strict";
import { awaitingRestart, leftWaiting } from "../src/app/restart.mjs";
import { definitions } from "../src/model.mjs";

const booted = 1_700_000_000;
const session = (at, ...rows) => ({
  at,
  changes: rows.map(([id]) => ({ id })),
  report: rows.map(([id, status = "Verified"]) => ({ id, status })),
});
const name = (id) => definitions[id].name;

test("only changes that need a restart and are newer than the last one wait for it", () => {
  assert.equal(definitions["gpu-scheduling"].when, "Restart");
  assert.notEqual(definitions["game-mode-on"].when, "Restart");
  const history = [
    session(booted + 90, ["gpu-scheduling"], ["game-mode-on"], ["fortnite"]),
    session(booted + 60, ["gpu-scheduling"], ["usb-global"]),
    session(booted - 60, ["kernel-memory"]),
  ];
  assert.deepEqual(awaitingRestart(history, booted), [
    name("gpu-scheduling"),
    name("usb-global"),
  ]);
  assert.deepEqual(awaitingRestart(history, booted + 100), []);
});

test("a refused change waits for nothing, one Atrium couldn't confirm does", () => {
  const history = [
    session(booted + 1, ["gpu-scheduling", "Not changed"]),
    session(booted + 1, ["usb-global", "Check settings"]),
  ];
  assert.deepEqual(awaitingRestart(history, booted), [name("usb-global")]);
});

test("without a boot time or a report nothing breaks", () => {
  const history = [{ at: booted + 1, changes: [{ id: "gpu-scheduling" }] }];
  assert.deepEqual(awaitingRestart(history, null), []);
  assert.deepEqual(awaitingRestart(history), []);
  assert.equal(awaitingRestart(history, booted).length, 1);
});

test("a change from a clock that ran ahead doesn't wait forever", () => {
  const history = [session(booted + 14_400, ["gpu-scheduling"])];
  assert.deepEqual(awaitingRestart(history, booted, [], booted + 60), []);
  assert.equal(awaitingRestart(history, booted, [], booted + 14_400).length, 1);
});

test("undoing a change that already worked waits for a restart", () => {
  const scan = (history, now) => ({
    history,
    windows: [{ id: "gpu-scheduling", now }],
    hw: { bootedAt: booted },
  });
  const now = booted + 100;
  const active = scan([session(booted - 9, ["gpu-scheduling"])], "2");
  const left = leftWaiting(active, scan([], "1"), now);
  assert.deepEqual(left, [{ id: "gpu-scheduling", at: now }]);
  assert.deepEqual(awaitingRestart([], booted, left, now), [
    name("gpu-scheduling"),
  ]);
  assert.deepEqual(awaitingRestart([], now + 1, left, now + 9), []);
  // Windows never started using this one, so its undo is finished at once.
  const fresh = scan([session(booted + 9, ["gpu-scheduling"])], "2");
  assert.deepEqual(leftWaiting(fresh, scan([], "1"), now), []);
  // A forgotten change keeps its value and still waits.
  assert.deepEqual(leftWaiting(fresh, scan([], "2"), now), [
    { id: "gpu-scheduling", at: booted + 9 },
  ]);
  // An undo that Windows refused leaves the change listed.
  assert.deepEqual(leftWaiting(fresh, fresh, now), []);
});
