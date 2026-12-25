import test from "node:test";
import assert from "node:assert/strict";
import {
  definitions,
  featureRules,
  readProtections,
  protectedBy,
  filteredRules,
  plan,
  picks,
  parseProfile,
} from "../src/model.mjs";
import { esportsRules } from "../src/recommend.mjs";

const rows = Object.keys(definitions).map((id) => ({
  id,
  supported: true,
  now: "old",
  want: "new",
  values: {},
}));
test("feature rules refer to writable Windows settings only", () => {
  for (const f of featureRules)
    for (const id of f.settings) assert.ok(definitions[id]?.fields.length, id);
});
test("protected choices are excluded across Esports, import, and filtered copies", () => {
  const preset = esportsRules("no");
  const imported = parseProfile({
    format: 1,
    name: "Streaming",
    rules: Object.entries(preset),
  }).rules;
  for (const f of featureRules) {
    const active = [f.id];
    const safe = filteredRules(imported, active);
    const before = picks(plan(rows, imported, "windows", active));
    assert.ok(before.length > 0);
    for (const id of f.settings) {
      assert.equal(
        before.some((r) => r.id === id),
        false,
      );
      assert.equal(safe["windows/" + id], "protect");
    }
    assert.deepEqual(before, picks(plan(rows, safe, "windows", [])));
    assert.deepEqual(preset, imported);
  }
});
test("overlapping preferences and local storage failures", () => {
  assert.equal(
    protectedBy("service-xboxnetapisvc", ["stream", "xbox"]).length,
    2,
  );
  globalThis.window = { localStorage: { getItem: () => '["stream"]' } };
  try {
    const choice = rows.find((r) => r.id === "game-capture-off");
    assert.equal(
      plan([choice], esportsRules("no"), "windows")[0].reason,
      "Feature protected",
    );
    assert.equal(plan([choice], {}, "fortnite")[0].ready, true);
    window.localStorage.getItem = () => "{";
    assert.equal(readProtections().length, featureRules.length);
  } finally {
    delete globalThis.window;
  }
});
