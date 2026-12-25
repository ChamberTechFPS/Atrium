import test from "node:test";
import assert from "node:assert/strict";
import { definitions, parseProfile, plan, picks } from "../src/model.mjs";
import {
  esportsRules,
  features,
  playbook,
  presetPolicy,
  recommend,
  summarize,
  symptoms,
  uniqueName,
  withEsports,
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
  os: "Windows 11 Pro",
  gpus: [{ name: "NVIDIA GeForce RTX 4070 Ti", driver: "fixture" }],
};
const answersWith = (value) =>
  Object.fromEntries([...features, ...symptoms].map(({ key }) => [key, value]));
const enabled = (rules, id) => rules["windows/" + id] === "auto";
const selected = (rules) =>
  Object.keys(rules)
    .filter((k) => rules[k] === "auto")
    .map((k) => k.slice(8))
    .sort();
const assertHonest = (rules) => {
  for (const id of selected(rules)) {
    assert.notEqual(definitions[id].evidence, "unproven", id);
    assert.ok(!["Caution", "Guide"].includes(definitions[id].impact), id);
    assert.notEqual(definitions[id].category, "Windows security", id);
  }
};
test("Esports picks the Playbook controls that have evidence or suit the preset, and nothing risky", () => {
  const counts = { yes: 53, no: 51, unknown: 51 };
  for (const [oled, count] of Object.entries(counts)) {
    const rules = esportsRules(oled);
    assertHonest(rules);
    assert.equal(selected(rules).length, count, oled);
    assert.equal(enabled(rules, "power-oled"), oled === "yes");
    assert.equal(enabled(rules, "oled-bar"), oled === "yes");
    for (const id of presetPolicy.leaveToYou)
      assert.equal(enabled(rules, id), false, id);
    assert.deepEqual(
      parseProfile({ name: "Esports", format: 1, rules: Object.entries(rules) })
        .rules,
      rules,
    );
  }
});
test("the preset policy alone can bring back an Esports preset with every Playbook control", () => {
  const everything = {
    evidence: ["proven", "situational", "preference", "unproven"],
    caution: true,
    leaveToYou: [],
  };
  const combined = new Set();
  for (const [oled, count] of [
    ["yes", 108],
    ["no", 107],
    ["unknown", 106],
  ]) {
    const chosen = selected(esportsRules(oled, {}, everything));
    assert.equal(chosen.length, count, oled);
    chosen.forEach((id) => combined.add(id));
  }
  assert.deepEqual([...combined].sort(), playbook.map((d) => d.id).sort());
  assert.equal(combined.size, 109);
});
test("GPU scheduling is only suggested for cards that support DLSS Frame Generation", () => {
  const answers = answersWith("no");
  for (const [name, driver, expected] of [
    ["NVIDIA GeForce RTX 4070 Ti", "1", true],
    ["NVIDIA GeForce RTX 5060 Laptop GPU", "1", true],
    ["NVIDIA GeForce RTX 3080", "1", false],
    ["Quadro RTX 4000", "1", false],
    ["AMD Radeon RX 7900 XTX", "1", false],
    ["NVIDIA GeForce RTX 4070 Ti", null, false],
  ]) {
    const hw = { ...desktop, gpus: [{ name, driver }] };
    const personal = recommend(hw, answers, rows).rules;
    assert.equal(enabled(personal, "gpu-scheduling"), expected, name);
    const esports = esportsRules("no", hw);
    assert.equal(enabled(esports, "gpu-scheduling"), expected, name);
  }
});
test("Game Bar recording stays untouched on X3D processors with two chiplets", () => {
  const answers = answersWith("no");
  for (const [cpu, cores, expected] of [
    ["AMD Ryzen 7 9800X3D", 8, true],
    ["AMD Ryzen 9 9950X3D", 16, false],
    ["AMD Ryzen 9 9950X", 16, true],
  ]) {
    const hw = { ...desktop, cpu, cores };
    const personal = recommend(hw, answers, rows).rules;
    assert.equal(enabled(personal, "game-capture-off"), expected, cpu);
    assert.equal(
      enabled(esportsRules("no", hw), "game-capture-off"),
      expected,
      cpu,
    );
  }
});
test("unanswered questions leave only what suits every Windows 11 gaming PC", () => {
  for (const value of ["unknown", "yes", undefined]) {
    const answers = Object.fromEntries(features.map(({ key }) => [key, value]));
    assert.deepEqual(selected(recommend(desktop, answers, rows).rules), [
      "game-mode-on",
      "windowed-games",
    ]);
  }
  for (const hw of [{ gpus: [] }, { os: "Windows 10 Pro" }])
    assert.deepEqual(
      selected(recommend({ ...desktop, ...hw }, {}, rows).rules),
      ["game-mode-on"],
    );
});
test("every setup question changes exactly the settings it names", () => {
  const plain = { ...desktop, gpus: [{ name: "Radeon", driver: "1" }] };
  const base = selected(recommend(plain, {}, rows).rules);
  const added = (answers) =>
    selected(recommend(plain, answers, rows).rules).filter(
      (id) => !base.includes(id),
    );
  for (const { key, settings } of features)
    assert.deepEqual(added({ [key]: "no" }), [...settings].sort(), key);
  for (const { key, settings } of symptoms)
    assert.deepEqual(added({ [key]: "yes" }), [...settings].sort(), key);
  assert.deepEqual(added({ oled: "yes" }), ["oled-bar", "power-oled"]);
  assert.deepEqual(added({ oled: "no" }), []);
});
test("Personalized never selects an unproven, risky, security or unavailable setting", () => {
  const blocked = rows.map((r) => ({
    ...r,
    supported: r.id !== "game-mode-on",
  }));
  const questions = [...features, ...symptoms, { key: "oled" }];
  for (let bits = 0; bits < 2 ** questions.length; bits++) {
    const answers = Object.fromEntries(
      questions.map(({ key }, i) => [key, bits & (1 << i) ? "yes" : "no"]),
    );
    const { rules } = recommend(desktop, answers, blocked);
    assertHonest(rules);
    assert.equal(enabled(rules, "game-mode-on"), false);
    assert.equal(enabled(rules, "power-display"), false);
  }
});
test("wizard and apply agree on skipped and already-matching entries", () => {
  const current = rows.map((r) => ({
    ...r,
    supported: r.id !== "dark",
    now: r.id === "game-mode-on" ? "new" : null,
  }));
  const rules = esportsRules("yes");
  const result = summarize(current, rules);
  assert.equal(result.selected.length, 53);
  assert.equal(result.matched.length, 1);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.ready.length, 51);
  assert.equal(result.admin, true);
  assert.equal(result.cautions, 0);
  assert.deepEqual(
    result.evidence.map(({ id, count }) => [id, count]),
    [
      ["proven", 1],
      ["situational", 10],
      ["preference", 40],
      ["unproven", 0],
    ],
  );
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
  assert.deepEqual(
    selected(recommend({}, answersWith("no"), missing).rules),
    [],
  );
  assert.deepEqual(summarize(missing, esportsRules("no")).ready, []);
});
