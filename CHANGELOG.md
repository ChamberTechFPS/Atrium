# Changelog

## 0.1.0 · First release

The Playbook and GameOptimizer in one app. The version starts again at 0.1.0 because this is the first real release. Everything before it was a preview, listed at the end.

- **Playbook page.** Answer a few questions and get the ChamberTech Playbook as a list of changes. Parts that only suit a fresh Windows are left out and listed. You review every change first, and Atrium can undo the Windows settings afterwards.
- **Remove preinstalled apps and install a browser** from the same page. It only lists apps that are on your PC, and nothing is ticked for you.
- **Updates from inside the app.** Atrium tells you when there's a new version, then downloads, checks and installs it. New game settings arrive the same way.
- **A check-up on Home** finds mistakes that cost you FPS, like a 240 Hz monitor running at 60 Hz or memory below its rated speed. It covers all your monitors.
- **Finer undo.** Put back one setting or one game from any saved session. A change that can't be undone no longer blocks the ones before it.
- **Every setting says how much is known about it**, from proven to unproven. Presets leave the unproven and risky ones out.
- **Record a whole test in one go.** Benchmark records all three runs with time to reset the scene, and every page shows how it's going. **Replay** shows the runs side by side and says whether the difference is real.
- **Restart to finish** stays at the top while something you applied still needs a restart, and lists what is waiting. Atrium never restarts your PC.
- **Stop automatic Windows updates** is now a setting you can apply and undo. That makes 112 Windows settings.
- **Coming soon.** Creating a Windows ISO and 14 more games show up greyed out until they're ready.
- Setup remembers your answers, keeps the Esports choice when you go back, and no longer greets you again after you've used the Playbook or applied something.
- The Playbook page returns to the question you left. Its Memory Integrity step ticks itself once Windows reports it off.
- Home tells a first visitor where to start. Search knows words like refresh rate, XMP, FPS and undo.
- Setup and the top bar fit when you zoom in.
- Keep a change and test another: your after runs become the before runs of the next comparison. Benchmark also tells you when your driver, Windows version or refresh rate changed since your before runs.
- If Windows doesn't let your account record, Benchmark shows the fix before your first recording. Two low tones tell you in the game that a recording didn't work.
- When you come back from Windows Settings, every page shows the new refresh rate, driver and restart state without a rescan.
- Match Ready opens the Windows page that fixes a low refresh rate or a waiting restart.
- Undo works value by value for settings that hold several. A value you changed since is kept and named, and the rest goes back.
- A game whose settings file moved, for example when OneDrive starts to back up Documents, can still be tuned and undone.
- Backups of machine-wide settings are on disk before the setting changes, so a power cut can't separate them.
- Scans and startup are faster, and Atrium gives memory back while it's minimized.
- Fixed: opening setup, switching games or importing files during a recording or import could lose saved runs. A run that doesn't fit in storage is now kept until you make room.
- Fixed: benchmark runs keep the driver, refresh rate and Windows version from the recording, not from the last scan.
- Fixed: on laptops with two graphics chips, the check-up judged the wrong one.
- Fixed: games were offered the refresh rate of a Parsec, Remote Desktop or USB screen as your monitor's.
- Fixed: a first scan that failed after you left setup showed "Reading your PC…" forever, without a way to try again.
- Fixed: a profile file Atrium can't read was explained behind the Profiles dialog, and importing during a scan did nothing.
- Fixed: changes that weren't verified looked like any other on Home.
- Fixed: Atrium called scheduled tasks unavailable when they were switched on.

## Previews

The builds below came before 0.1.0. They were unsigned zips, and they don't update themselves.

### Preview 0.7.0 · Explore, protect and prepare

- **Explore dashboard** lets you scan without saving a setup profile. **Ctrl+K** searches tools, games and settings. The sidebar scrolls, its groups collapse, and Recovery and Settings are pinned at its foot.
- **Protected features** keeps Xbox, capture and voice chat, controllers, accessibility and work dependencies safe across every profile, including Esports and imported profiles. It can't restore features that were already disabled.
- Dedicated Windows pages group related PC settings. Review still covers every pending Windows choice.
- **Games → Library folders** accepts up to eight custom folders. If several accounts are found, you pick the right settings file.
- **Match Ready** checks display mode, the selected game, pending Windows restarts and companion tools. An optional awake session keeps the PC and display on while the game runs, without switching power plans. The gateway test sends ten pings to your first hop only.
- **Monitoring** shows live CPU, memory and GPU usage. **Applications** and **Drivers** list what's installed, read-only.
- **Trusted sessions** saves a scan for later comparison. Single items from the latest Windows-only session can now be undone individually.
- **ChamberTech** page reads the deployment receipt and latest Verify report, previews the support JSON before saving, and imports signed recommendations without applying them.
- Benchmark now stores up to 40 runs per game with notes, recommends three runs per side, compares medians, flags overlapping ranges and adds a 0.1% low (needs 1,000 frames).

### Preview 0.6.0 · Benchmark and Changed back

- New **Benchmark** page. Record Before and After with the bundled Intel PresentMon 2.6.1, or import a PresentMon CSV. Reports average FPS and 1% lows from frame presentation intervals.
- **Changed back** on Home spots settings that a Windows update, another app or a game menu reversed, and offers to re-apply only those.
- Home now shows how many selected Windows settings match, how many were verified by Atrium, and how many need review.
- **Pin to Home** for any supported game.
- New opening animation. Click or press a key to skip it. Windows reduced motion skips it automatically.
- The Hardware step's default is now called **Responsive**.
- Much smaller executable: about 8 MB, down from about 35 MB.

### Preview 0.5.0 · Home redesign

Not released as a download. Its changes shipped in 0.6.0.

- Home brings the selected profile, pending Windows choices, display mode, detected games and recent changes together, based on the research in [DESIGN.md](DESIGN.md).
- First version tracked in this repository.

### Preview 0.4.0 · Setup wizard and presets

- Three-step setup: **Hardware**, **Usage** and **Profile**. The scan reads CPU, GPU and driver, RAM, display mode, Windows version and device type. You can correct the device type and say whether you use an OLED display.
- **Personalized** profile built from local rules for your hardware and answers. Services, scheduled tasks, security changes and Caution entries are left out.
- **Esports** preset with every applicable Playbook control. Editing it creates a copy.
- Neither option applies anything until **Apply and verify**.

### Preview 0.3.0 · Full Windows catalog

- Grew from a small subset to **111 Windows controls** across nine categories, including all ten GameOptimizer definitions, 20 Playbook service changes and nine scheduled tasks.
- 13 guide-only entries explain setup actions Atrium won't do for you.
- Search and filters for Pending, In profile, Available, Guides only and Unavailable.
- **Source & details** shows exactly which values each choice touches. **Caution** entries need extra confirmation.
- Machine-wide changes ask for administrator access only at apply or restore time.
- Recovery keeps ten sessions, rolls back a failed group, and refuses to overwrite newer edits.
- Offline Windows guide (`WINDOWS.md`) and the Playbook license now ship in the zip.

### Preview 0.2.0 · PC and game scopes

- Home splits tuning into **PC settings** and **Game settings**, each with its own review and confirmation.
- **Keep current** protects a setting. **Show pending only** hides unchanged ones.
- **Recent changes** on Home and Recovery show previous and new values with verification results.

### Preview 0.1.0 · First preview

- Setup and a local dashboard for CPU, graphics, memory, display mode, motherboard and Windows version.
- A small current-user Windows set: Game Mode, menu delay and minimize animations. No administrator access needed.
- Editable profiles for four games plus a Valorant checklist, with import and export.
- Signed GameOptimizer catalog import.
- Recovery for the most recent batch, refusing to overwrite newer edits.
