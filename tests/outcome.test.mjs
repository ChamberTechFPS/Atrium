import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOutcome } from "../src/app/outcome.mjs";

test("an unconfirmed game write is explained once", () => {
  const detail =
    "Another program changed this file right after Atrium did, so check the game's settings.";
  const items = [
    { id: "shadows", name: "Shadows" },
    { id: "vsync", name: "V-Sync" },
  ];
  const session = {
    at: 1,
    changes: [{ id: "fortnite" }],
    report: items.map(({ id, name }) => ({
      id: "fortnite",
      key: id,
      label: name,
      before: "1",
      after: "0",
      status: "Check settings",
      detail,
    })),
  };
  const shown = (warnings) => applyOutcome({ items, session, warnings });
  const { unverified, notes } = shown(["Fortnite: " + detail]);
  assert.deepEqual(
    unverified.map((row) => row.detail),
    [detail, detail],
  );
  assert.deepEqual(notes, []);
  // Anything the rows don't say is still shown.
  const other = "Atrium couldn't save its change history.";
  assert.deepEqual(shown([other]).notes, [other]);
});
