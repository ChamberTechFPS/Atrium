import test from "node:test";
import assert from "node:assert/strict";
import { plan, picks, parseProfile } from "../src/model.mjs";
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
