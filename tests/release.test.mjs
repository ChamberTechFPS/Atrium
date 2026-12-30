import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  changelogFor,
  installerFor,
  notesFor,
  releaseVersion,
  tagFor,
} from "../tools/release.mjs";
import {
  findOpenssl,
  isTrusted,
  manifestFor,
  trustedKeys,
} from "../tools/sign-update.mjs";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const engine = read("src-tauri/src/update.rs");
const signer = fileURLToPath(
  new URL("../tools/sign-update.mjs", import.meta.url),
);

test("every file agrees on the version, and it has notes", () => {
  const version = releaseVersion();
  const notes = notesFor(version);
  assert.ok(notes.length > 0 && notes.length <= 8);
  assert.ok(notes.every((note) => !/[*`\][]/.test(note)));
  assert.throws(() => changelogFor("9.9.9"));
});

test("only the first list of a version becomes notes", () => {
  const log =
    "# C\n\n## 0.2.0 · New\n\nIntro.\n\n- **Bold** `code` [link](https://a.b).\n\n## 0.1.0 · Old\n\n- Old.\n";
  assert.deepEqual(notesFor("0.2.0", log), ["Bold code link."]);
});

test("the app and the release tools use the same names", () => {
  assert.ok(engine.includes('"Atrium_{version}_x64-setup.exe"'));
  assert.equal(installerFor("1.2.3"), "Atrium_1.2.3_x64-setup.exe");
  assert.ok(engine.includes("releases/download/release-{}/{name}"));
  assert.equal(tagFor("1.2.3"), "release-1.2.3");
  const fields = engine
    .match(/struct Manifest \{([^}]+)\}/)[1]
    .match(/\w+(?=:)/g);
  const manifest = JSON.parse(manifestFor("1.2.3", Buffer.from("x"), ["n"]));
  assert.deepEqual(Object.keys(manifest), fields);
  assert.ok(engine.includes(`"${manifest.kind}"`));
});

test("the key check matches the app: the catalog passes, anything else fails", () => {
  const catalog = readFileSync(new URL("../catalog.json", import.meta.url));
  const signature = readFileSync(
    new URL("../catalog.json.sig", import.meta.url),
  );
  assert.ok(trustedKeys().length >= 1);
  // openssl prints a modulus in capitals.
  const source = read("src-tauri/src/catalog.rs").replace(
    /(const CURRENT_MODULUS_HEX: &str = ")([0-9a-f]+)/,
    (_, start, hex) => start + hex.toUpperCase(),
  );
  assert.ok(isTrusted(catalog, signature, trustedKeys(source)));
  assert.ok(isTrusted(catalog, signature));
  assert.ok(!isTrusted(Buffer.from("other"), signature));
});

test("a key the app doesn't trust leaves nothing behind", (t) => {
  if (spawnSync(findOpenssl(), ["version"]).error)
    return t.skip("needs openssl");
  const folder = mkdtempSync(join(tmpdir(), "atrium-sign-"));
  try {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const key = join(folder, "key.pem");
    writeFileSync(key, privateKey.export({ type: "pkcs8", format: "pem" }));
    const installer = join(folder, installerFor(releaseVersion()));
    writeFileSync(installer, "installer");
    const run = (...args) =>
      spawnSync(process.execPath, [signer, ...args], { encoding: "utf8" });
    const refused = run(key, installer);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /doesn't trust this key/);
    assert.throws(() => readFileSync(join(folder, "atrium-update.json")));
    assert.throws(() => readFileSync(join(folder, "atrium-update.json.sig")));
    assert.match(run(key, key).stderr, /installer has to be/);
    assert.match(run(signer, installer).stderr, /inside the repository/);
    const own = manifestFor("1.0.0", Buffer.from("x"), []);
    assert.ok(!isTrusted(own, sign("sha256", own, privateKey)));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
