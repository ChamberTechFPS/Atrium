// Put Intel's PresentMon where the installer build looks for it. The hash the app checks at run
// time also decides here, so a build can't ship another file.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const address =
  "https://github.com/GameTechDev/PresentMon/releases/download/v2.6.1/PresentMon-2.6.1-x64.exe";
const engine = readFileSync(
  new URL("../src-tauri/src/benchmark.rs", import.meta.url),
  "utf8",
);
const expected = engine.match(/TOOL_HASH: &str =\s*"([0-9a-f]{64})"/)?.[1];
if (!expected) throw Error("benchmark.rs has no TOOL_HASH.");
const folder = new URL("../src-tauri/vendor/", import.meta.url);
const target = new URL("PresentMon.exe", folder);
const matches = (bytes) =>
  createHash("sha256").update(bytes).digest("hex") === expected;

let present = false;
try {
  present = matches(readFileSync(target));
} catch {}
if (!present) {
  const response = await fetch(address);
  if (!response.ok) throw Error("GitHub answered " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!matches(bytes)) throw Error("PresentMon doesn't match TOOL_HASH.");
  mkdirSync(folder, { recursive: true });
  writeFileSync(target, bytes);
}
console.log("PresentMon.exe matches " + expected);
