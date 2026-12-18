import test from "node:test";
import assert from "node:assert/strict";
import { definitions, parseProfile, plan, picks } from "../src/model.mjs";
import {
  recommend,
  esportsRules,
  playbook,
  summarize,
  withEsports,
  uniqueName,
} from "../src/recommend.mjs";
const controls = Object.values(definitions).filter((d) => d.fields.length);
const rows = controls.map((d) => ({
  id: d.id,
  now: null,
  want: "new",
  supported: true,
}));
const desktop = {
  cpu: "AMD Ryzen 7 7800X3D",
  cores: 8,
  device: "desktop",
  ramGb: 32,
  os: "Windows 11 Pro",
  gpus: [{ name: "RTX 4070", driver: "fixture" }],
};
const gaming = {
  goal: "competitive",
  capture: "no",
  xbox: "no",
  work: "no",
  controller: "no",
  mouse: "no",
  oled: "no",
};
const enabled = (rules, id) => rules["windows/" + id] === "auto";
const selected = (rules) =>
  Object.keys(rules)
    .filter((k) => rules[k] === "auto")
    .map((k) => k.slice(8))
    .sort();
test("Esports covers every Playbook control across display types and excludes guides and GameOptimizer-only entries", () => {
  const all = playbook.map((d) => d.id).sort();
  assert.equal(all.length, 109);
  const combined = new Set();
  for (const oled of ["yes", "no", "unknown"]) {
    const rules = esportsRules(oled);
    const omitted =
      oled === "yes"
        ? ["power-display"]
        : oled === "no"
          ? ["power-oled", "oled-bar"]
          : ["power-display", "power-oled", "oled-bar"];
    assert.deepEqual(
      selected(rules),
      all.filter((id) => !omitted.includes(id)),
    );
    assert.equal(enabled(rules, "vbs-on"), false);
    assert.equal(enabled(rules, "memory-integrity-on"), false);
    assert.deepEqual(
      parseProfile({ name: "Esports", format: 1, rules: Object.entries(rules) })
        .rules,
      rules,
    );
    selected(rules).forEach((id) => combined.add(id));
  }
  assert.deepEqual([...combined].sort(), all);
});
test("gaming desktop, laptop and efficient profiles take different power decisions", () => {
  const pc = recommend(desktop, gaming, rows).rules;
  for (const id of [
    "power-processor",
    "power-usb",
    "power-pcie",
    "game-mode-on",
    "game-priority",
    "foreground-boost",
    "gpu-scheduling",
    "mouse-accel-off",
    "game-capture-off",
    "controller-bar",
  ])
    assert.ok(enabled(pc, id), id);
  for (const [hw, a] of [
    [{ ...desktop, device: "laptop" }, gaming],
    [{ ...desktop, device: "unknown" }, gaming],
    [desktop, { ...gaming, device: "laptop" }],
    [desktop, { ...gaming, goal: "efficient" }],
  ]) {
    const rules = recommend(hw, a, rows).rules;
    for (const id of ["power-processor", "power-usb", "power-pcie"])
      assert.equal(enabled(rules, id), false, id);
  }
});
test("multi-chip X3D, missing drivers, RAM and OS gate relevant suggestions", () => {
  for (const hw of [
    { cpu: "9950X3D", cores: 16 },
    { ramGb: null },
    { ramGb: 4 },
    { cores: 2 },
  ])
    assert.equal(
      enabled(
        recommend({ ...desktop, ...hw }, gaming, rows).rules,
        "power-processor",
      ),
      false,
    );
  assert.ok(
    enabled(
      recommend({ ...desktop, ramGb: 16 }, gaming, rows).rules,
      "search-priority",
    ),
  );
  for (const hw of [
    { gpus: [] },
    { gpus: [{ name: "RTX 4090" }] },
    { os: "Windows 10 Pro" },
  ]) {
    const rules = recommend({ ...desktop, ...hw }, gaming, rows).rules;
    for (const id of ["windowed-games", "gpu-scheduling"])
      assert.equal(enabled(rules, id), false);
  }
});
test("each usage question changes the plan and uncertainty preserves the related settings", () => {
  const guards = {
    capture: [
      "game-capture-off",
      "controller-bar",
      "foreground-boost",
      "game-priority",
      "gpu-scheduling",
    ],
    xbox: ["game-capture-off", "controller-bar"],
    work: ["foreground-boost", "game-priority", "min-animate", "edge-start"],
    mouse: ["mouse-accel-off"],
    controller: ["controller-bar"],
  };
  for (const [answer, ids] of Object.entries(guards)) {
    for (const value of ["yes", "unknown", undefined]) {
      const rules = recommend(
        desktop,
        { ...gaming, [answer]: value },
        rows,
      ).rules;
      for (const id of ids)
        assert.equal(enabled(rules, id), false, answer + " " + id);
    }
  }
});
test("personalized profiles never select a caution, guide, service, security change or unavailable target", () => {
  const blocked = rows.map((r) => ({
    ...r,
    supported: r.id !== "game-mode-on",
  }));
  for (const bits of Array.from({ length: 64 }, (_, i) => i)) {
    const answers = Object.fromEntries(
      ["capture", "xbox", "work", "mouse", "controller", "oled"].map(
        (key, i) => [key, bits & (1 << i) ? "yes" : "no"],
      ),
    );
    const { rules } = recommend(desktop, answers, blocked);
    assert.equal(enabled(rules, "game-mode-on"), false);
    assert.equal(enabled(rules, "power-oled"), answers.oled === "yes");
    assert.equal(enabled(rules, "oled-bar"), answers.oled === "yes");
    assert.equal(enabled(rules, "power-display"), false);
    for (const id of selected(rules)) {
      const d = definitions[id];
      assert.ok(!["Caution", "Guide"].includes(d.impact), id);
      assert.ok(
        !["Services", "Windows security", "Scheduled tasks"].includes(
          d.category,
        ),
        d.category,
      );
    }
  }
});
test("wizard and apply agree on skipped and already-matching entries", () => {
  const current = rows.map((r) => ({
    ...r,
    supported: r.id !== "service-fax",
    now: r.id === "game-mode-on" ? "new" : null,
  }));
  const rules = esportsRules("yes");
  const result = summarize(current, rules);
  assert.equal(result.selected.length, 108);
  assert.equal(result.matched.length, 1);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.ready.length, 106);
  assert.equal(result.admin, true);
  assert.ok(result.cautions > 0);
  assert.deepEqual(
    picks(result.ready),
    picks(
      plan(
        current.map((r) => ({ ...r, ...definitions[r.id] })),
        rules,
        "windows",
      ),
    ),
  );
});
test("an older installation keeps custom profiles, order, names and rules when Esports is added", () => {
  const old = [
    { name: "Esports", rules: { "windows/game-mode-on": "protect" } },
    { name: "Family", rules: {} },
  ];
  const p = withEsports(old);
  assert.deepEqual(p.slice(0, 2), old);
  assert.equal(p[2].name, "Esports · Playbook");
  assert.equal(p[2].preset, "esports");
  assert.deepEqual(withEsports(p), p);
  assert.equal(uniqueName(p, "Family"), "Family 2");
});
test("a scan without readable controls produces no writes", () => {
  const missing = rows.map((d) => ({ ...d, supported: false }));
  assert.deepEqual(selected(recommend({}, gaming, missing).rules), []);
  assert.deepEqual(summarize(missing, esportsRules("no")).ready, []);
});
