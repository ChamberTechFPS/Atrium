# Atrium user guide

Atrium 0.1.0 for Windows x64 · Tauri 2, Rust, React, TypeScript

Close older copies, run the installer and open Atrium from the Start menu. Click or press a key to skip the portal animation. Windows reduced motion skips it automatically.

Home shows how many selected Windows settings match, how many of those have verified writes in Recovery, and how many need review. Unavailable settings and reversals appear when detected. A match can predate Atrium. The count is not a performance score.

From Games, select any supported title and choose **Pin to Home**. Pinning does not grant write access to unverified files. To measure another game, choose its executable on the Benchmark page. Only the file name is used.

## Apply the Playbook

Open **Playbook** in the sidebar. The questions follow the ones in the ChamberTech Playbook.

1. **This PC** asks what you use. Everything you switch on becomes a protected feature, which keeps related settings alone in every profile.
2. **Gaming** and **Display & input** cover Xbox, Game Bar, mouse acceleration, the accessibility shortcuts and OLED protection. A question is closed when a protected feature needs everything it would change.
3. **Apps** installs Chrome or Brave through Windows' own package manager and lists the preinstalled apps from the Playbook's list that are on this PC. Nothing is ticked at the start. Removing an app covers your account only, and undo doesn't bring it back.
4. **Security** can stop automatic Windows updates. Memory Integrity, Smart App Control and drive encryption are yours to change: Atrium adds the steps to your list and opens the right page.
5. **Review** shows what is left to do. **Complete** includes everything your answers allow. **Evidence only** leaves out unproven and Caution entries that you didn't ask for. Each part has its own button, and **Review changes** opens the same review as every other profile.

Your answers are saved as you go. The profile is called Playbook and is updated when you review again. Anything you took out of it on the Windows page stays out until you add it there again.

Changing an answer to No leaves the current Windows value alone. If Atrium changed it earlier, Review lists it under **Restore earlier changes**. The two screen timeouts exclude each other, so restore the old one before you apply the other.
 **What Atrium leaves out** lists the parts of the Playbook that only suit a fresh Windows, such as boot options and the power plan. **Create ISO** is coming soon.

## Keep Atrium up to date

Atrium asks GitHub for a newer version once when it starts and shows a button at the top if there is one. **Settings → Updates** has the switch for that, **Check for updates** and **Install update**. Checking also fetches newer game settings. Atrium downloads the installer, compares it with the signed description, closes, installs and opens again. Profiles, benchmarks and recovery files stay. It won't start an update while it is applying settings, changing apps or recording a benchmark.

Updates always install to your account's Atrium folder. A preview zip you still have is left alone, so delete it.

## More tools

- Choose **Explore dashboard** to scan without saving a setup profile. Ctrl+K searches tools, games and settings. Scroll inside the sidebar, collapse its groups or use the icons at its foot for Recovery and Settings.
- Open **Protected features** before reviewing Esports or imported profiles. Protect Xbox, capture and voice chat, controllers, accessibility and work dependencies. This filters the affected Windows rules across profiles. A filtered copy keeps those exclusions even after the protections are switched off. It cannot restore features already disabled.
- The dedicated Windows pages show related subsets of PC settings. Some controls appear on multiple pages. Review always covers all pending Windows choices. Review and confirm before applying.
- **Games → Library folders** accepts up to eight local folders. Detection is bounded by depth and folder count. Custom roots are discovery hints. Writes still require recognized settings files. If several accounts are found, select the intended file. Existing backups remain bound to their original locations.
- **Match Ready** checks the primary display mode, selected game, Windows servicing restart markers and companion tools. Practice confirmations last until you choose another game or close Atrium. An optional awake session keeps the PC and display awake while the chosen game runs. It releases the request on exit without switching power plans. Find router reads the Windows routing table and sends nothing. Only the separate Test action sends ten ICMP probes to the displayed private IPv4 gateway. Results describe the first hop only.
- **Monitoring** shows CPU, memory and the busiest Windows GPU engine when counters are available. **Applications** and **Drivers** show read-only registry inventories. Installed entries may be inactive or incomplete.
- **Trusted sessions** saves the latest scan locally for later comparisons. Rescan before saving. Profiles describe intended changes. Snapshots describe observed values. Only Recovery performs restores. Individual undo is available for reported items in the latest Windows-only session. An older or mixed session can require whole-session recovery.
- **ChamberTech** reads the deployment receipt and latest local Verify report when available. Preview the support JSON before saving or sharing it. Signed recommendations require a JSON envelope with kind set to atrium-recommendation-v1, profile set to a format 1 profile, and a separate 512-byte RSA SHA-256 signature from the trusted ChamberTech catalog signer over the exact JSON bytes. Review exclusions before saving as a local profile. Importing does not apply changes.

## Compare performance

Start the game, choose its process in Benchmark and record Before. Switch back within five seconds and play for 30 seconds. After changing settings, repeat the same scene under the same conditions for After. Compare multiple runs before drawing conclusions.

Live capture uses the bundled Intel PresentMon 2.6.1 x64 console application. Windows tracing permissions are required. Atrium checks the executable hash and tests trace access without elevation. If tracing is blocked, import a PresentMon CSV for each run. Up to 40 summaries per executable are stored locally with notes and time-ordered frame-time peaks. Use three runs per side with matching scenes and conditions. The comparison uses medians and flags overlapping ranges. The 0.1% low needs 1,000 intervals and uses the mean duration of the slowest 0.1%. This is a comparison aid and cannot establish input latency or causality.

Atrium uses the busiest swap chain by frame count, requires at least 100 positive frame intervals and reports average FPS as 1000 divided by mean frame time in milliseconds. The 1% low uses the mean duration of the slowest 1% of frames, rounded up to a whole frame count. These measure presentation intervals. They do not measure input latency.

## Set up your PC

Open **Personalize** on Home or **Run setup again** in Settings. First-time users start in the wizard. The scan reads CPU, graphics adapters and drivers, RAM, display mode, Windows version, device type and the availability of Windows controls. To protect controllers, accessibility tools or work software, use **Protected features**.

1. The first step asks whether you use an OLED screen, because Windows can't tell, and whether you notice problems such as a USB device that cuts out or crackling audio. Each one you pick adds the setting that can fix it. You can also turn off running-game detection.
2. The second step asks about Xbox, recording or streaming, Microsoft Edge, tips and app suggestions, animations and mouse acceleration. Yes and Not sure leave the related settings alone.
3. The last step shows the proposed changes and explains the choices. Pick **Save for later** to go to Home, or **Save & review** to open the confirmation screen. Neither option applies tweaks. Expand a category in review to see each benefit and trade-off. Only **Apply and verify** begins the write.

**Personalized** is a starting point for Windows. It keeps the active profile’s game rules. The recommendations use a local set of rules, without benchmarking or predicting FPS. Multi-chip X3D processors keep Game Bar, which picks the cores a game runs on. Windows 11 graphics suggestions consider the listed driver and adapter. Seeing a driver cannot prove that a game supports a feature. Services, scheduled tasks, security changes and all Caution entries are excluded. Running setup again preserves older profiles and reuses an identical unedited recommendation.

**Esports** is a separate built-in preset. It ignores the usage answers but honors Protected features. For the full Playbook, use the Playbook page. Selecting a preset never restores earlier values. Use Recovery to reverse prior changes.

- The 112 controls include 110 with Playbook sources. Esports picks the ones with evidence or a clear preference. It leaves out unproven entries, Caution entries, security settings and the 12 guides.
- With OLED selected, Esports adds taskbar auto-hide and a five-minute timeout. Hardware checks, unavailable controls and values that already match reduce the actual change count.
- Esports is always available from the profile selector. Editing it creates a copy. Export saves the resolved settings as a normal profile. Rerun setup on a different PC to tailor recommendations to its hardware.

## Choose what to tune

On Home, select a profile or create a copy. Switching profiles only changes the preview. Choose **PC settings** for Windows or **Game settings** for a single game. Each screen has its own review and confirmation. Atrium rejects mixed apply requests.

PC settings has nine categories. **Add** saves a choice to the active profile. Click **In profile** to leave a setting alone on future applies. Removing a choice leaves the current Windows value in place. Use **Recovery** to undo a previous apply. Search across categories or filter to **Pending changes**, **In profile**, **Available**, **Guides only** or **Unavailable**. The original three options keep their earlier profile behavior. In the original Competitive profile, later Windows options start excluded.

**Source & details** shows exactly which values a choice touches. Review explains what you gain, what might stop working, the scope and when a change takes effect. Entries marked **Caution** require extra confirmation. See [the offline Windows guide](WINDOWS.md) for the full list.

**Changed back** appears on Home when a Windows or game update, another app or an in-game menu reverses a setting Atrium applied. Each scan compares the values Atrium last wrote with the current ones. Re-apply reviews only those settings, separately for Windows and each game. Settings you've removed from the active profile, undone sessions and running games are left out. Game detection starts with sessions applied in this version and covers the ten sessions Recovery keeps.

Game settings retains **Keep current** and **Show pending only**. Expand **Recent changes** on Home or open **Recovery** to see change reports. Undo applies to the last session, which can include both scopes in older versions.

Start Atrium normally, not as administrator. Scanning is read-only. Machine-wide changes request administrator access at apply or restore time.

## What this build covers

- Setup and a local dashboard for the CPU, graphics adapters, memory, active display mode, board and OS.
- 112 Windows controls from the two source projects, including all ten GameOptimizer definitions. Recording is split into per-account and machine policy choices. All 20 Playbook service changes and nine scheduled tasks are individually selectable if readable. Service changes affect startup type. They leave running services alone.
- 12 guide-only entries explain the remaining setup actions, including disabling security protections, boot changes and replacing power plans. Atrium never runs the Playbook scripts. It tunes individual values on the active power plan, mostly on AC power. The OLED screen timeout covers AC and battery. Switch back to the same plan for recovery. The processor option skips X3D CPUs with more than eight cores. The paging choice requires at least 8 GB of installed RAM.
- New values are verified by reading them back. Windows policy, OS build, drivers and hardware can affect whether a setting actually takes effect. PC tweaks are optional and may reduce performance. Leave services, accessibility settings, power and security options alone unless the trade-off suits your system.
- Four editable game profiles plus a Valorant checklist. Close a game before editing. Unknown or missing keys, multiple file copies and read-only files can block automatic changes. Changing settings can alter visuals and gameplay. No FPS gain is guaranteed.
- The editor saves profiles locally. Export and import profile JSON through Profiles. Automatic values are recalculated on the destination. Only values defined by the shipped rules or signed game catalog are supported.
- Game settings update from GitHub, or from a catalog JSON and its RSA signature that you import together. The app contains the public key only.
- Recovery saves original values and ten recent sessions. It checks for newer edits. Each game file is one recovery unit. Related Windows values are changed together. On a failed write, Atrium tries to roll back that group and keeps verified changes from other groups. Review any warnings before retrying. Undo restores values, including deleting previously absent values. Empty registry keys can remain. Backups cannot restore lost work or undo side effects such as lost cloud synchronization.

## Scope and limits

The source catalog has not been validated against live installations of all games. Detection may miss nonstandard library paths. Atrium does not replace drivers, close background programs or alter BIOS settings.

## Source map

- [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) local snapshot from D:/GameOptimizer. Windows definitions match the pinned tweaks.json. The elevation helper is adapted from its Windows implementation. Copied catalog.json and its signature, games, tweaks.json, Inter and its license. Adapted Rust catalog, detection, specs, file-format code and editor functions. Drafts are test inputs only. Atrium has its own UI, local recovery journal and command handlers.
- [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) task snapshots and supporting text live in source/playbook. Windows choices and explanations are adapted from this revision. See the included Playbook license and upstream licensing terms before redistribution.
- Only these two projects supply tuning definitions. Run `node tools/windows.mjs` to regenerate src/windows.json and WINDOWS.md. The Rust engine compiles the catalog into the executable. Game catalog updates do not replace Windows targets. See src-tauri/src/system.rs and src-tauri/src/system/native.rs. The architectural banner is generated artwork. The icon is a placeholder.

## Build and test

[RELEASING.md](RELEASING.md) explains how to build the installer and publish an update.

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

The in-app privacy policy is available before setup and in Settings. Profiles, display preference and running-game detection use the app's local WebView storage. Saved benchmarks, protection preferences and trusted snapshots use local WebView storage and can include hardware information and notes. Custom libraries are stored locally. Exported profiles contain rule choices and can reflect your usage preferences. Recovery files and imported catalog data live under %LOCALAPPDATA%/app.atrium.desktop. Backups can contain complete configuration files and Windows settings. Machine-wide changes also keep previous values under HKLM\\SOFTWARE\\Atrium\\Recovery for verification by the administrator helper. These local snapshots persist after undo and removal of the app. Ticking **Delete the application data** in the uninstaller deletes everything except the HKLM values, and undo stops working. Removing backups can prevent recovery. No accounts, cloud upload or telemetry are built into Atrium.
