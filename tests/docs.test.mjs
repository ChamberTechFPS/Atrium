// The documents people read must describe the app that ships.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { findDestination } from "../src/app/navigation.mjs";
import { definitions } from "../src/model.mjs";
import { upcomingGames } from "../src/upcoming.mjs";

const url = (path) => new URL("../" + path, import.meta.url);
const read = (path) => readFileSync(url(path), "utf8");
const guides = ["README.md", "GUIDE.md"];
const documents = [
  ...guides,
  "CHANGELOG.md",
  "RELEASING.md",
  "WINDOWS.md",
  "games/drafts/README.md",
];

test("the benchmark is described the way it works", () => {
  for (const path of guides) {
    const text = read(path);
    assert.doesNotMatch(
      text,
      /0\.1% low|\bmedian|within five seconds|overlap/i,
      path,
    );
    assert.match(text, /five seconds after the game is in front/i, path);
    assert.match(text, /\b1% low/, path);
  }
});

test("the guide lists every page and only names places that exist", () => {
  const guide = read("GUIDE.md");
  const [list] = guide.match(/(?<=## Find your way\n)[\s\S]*?(?=\n## )/);
  const places = [...list.matchAll(/^- \*\*([^*]+)\*\*/gm)].map((m) => m[1]);
  assert.ok(places.length >= 10);
  for (const place of places) assert.ok(findDestination(place), place);
  // Names and controls of the previews.
  assert.doesNotMatch(
    guide,
    /\*\*(Monitoring|PC settings|Add|ChamberTech)\*\*/,
  );
});

test("the counts in the documents match the catalog", () => {
  const rows = Object.values(definitions);
  const controls = rows.filter(({ fields }) => fields.length);
  const fromPlaybook = controls.filter(({ source }) =>
    source.includes("Playbook"),
  );
  assert.ok(read("README.md").includes(`${controls.length} Windows controls`));
  assert.ok(read("README.md").includes(`${upcomingGames.length} more games`));
  const guide = read("GUIDE.md");
  assert.ok(
    guide.includes(
      `${controls.length} controls include ${fromPlaybook.length} with Playbook sources`,
    ),
  );
  assert.ok(guide.includes(`${rows.length - controls.length} guide-only`));
});

test("commands name files in this repository, and no private path is published", () => {
  for (const path of documents) {
    const text = read(path);
    for (const [, script] of text.matchAll(/node ((?:tools|tests)\/[\w./-]+)/g))
      assert.ok(existsSync(url(script)), `${path} runs ${script}`);
    assert.doesNotMatch(text, /\b[A-Z]:[\\/]\w|\.local\.ps1/, path);
  }
});
