import test from "node:test";
import assert from "node:assert/strict";
import { awaitingRestart } from "../src/app/restart.mjs";
import { definitions } from "../src/model.mjs";

const booted = 1_800_000_000;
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
