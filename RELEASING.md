# Releasing Atrium

An installed Atrium asks GitHub for the newest release that isn't a pre-release. It only accepts what the offline ChamberTech key signed. CI builds the installer, and the signature is added by hand.

## Publish a version

1. Set the version in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then run a cargo command so `Cargo.lock` follows. Use three plain numbers, such as 0.1.1.
2. Add a `## 0.1.1 · Title` section at the top of `CHANGELOG.md`. The first eight list items become the notes people see in the app.
3. Run `node tools/release.mjs`. It stops if the version differs between files.
4. Commit, push to main and wait for CI. Then push the tag `release-0.1.1`.
5. The Release workflow tests everything, builds the installer and leaves it in a **draft** release.
6. Download `Atrium_0.1.1_x64-setup.exe` and `SHA256SUMS.txt` from the draft into an empty folder and compare the hash. Install it and try it.
7. Connect the drive with the signing key and run:

   ```powershell
   node tools/sign-update.mjs <path-to-private-key.pem> <path-to-installer.exe>
   ```

   It uses the openssl that comes with Git for Windows, and openssl asks for the passphrase. The script writes `atrium-update.json` and `atrium-update.json.sig` next to the installer and checks them with the key inside the app.
8. Upload both files to the draft and publish it as the **latest release**, not as a pre-release. From then on, installed copies offer the update.

Upload all files before you publish. A release without a signed manifest is ignored by the app, but it also hides the update before it.

To withdraw an update, mark the release as a pre-release. Copies that already updated stay on it, because Atrium never goes back to an older version. Publish a higher version to fix those.

## Tags

The previews used the tags `v0.1.0` to `v0.7.0`. Releases use `release-<version>`, so they never collide with those.

## Update game settings only

Copy the signed `catalog.json` and `catalog.json.sig` from GameOptimizer to main in one commit. **Check for updates** fetches them from there. If the new catalog needs an engine change, release a new Atrium first. Older versions ask people to update instead of using a catalog they can't read. When a game moves out of `games/drafts`, remove it from `src/upcoming.mjs`.

## The signing key

- It never goes into this repository, GitHub or a CI secret, and no file here may name its location.
- The app trusts the moduli in `src-tauri/src/catalog.rs`. To rotate, add the new one as the spare and ship a release signed with the old key. Keep signing with the old key for as long as you can, because a copy that skipped that release trusts nothing else. Once you sign with the new key, such a copy says it can't trust the update and has to be reinstalled by hand.
- The installer has no Windows code signature yet, so SmartScreen can warn on the first install.

## Build the installer locally

```powershell
node tools/fetch-presentmon.mjs
pnpm build
pnpm installer
```

The result is in `src-tauri/target/release/bundle/nsis`.
