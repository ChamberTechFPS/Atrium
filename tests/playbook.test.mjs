import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { definitions, featureRules, parseProfile } from "../src/model.mjs";
import {
  appsToRemove,
  cleanup,
  decides,
  defaultAnswers,
  guided,
  keptBy,
  leftOut,
  parseAnswers,
  playbookRules,
  stillApplied,
  xboxAnswer,
} from "../src/playbook.mjs";
import { playbook } from "../src/recommend.mjs";
import { stillComing, upcomingGames } from "../src/upcoming.mjs";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const picked = (answers, hw) =>
  Object.entries(playbookRules(answers, hw))
    .filter(([, mode]) => mode === "auto")
    .map(([key]) => key.slice(8));
const x3d = { cpu: "AMD Ryzen 9 9950X3D", cores: 16 };

test("the defaults match what the Playbook ticks for a new PC", () => {
  const answers = defaultAnswers();
  const chosen = picked(answers);
  for (const id of [...decides.gamebar, ...decides.mouse, ...decides.keys])
    assert.ok(chosen.includes(id), id);
  for (const id of [...decides.xbox, ...decides.updates])
    assert.ok(!chosen.includes(id), id);
  assert.deepEqual(answers.apps, []);
  for (const { key } of guided) assert.equal(answers[key], false, key);
});

test("the complete Playbook is every control its questions leave on", () => {
  const all = {
    ...defaultAnswers(),
    oled: true,
    updates: true,
    xbox: "all",
  };
  const everything = playbook.map(({ id }) => id);
  assert.deepEqual(
    picked(all).sort(),
    everything.filter((id) => id !== "power-display").sort(),
  );
  // The two screen timeouts exclude each other.
  const lcd = picked({ ...all, oled: false });
  assert.ok(lcd.includes("power-display"));
  assert.ok(!lcd.includes("power-oled") && !lcd.includes("oled-bar"));
});

test("Atrium never lowers Windows security from an answer", () => {
  const all = Object.fromEntries(guided.map(({ key }) => [key, true]));
  assert.deepEqual(
    picked({ ...defaultAnswers(), ...all }),
    picked(defaultAnswers()),
  );
  for (const id of picked({ ...defaultAnswers(), ...all }))
    assert.notEqual(definitions[id].category, "Windows security", id);
});

test("the tested depth adds no unproven or risky setting that wasn't asked for", () => {
  const asked = Object.values(decides).flat();
  const chosen = picked({ ...defaultAnswers(), depth: "tested" });
  assert.ok(chosen.length > 40);
  for (const id of chosen.filter((id) => !asked.includes(id))) {
    assert.notEqual(definitions[id].evidence, "unproven", id);
    assert.notEqual(definitions[id].impact, "Caution", id);
  }
  // An answer counts in both depths.
  assert.ok(chosen.includes("access-sticky"));
});

test("each answer changes exactly its own settings", () => {
  const base = {
    ...defaultAnswers(),
    gamebar: false,
    mouse: false,
    keys: false,
  };
  for (const [question, value] of [
    ["gamebar", true],
    ["mouse", true],
    ["keys", true],
    ["updates", true],
    ["xbox", "all"],
  ]) {
    const before = picked(base);
    const added = picked({ ...base, [question]: value }).filter(
      (id) => !before.includes(id),
    );
    assert.deepEqual(added.sort(), [...decides[question]].sort(), question);
  }
});

test("a processor that needs Game Bar keeps it unless someone asks", () => {
  assert.equal(defaultAnswers(x3d).gamebar, false);
  assert.ok(!picked(defaultAnswers(x3d), x3d).includes("game-capture-off"));
  assert.ok(
    picked({ ...defaultAnswers(x3d), gamebar: true }, x3d).includes(
      "game-capture-off",
    ),
  );
});

test("a question is closed only when protections keep all of its settings", () => {
  assert.equal(keptBy("mouse", []), undefined);
  assert.equal(keptBy("mouse", ["access"]), "Accessibility & touch");
  // Protecting recording leaves the controller shortcut open.
  assert.equal(keptBy("gamebar", ["stream"]), undefined);
  assert.ok(keptBy("gamebar", ["xbox"]));
  assert.ok(keptBy("xbox", ["xbox"]));
});

test("only chosen apps that are on the PC are removed, and Xbox stays while protected", () => {
  const installed = [
    "clipchamp",
    "spotify",
    "xbox-app-and-game-pass-app",
    "xbox-overlays-and-identity-providers",
  ];
  const answers = { ...defaultAnswers(), apps: ["clipchamp", "phone-link"] };
  assert.deepEqual(appsToRemove(answers, installed, []), ["clipchamp"]);
  assert.deepEqual(appsToRemove({ ...answers, xbox: "app" }, installed, []), [
    "clipchamp",
    "xbox-app-and-game-pass-app",
  ]);
  assert.equal(
    appsToRemove({ ...answers, xbox: "all" }, installed, []).length,
    3,
  );
  assert.deepEqual(
    appsToRemove({ ...answers, xbox: "all" }, installed, ["xbox"]),
    ["clipchamp"],
  );
});

test("Game Bar stays for anyone who records or uses a controller", () => {
  const answers = { ...defaultAnswers(), xbox: "all" };
  const installed = [
    "xbox-app-and-game-pass-app",
    "xbox-overlays-and-identity-providers",
  ];
  for (const id of ["stream", "controllers"]) {
    assert.deepEqual(appsToRemove(answers, installed, [id]), [installed[0]]);
    assert.equal(xboxAnswer("all", [id]), "app");
    assert.equal(xboxAnswer("keep", [id]), "keep");
  }
  assert.equal(xboxAnswer("all", ["work"]), "all");
  assert.equal(xboxAnswer("app", ["xbox"]), "keep");
});

test("a declined answer offers to restore what was applied before", () => {
  const applied = ["mouse-accel-off", "power-display", "tips", "vbs-on", "cs2"];
  const left = (answers, protections = []) =>
    stillApplied(
      playbookRules({ ...defaultAnswers(), ...answers }),
      applied,
      protections,
    ).sort();
  assert.deepEqual(left({}), []);
  assert.deepEqual(left({ mouse: false }), ["mouse-accel-off"]);
  // The other screen timeout can only be set once this one is restored.
  assert.deepEqual(left({ oled: true }), ["power-display"]);
  assert.deepEqual(left({}, ["access"]), ["mouse-accel-off"]);
});

test("choices made on the Windows page outlast new answers", () => {
  const rules = (answers, edits) =>
    playbookRules({ ...defaultAnswers(), ...answers }, {}, edits);
  const edits = {
    "windows/tips": "protect",
    "windows/mouse-accel-off": "protect",
    "windows/updates": "auto",
    "windows/power-oled": "auto",
    "windows/vbs-on": "auto",
    "windows/gone": "auto",
  };
  const result = rules({}, edits);
  assert.equal(result["windows/tips"], "protect");
  assert.equal(result["windows/mouse-accel-off"], "protect");
  assert.equal(result["windows/vbs-on"], "auto");
  // Only the question can add these.
  assert.equal(result["windows/updates"], "protect");
  assert.equal(result["windows/power-oled"], "protect");
  assert.ok(!("windows/gone" in result));
});

test("installing updates yourself still lets Windows look for them", () => {
  const fields = Object.fromEntries(
    definitions.updates.fields.map(({ name, set }) => [name, set]),
  );
  assert.deepEqual(fields, { NoAutoUpdate: "0", AUOptions: "2" });
});

test("the cleanup list keeps what the Playbook promises to keep", () => {
  assert.equal(cleanup.length, 20);
  assert.ok(!cleanup.some(({ name }) => /xbox/i.test(name)));
  const packages = cleanup.flatMap((app) => app.packages).join(" ");
  for (const kept of [
    "WindowsStore",
    "DesktopAppInstaller",
    "Calculator",
    "Notepad",
  ])
    assert.ok(!packages.includes(kept), kept);
});

test("damaged or outdated answers fall back to the defaults", () => {
  const defaults = defaultAnswers();
  for (const raw of [null, 3, "x", [], { xbox: "burn", mouse: "yes" }])
    assert.deepEqual(parseAnswers(raw, defaults), defaults);
  const saved = parseAnswers(
    { xbox: "app", mouse: false, apps: ["spotify", "windows"], extra: 1 },
    defaults,
  );
  assert.equal(saved.xbox, "app");
  assert.equal(saved.mouse, false);
  assert.deepEqual(saved.apps, ["spotify"]);
  assert.ok(!("extra" in saved));
});

test("the profile the answers make can be shared and read again", () => {
  const rules = playbookRules(defaultAnswers());
  const shared = { name: "Playbook", format: 1, rules: Object.entries(rules) };
  assert.deepEqual(parseProfile(shared).rules, rules);
  assert.ok(leftOut.every((entry) => entry?.impact === "Guide"));
  assert.equal(featureRules.length, 5);
});

test("coming-soon games are the drafts, and never a game Atrium already has", () => {
  const drafts = readdirSync(new URL("../games/drafts/", import.meta.url))
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(read("games/drafts/" + file)))
    .map(({ slug, name }) => ({ slug, name }));
  const bySlug = (a, b) => (a.slug < b.slug ? -1 : 1);
  assert.deepEqual([...upcomingGames].sort(bySlug), drafts.sort(bySlug));
  const { games } = JSON.parse(read("catalog.json"));
  assert.equal(stillComing(games).length, upcomingGames.length);
  assert.equal(
    stillComing([...games, { slug: "rust" }]).length,
    upcomingGames.length - 1,
  );
});
