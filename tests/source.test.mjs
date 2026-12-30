import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  definitions,
  plan,
  picks,
  parseProfile,
  setRule,
} from "../src/model.mjs";
import { evidenceLevels } from "../src/evidence.mjs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const choices = Object.values(definitions);
const fields = choices.flatMap((d) => d.fields);
const fixtures = choices.map((d) => ({
  ...d,
  now: null,
  want: d.fields[0]?.set ?? "fixed",
  supported: d.fields.length > 0,
}));
test("catalog and offline guide regenerate from pinned inputs", () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL("../tools/windows.mjs", import.meta.url)),
    "--check",
  ]);
  assert.equal(choices.length, 124);
  assert.equal(choices.filter((x) => x.fields.length).length, 112);
  assert.equal(new Set(choices.map((d) => d.category)).size, 9);
  const component = read("src/PCSettings.tsx");
  for (const d of choices) {
    assert.ok(d.why && d.risk && d.target && d.when && d.name, d.id);
    assert.ok(
      component.includes('"' + d.category + '"') ||
        component.includes("  " + d.category + ": ["),
      d.category,
    );
    assert.match(d.source, /^(GameOptimizer|Playbook)/);
    assert.equal(!d.fields.length, d.impact === "Guide");
    assert.ok(d.fields.every((f) => d.admin === (f.hive === "HKLM")));
  }
});
test("every entry says how much is known about it in one short sentence", () => {
  const levels = evidenceLevels.map((level) => level.id);
  assert.deepEqual(levels, ["proven", "situational", "preference", "unproven"]);
  for (const d of choices) {
    assert.ok(levels.includes(d.evidence), d.id);
    assert.match(d.evidenceNote, /^[A-Z].*\.$/, d.id);
    assert.doesNotMatch(d.evidenceNote, /[.!?]\s/, d.id);
    assert.ok(d.evidenceNote.length <= 110, d.id);
    assert.ok(
      d.evidenceSource === null || d.evidenceSource.startsWith("https://"),
      d.id,
    );
    assert.ok(d.evidence !== "proven" || d.evidenceSource, d.id);
    assert.doesNotMatch(d.why + d.risk + d.evidenceNote, /[–—]/, d.id);
  }
});
test("entries that can lose work, break an input method or slow games down ask for consent", () => {
  for (const id of [
    "app-timeout",
    "end-tasks",
    "service-timeout",
    "recall",
    "service-tabletinputservice",
    "service-xblgamesave",
    "access-sticky",
    "access-toggle",
    "access-filter",
    "capture-policy",
    "power-processor",
    "power-throttling",
    "network-throttle-off",
    "kernel-memory",
    "vbs-on",
    "memory-integrity-on",
    "updates",
  ])
    assert.equal(definitions[id].impact, "Caution", id);
});
test("all ten GameOptimizer entries match exactly once, even when split by permission", () => {
  const go = JSON.parse(read("tweaks.json")).tweaks;
  assert.equal(go.length, 10);
  for (const choice of go) {
    const rows =
      choice.id === "game-capture-off"
        ? [definitions[choice.id], definitions["capture-policy"]]
        : [definitions[choice.id]];
    for (const { key, hive, name, type, set } of choice.values) {
      assert.deepEqual(
        fields.filter(
          (f) =>
            f.hive === hive &&
            f.key.toLowerCase() === key.toLowerCase() &&
            f.name.toLowerCase() === name.toLowerCase(),
        ),
        [{ key, hive, name, type, set }],
      );
      assert.ok(
        rows
          .flatMap((d) => d.fields)
          .some((f) => f.key === key && f.name === name),
      );
    }
  }
});
test("the Playbook service and task inventory stays in sync", () => {
  const source = read("source/playbook/3-services.yml.txt").replaceAll(
    "\r",
    "",
  );
  const services = [
    ...source.matchAll(
      /!service:\s+name: '([^']+)'\s+operation: change\s+startup: 4/g,
    ),
  ].map((m) => m[1]);
  const tasks = [
    ...source.matchAll(
      /!scheduledTask:\s+path: '([^']+)'\s+operation: disable/g,
    ),
  ].map((m) => m[1]);
  assert.equal(services.length, 20);
  assert.equal(tasks.length, 9);
  assert.deepEqual(
    fields
      .filter((f) => f.type === "service" && f.set === "4")
      .map((f) => f.name),
    services,
  );
  assert.deepEqual(
    fields.filter((f) => f.type === "task" && f.set === "0").map((f) => f.name),
    tasks,
  );
  assert.ok(!fields.some((f) => f.name === "Debugger"));
  for (const id of ["vbs-on", "memory-integrity-on"])
    assert.equal(definitions[id].fields[0].set, "1");
});
test("older profiles do not opt into new changes, guides cannot be imported as writes", () => {
  const original = {
    "windows/min-animate": "protect",
    "windows/menu-delay-off": "protect",
  };
  assert.deepEqual(
    picks(plan(fixtures, original, "windows")).map((p) => p.id),
    ["game-mode-on"],
  );
  const opts = Object.fromEntries(
    fixtures.map((r) => ["windows/" + r.id, "auto"]),
  );
  assert.equal(picks(plan(fixtures, opts, "windows")).length, 112);
  for (const row of fixtures) {
    if (!row.fields.length)
      assert.equal(
        picks(plan([{ ...row, supported: true }], opts, "windows")).length,
        0,
      );
    assert.equal(
      picks(plan([{ ...row, supported: false }], opts, "windows")).length,
      0,
    );
    assert.equal(
      picks(plan([{ ...row, now: row.want }], opts, "windows")).length,
      0,
    );
  }
});
test("power choices are exclusive and reject conflicting imports", () => {
  const opts = setRule(
    { "windows/power-oled": "auto" },
    "windows/power-display",
    "auto",
  );
  assert.equal(opts["windows/power-oled"], "protect");
  assert.throws(() =>
    parseProfile({
      name: "test",
      format: 1,
      rules: [
        ["windows/power-oled", "auto"],
        ["windows/power-display", "auto"],
      ],
    }),
  );
});
test("untrusted rules cannot set Windows values or change registry destinations", () => {
  for (const mode of ["2000", "HKLM", "arbitrary"]) {
    assert.deepEqual(
      picks(plan([fixtures[0]], { "windows/game-mode-on": mode }, "windows")),
      [],
    );
  }
  assert.deepEqual(
    picks(
      plan(
        [{ ...fixtures[0], id: "unknown" }],
        { "windows/unknown": "auto" },
        "windows",
      ),
    ),
    [],
  );
});
