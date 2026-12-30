// Describe an installer in atrium-update.json and sign that with the offline ChamberTech key.
//   node tools/sign-update.mjs <path-to-private-key.pem> <path-to-installer.exe>
// Refuses a key inside this repository and a key the app doesn't trust. Never run this in CI.
import {
  createHash,
  createPublicKey,
  verify as verifySignature,
} from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { installerFor, notesFor, releaseVersion, tagFor } from "./release.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));

/** The keys compiled into the app, as Node key objects. */
export function trustedKeys(
  source = readFileSync(join(root, "src-tauri/src/catalog.rs"), "utf8"),
) {
  // Only the names in TRUSTED_MODULI count. The tests in that file mention other keys.
  const names = source
    .match(/TRUSTED_MODULI: &\[&str\] = &\[([^\]]+)\]/)[1]
    .match(/\w+/g);
  return names
    .map(
      (name) =>
        source.match(RegExp(`const ${name}: &str = "([0-9a-fA-F]*)"`))[1],
    )
    .filter(Boolean)
    .map((hex) =>
      createPublicKey({
        format: "jwk",
        key: {
          kty: "RSA",
          n: Buffer.from(hex, "hex").toString("base64url"),
          e: "AQAB",
        },
      }),
    );
}
export const isTrusted = (content, signature, keys = trustedKeys()) =>
  keys.some((key) => verifySignature("sha256", content, key, signature));

/** openssl from PATH, or the one Git for Windows brings without adding it to PATH. */
export function findOpenssl() {
  if (!spawnSync("openssl", ["version"]).error) return "openssl";
  const bundled = join(
    process.env.ProgramFiles ?? "C:\\Program Files",
    "Git\\usr\\bin\\openssl.exe",
  );
  return existsSync(bundled) ? bundled : "openssl";
}

/** The exact bytes that get signed. The app refuses unknown fields. */
export function manifestFor(version, installer, notes) {
  return Buffer.from(
    JSON.stringify(
      {
        kind: "atrium-update-1",
        version,
        size: installer.length,
        sha256: createHash("sha256").update(installer).digest("hex"),
        notes,
      },
      null,
      2,
    ) + "\n",
  );
}

function main([keyPath, installerPath]) {
  if (!keyPath || !installerPath)
    throw Error(
      "Usage: node tools/sign-update.mjs <path-to-private-key.pem> <path-to-installer.exe>",
    );
  const key = realpathSync(keyPath);
  const inside = relative(root, key);
  if (!isAbsolute(inside) && inside !== ".." && !inside.startsWith(".." + sep))
    throw Error(
      "The private key is inside the repository. Keep it on its removable drive.",
    );
  const version = releaseVersion();
  if (basename(installerPath) !== installerFor(version))
    throw Error(
      `This checkout is version ${version}, so the installer has to be ${installerFor(version)}.`,
    );
  const folder = dirname(realpathSync(installerPath));
  const manifest = join(folder, "atrium-update.json");
  const signature = manifest + ".sig";
  const content = manifestFor(
    version,
    readFileSync(installerPath),
    notesFor(version),
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(manifest, content);
  // openssl asks for the passphrase itself, so it never passes through this script.
  const signed = spawnSync(
    findOpenssl(),
    ["dgst", "-sha256", "-sign", key, "-out", signature, manifest],
    { stdio: "inherit" },
  );
  if (signed.error || signed.status !== 0) {
    unlinkSync(manifest);
    throw Error(
      signed.error?.code === "ENOENT"
        ? "openssl wasn't found. Install Git for Windows, which includes it."
        : "openssl didn't sign the update.",
    );
  }
  if (!isTrusted(content, readFileSync(signature))) {
    unlinkSync(signature);
    unlinkSync(manifest);
    throw Error("The app doesn't trust this key, so nothing was kept.");
  }
  console.log(
    `Signed Atrium ${version}. Upload both files to ${tagFor(version)}:`,
  );
  console.log(manifest + "\n" + signature);
}

if (process.argv[1]?.endsWith("sign-update.mjs"))
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
