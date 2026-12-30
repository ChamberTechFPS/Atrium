import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { kinds, proofOf, sources, topics, videos } from "../src/sources.mjs";

const read = (path) =>
  JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const { settings } = read("src/sources.json");
/** Every setting a page or a video may be about, written as in a profile's rules. */
const known = new Set([
  ...read("src/windows.json").map(({ id }) => "windows/" + id),
  ...read("catalog.json").games.flatMap(({ slug, files, manual }) => [
    ...(files ?? []).flatMap((file) =>
      file.settings.map(({ key }) => slug + "/" + key),
    ),
    ...(manual ?? []).map(({ label }) => slug + "/" + label),
  ]),
]);
const isPlainLink = (url) => {
  const { protocol, search } = new URL(url);
  return protocol === "https:" && !/utm_|[?&](ref|tag|aff|si)=/.test(search);
};

test("every source is complete and listed once", () => {
  assert.ok(sources.length > 0);
  for (const name of ["id", "url"])
    assert.equal(
      new Set(sources.map((source) => source[name])).size,
      sources.length,
      name,
    );
  for (const source of sources) {
    assert.ok(source.title && source.publisher, source.id);
    assert.ok(Object.hasOwn(kinds, source.kind), source.id);
    assert.ok(
      topics.some(({ id }) => id === source.topic),
      source.id,
    );
    assert.ok(isPlainLink(source.url), source.url);
  }
  for (const { id } of topics)
    assert.ok(
      sources.some(({ topic }) => topic === id),
      id,
    );
});

test("each claim is one short sentence, and says what it doesn’t show", () => {
  for (const { id, shows, limits } of sources)
    for (const sentence of [shows, limits]) {
      assert.ok(sentence?.endsWith("."), id);
      assert.ok(sentence.length <= 140, `${id}: ${sentence.length}`);
    }
});

test("settings point at sources and settings that exist", () => {
  for (const [key, ids] of Object.entries(settings)) {
    assert.ok(known.has(key), key);
    assert.ok(ids.length > 0, key);
    assert.equal(new Set(ids).size, ids.length, key);
    assert.deepEqual(
      proofOf({ key }).sources.map(({ id }) => id),
      ids,
    );
  }
});

test("a page the Windows catalog cites isn’t listed twice", () => {
  const row = read("src/windows.json").find(({ id }) => id === "disable-vbs");
  const proof = proofOf({ key: "windows/disable-vbs", ...row });
  assert.equal(proof.cited, null);
  assert.ok(proof.sources.some(({ url }) => url === row.evidenceSource));
});

test("a measured result links to the page that has it", () => {
  const { url } = sources.find(({ id }) => id === "gamersnexus-power-plan");
  for (const id of ["power-processor", "scheme"]) {
    const row = read("src/windows.json").find((entry) => entry.id === id);
    assert.match(row.evidenceNote, /2017/, id);
    assert.equal(row.evidenceSource, url, id);
    assert.equal(proofOf({ key: "windows/" + id, ...row }).cited, null, id);
  }
});

test("videos, once there are any, are complete", () => {
  assert.equal(new Set(videos.map(({ url }) => url)).size, videos.length);
  for (const { title, url, tested, settings } of videos) {
    assert.ok(title, url);
    assert.match(
      url,
      /^https:\/\/(www\.youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}([?&]t=\d+s?)?$/,
    );
    assert.ok(tested, "Say which hardware and game: " + url);
    assert.ok(settings.length > 0, url);
    for (const key of settings) assert.ok(known.has(key), key);
  }
});
