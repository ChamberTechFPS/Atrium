// What the release tools share: the version, its notes and the names of the files.
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8").replaceAll(
    "\r",
    "",
  );

/** The one version number, after checking that every file agrees on it. */
export function releaseVersion() {
  const { version } = JSON.parse(read("src-tauri/tauri.conf.json"));
  const cargo = read("src-tauri/Cargo.toml").match(/^version = "(.+)"$/m)?.[1];
  const lock = read("src-tauri/Cargo.lock").match(
    /name = "atrium"\nversion = "(.+)"/,
  )?.[1];
  const log = read("CHANGELOG.md").match(/^## (\d+\.\d+\.\d+)/m)?.[1];
  const found = { tauri: version, cargo, lock, changelog: log };
  if (Object.values(found).some((other) => other !== version))
    throw Error("The version differs between files: " + JSON.stringify(found));
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw Error(
      "The updater only understands versions like 0.1.0, not " + version,
    );
  return version;
}

/** The changelog's section for a version, without its heading. */
export function changelogFor(version, text = read("CHANGELOG.md")) {
  const section = text
    .split(/^(?=## )/m)
    .find((part) => part.startsWith("## " + version + " "));
  if (!section) throw Error("CHANGELOG.md has no section for " + version);
  return section.slice(section.indexOf("\n") + 1).trim();
}

/** The first sentences of the section's list, as plain text for the app. */
export function notesFor(version, text) {
  return changelogFor(version, text)
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .slice(0, 8)
    .map((line) =>
      line
        .slice(2)
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*`]/g, ""),
    );
}

export const tagFor = (version) => "release-" + version;
/** What Tauri's bundler calls the installer, and what the app asks GitHub for. */
export const installerFor = (version) => `Atrium_${version}_x64-setup.exe`;

if (process.argv[1]?.endsWith("release.mjs")) {
  const version = releaseVersion();
  const tag = process.argv[2];
  if (tag && tag !== tagFor(version))
    throw Error(`Tag ${tag} doesn't match version ${version}.`);
  console.log(changelogFor(version));
}
