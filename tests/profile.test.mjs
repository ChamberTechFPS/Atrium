import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptSecurity,
  definitions,
  parseProfile,
  picks,
  plan,
} from "../src/model.mjs";
const r = {
  id: "fps",
  now: "60",
  want: "144",
  values: { 90: "90" },
  supported: true,
};
test("a new monitor changes the automatic target, not personal overrides", () => {
  const rules = parseProfile({
    format: 1,
    name: "player",
    rules: [["game/fps", "90"]],
  }).rules;
  assert.equal(plan([r], rules, "game")[0].value, "90");
  assert.equal(plan([r], {}, "game")[0].value, "144");
});
test("unknown, protected and unavailable settings cannot enter a plan", () => {
  for (const v of ["protect", "arbitrary"])
    assert.deepEqual(picks(plan([r], { "game/fps": v }, "game")), []);
  assert.deepEqual(picks(plan([{ ...r, supported: false }], {}, "game")), []);
  assert.throws(() =>
    parseProfile({ format: 1, name: "test", rules: [["game/fps", {}]] }),
  );
});
test("numeric equivalents need no edits", () =>
  assert.equal(picks(plan([{ ...r, now: "144.000" }], {}, "game")).length, 0));
test("an imported profile cannot switch a Windows protection without an explicit yes", () => {
  const imported = parseProfile({
    format: 1,
    name: "Shared",
    rules: [
      ["windows/vbs-on", "auto"],
      ["windows/memory-integrity-on", "1"],
      ["windows/dark", "auto"],
      ["fortnite/vbs-on", "1"],
    ],
  });
  assert.deepEqual(imported.security, ["vbs-on", "memory-integrity-on"]);
  assert.deepEqual(imported.rules, {
    "windows/vbs-on": "protect",
    "windows/memory-integrity-on": "protect",
    "windows/dark": "auto",
    "fortnite/vbs-on": "1",
  });
  const rows = Object.values(definitions)
    .filter((d) => d.category === "Windows security")
    .map((d) => ({ ...d, supported: true, now: "0", want: "1" }));
  assert.deepEqual(picks(plan(rows, imported.rules, "windows")), []);

  const agreed = acceptSecurity(imported.rules, ["vbs-on"]);
  assert.deepEqual(
    picks(plan(rows, agreed, "windows")).map((p) => p.id),
    ["vbs-on"],
  );
  assert.equal(
    acceptSecurity(imported.rules, ["end-tasks"])["windows/end-tasks"],
    undefined,
  );
});
test("a profile that leaves Windows protections alone asks nothing", () => {
  const rules = [["windows/vbs-on", "protect"]];
  const imported = parseProfile({ format: 1, name: "Shared", rules });
  assert.deepEqual(imported.security, []);
  assert.deepEqual(imported.rules, Object.fromEntries(rules));
});
