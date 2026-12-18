# Atrium

Windows x64 desktop preview 0.4.0 · Tauri 2, Rust, React, TypeScript

## Set up your PC

Open **Personalize** on Home or **Run setup again** in Settings. First-time users start in the wizard. The scan reads CPU, graphics adapters and drivers, RAM, display mode, Windows version, device type and the availability of Windows controls. You can correct the device type. Choose whether you use an OLED display. Windows display mode alone does not identify panel technology.

1. **Hardware** starts with Competitive selected. Efficient keeps the existing power plan's device savings. You can turn off running-game detection.
2. **Usage** asks about Xbox, recording or streaming, work or school, controllers and mouse acceleration. Yes and Not sure preserve the related features. For example, recording or working on the PC excludes foreground CPU priority changes. Unknown device types avoid desktop power changes.
3. **Profile** shows the proposed changes and explains the choices. Pick **Save for later** to go to Home, or **Save & review** to open the confirmation screen. Neither option applies tweaks. Expand a category in review to see each benefit and trade-off. Only **Apply and verify** begins the write.

**Personalized** is a starting point for Windows. It keeps the active profile’s game rules. The recommendations use a local set of rules, without benchmarking or predicting FPS. Desktop power decisions consider CPU cores, multi-chip X3D, memory and workload. Windows 11 graphics suggestions consider the listed driver and adapter. Seeing a driver cannot prove that a game supports a feature. Services, scheduled tasks, security changes and all Caution entries are excluded. Running setup again preserves older profiles and reuses an identical unedited recommendation.

**Esports** is a separate built-in preset. It includes every applicable Playbook control, including optional service changes. It ignores the usage answers. This can disable Xbox, Game Pass, recording, Windows Search and keyboard accessibility shortcuts. Faster shutdown can cause lost work. Review the cautions first. Selecting a preset never restores earlier values. Use Recovery to reverse prior changes.

- The 111 controls include 109 with Playbook sources. The two GameOptimizer-only protection settings and 13 guide-only entries are excluded from Esports.
- With OLED selected, 108 candidates include auto-hide and a five-minute timeout. With a non-OLED screen, 107 candidates include keeping the display awake on AC. Not sure leaves all three display choices alone, for 106 candidates. Hardware checks, unavailable controls and values that already match reduce the actual change count.
- Esports is always available from the profile selector. Editing it creates a copy. Export saves the resolved settings as a normal profile. Rerun setup on a different PC to tailor recommendations to its hardware.

## Choose what to tune

On Home, select a profile or create a copy. Switching profiles only changes the preview. Choose **PC settings** for Windows or **Game settings** for a single game. Each screen has its own review and confirmation. Atrium rejects mixed apply requests.

PC settings has nine categories. **Add** saves a choice to the active profile. Click **In profile** to leave a setting alone on future applies. Removing a choice leaves the current Windows value in place. Use **Recovery** to undo a previous apply. Search across categories or filter to **Pending changes**, **In profile**, **Available**, **Guides only** or **Unavailable**. The original three options keep their earlier profile behavior. In the original Competitive profile, later Windows options start excluded.

**Source & details** shows exactly which values a choice touches. Review explains what you gain, what might stop working, the scope and when a change takes effect. Entries marked **Caution** require extra confirmation. See [the offline Windows guide](WINDOWS.md) for the full list.

**Changed back** appears on Home when a Windows or game update, another app or an in-game menu reverses a setting Atrium applied. Each scan compares the values Atrium last wrote with the current ones. Re-apply reviews only those settings, separately for Windows and each game. Settings you've removed from the active profile, undone sessions and running games are left out. Game detection starts with sessions applied in this version and covers the ten sessions Recovery keeps.

Game settings retains **Keep current** and **Show pending only**. Expand **Recent changes** on Home or open **Recovery** to see change reports. Undo applies to the last session, which can include both scopes in older versions.

Close any older copy of Atrium first. Run `Atrium.exe` beside `WebView2Loader.dll` with Microsoft Edge WebView2 Runtime installed. This unsigned development build needs no installation. Start it normally. Scanning is read-only. Machine-wide changes request administrator access at apply or restore time.

## What this build covers

- Setup and a local dashboard for the CPU, graphics adapters, memory, active display mode, board and OS.
- 111 Windows controls from the two source projects, including all ten GameOptimizer definitions. Recording is split into per-account and machine policy choices. All 20 Playbook service changes and nine scheduled tasks are individually selectable if readable. Service changes affect startup type. They leave running services alone.
- 13 guide-only entries explain the remaining setup actions, including app removal, disabling security protections, boot changes and replacing power plans. Atrium never runs the Playbook scripts. It tunes individual values on the active power plan, mostly on AC power. The OLED screen timeout covers AC and battery. Switch back to the same plan for recovery. The processor option skips X3D CPUs with more than eight cores. The paging choice requires at least 8 GB of installed RAM.
- New values are verified by reading them back. Windows policy, OS build, drivers and hardware can affect whether a setting actually takes effect. PC tweaks are optional and may reduce performance. Leave services, accessibility settings, power and security options alone unless the trade-off suits your system.
- Four editable game profiles plus a Valorant checklist. Close a game before editing. Unknown or missing keys, multiple file copies and read-only files can block automatic changes. Changing settings can alter visuals and gameplay. No FPS gain is guaranteed.
- The editor saves profiles locally. Export and import profile JSON through Profiles. Automatic values are recalculated on the destination. Only values defined by the shipped rules or signed game catalog are supported.
- Settings accepts a GameOptimizer catalog JSON and detached RSA signature together. The release keys are public verification keys from the original project. The app contains no private keys or update client.
- Recovery saves original values and ten recent sessions. It checks for newer edits. Each game file is one recovery unit. Related Windows values are changed together. On a failed write, Atrium tries to roll back that group and keeps verified changes from other groups. Review any warnings before retrying. Undo restores values, including deleting previously absent values. Empty registry keys can remain. Backups cannot restore lost work or undo side effects such as lost cloud synchronization.

## Scope and limits

This first slice detects running games while the window is open. No automatic temporary system changes, app uninstallation, ISO authoring, client reports or performance benchmarking are included. Hardware adaptation uses GameOptimizer's placeholders and a GPU check. It does not test render modes or frame rates. The source catalog has not been validated against live installations of all games. Detection may miss nonstandard library paths. Application code makes no network requests. Windows and WebView2 may have their own services.

## Source map

- [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) local snapshot from D:/GameOptimizer. Windows definitions match the pinned tweaks.json. The elevation helper is adapted from its Windows implementation. Copied catalog.json and its signature, games, tweaks.json, Inter and its license. Adapted Rust catalog, detection, specs, file-format code and editor functions. Drafts are test inputs only. Atrium has its own UI, local recovery journal and command handlers.
- [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) task snapshots and supporting text live in source/playbook. Windows choices and explanations are adapted from this revision. See the included Playbook license and upstream licensing terms before redistribution.
- Only these two projects supply tuning definitions. Run `node tools/windows.mjs` to regenerate src/windows.json and WINDOWS.md. The Rust engine compiles the catalog into the executable. Game catalog updates do not replace Windows targets. See src-tauri/src/system.rs and src-tauri/src/system/native.rs. The architectural banner is generated artwork. The icon is a placeholder.

## Build and test

Use Node 22.12+ or 24, pnpm, a current Rust toolchain, WebView2 and the matching Windows linker. This workspace also has a machine-local PowerShell environment in .local.ps1 for the portable GNU tools.

```powershell
pnpm install --frozen-lockfile
node tools/windows.mjs --check
pnpm build
pnpm test
cargo test --offline --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml --features custom-protocol
```

The optional read-only Windows probe runs with `cargo test --offline --manifest-path src-tauri/Cargo.toml system::tests::probe -- --ignored --nocapture`. On a new machine run cargo fetch first. For development run pnpm dev and cargo run --manifest-path src-tauri/Cargo.toml in separate terminals. The browser alone has no hardware bridge. tests/ui.cjs runs an offline simulated workflow against dist using Playwright and installed Edge. Make playwright available to Node before running it.

## Local data

The in-app privacy policy is available before setup and in Settings. Profiles, display preference and running-game detection use the app's local WebView storage. The questionnaire answers themselves and the hardware scan stay in memory. Exported profiles contain rule choices and can reflect your usage preferences. Recovery files and imported catalog data live under %LOCALAPPDATA%/app.atrium.desktop. Backups can contain complete configuration files and Windows settings. Machine-wide changes also keep previous values under HKLM\\SOFTWARE\\Atrium\\Recovery for verification by the administrator helper. These local snapshots persist after undo and removal of the app. Removing backups can prevent recovery. No accounts, cloud upload or telemetry are built into Atrium.
