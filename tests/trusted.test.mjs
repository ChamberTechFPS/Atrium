import { test } from "node:test";
import assert from "node:assert/strict";
import { observe, compareFields } from "../src/trusted-model.mjs";
const data = {
  hw: { refresh: 120, gpus: [{ name: "Card", driver: "1" }] },
  games: [
    {
      slug: "game",
      name: "Game",
      found: true,
      rows: [
        {
          name: "Quality",
          id: "q",
          now: "1",
          want: "2",
          values: { 1: "High" },
        },
      ],
    },
  ],
  windows: [{ id: "game-mode-on", now: null, supported: true }],
  history: ["secret"],
  original: ["secret"],
};
test("Session ignores targets and journal, records actual values", () => {
  const fields = observe(data, "Balanced");
  assert.equal(JSON.stringify(fields).includes("secret"), false);
  assert.equal(fields.find((f) => f.id === "settings/game/q").raw, "1");
  const next = structuredClone(data);
  next.games[0].rows[0].want = "4";
  next.hw.gpus[0].driver = "2";
  const changed = compareFields(fields, observe(next, "Balanced")).filter(
    (f) => f.status === "Different",
  );
  assert.deepEqual(
    changed.map((f) => f.label),
    ["Card driver"],
  );
});
test("Unobserved settings stay unknown, default is distinct from missing", () => {
  const next = structuredClone(data);
  next.games = [];
  next.windows[0].supported = false;
  const rows = compareFields(observe(data, "Balanced"), observe(next, "Other"));
  assert.equal(rows.find((r) => r.id === "settings/game/q").status, "Unknown");
  assert.equal(
    rows.find((r) => r.id === "windows/game-mode-on").status,
    "Unknown",
  );
  assert.equal(rows.find((r) => r.id === "pc/power").status, "Different");
});
