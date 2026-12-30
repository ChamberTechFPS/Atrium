# Atrium user guide

Atrium 0.1.0 for Windows x64 · Tauri 2, Rust, React, TypeScript

Close older copies, run the installer and open Atrium from the Start menu. Click or press a key to skip the opening animation. Windows reduced motion skips it automatically.

The first launch opens setup, which builds a profile for your PC. Choose **Explore dashboard** to scan without saving one. Setup stops greeting you once you finish it, review the Playbook or apply something. You can always open it again with **Personalize** on Home.

Start Atrium normally, not as administrator. Scanning is read-only. Changes that affect every account ask for administrator access when you apply or restore them.

## Find your way

The sidebar holds every page. The button next to the logo collapses it to icons.

- **Home** shows a game with its last test, your active profile, the check-up, your games and recent changes. The first visit has one line about where to start.
- **Playbook** asks a few questions and turns your answers into a list of changes.
- **Games** holds the settings of each supported game and the library folders.
- **Windows** holds every Windows setting, sorted by topic, and your protected features.
- **Replay** lists your finished and open tests with the runs behind each result.
- **Benchmark** records and compares runs.
- **Match Ready** checks this PC before you play.
- **Monitor** shows live readings, installed applications and drivers.
- **History** holds **Recovery** and **Trusted sessions**.
- **Support** makes a report for your technician and imports their recommendations.
- **Settings** covers updates, appearance, profiles and game detection.

Ctrl+K searches pages, games and Windows settings. It also knows everyday words such as refresh rate, XMP, undo or FPS.

## Read Home

The profile strip counts the Windows settings of your active profile: how many are already set, how many were applied by Atrium and still hold, and how many are left to review. Settings that were changed back or are unavailable on this PC appear when there are any. The counts are not a performance score.

**PC check-up** looks for mistakes that cost more than any setting can win back, such as a 240 Hz monitor running at 60 Hz or memory below its rated speed. It covers every connected monitor, except virtual and duplicated ones. It only reads, and it checks again when you come back from Windows Settings, so a new refresh rate or driver shows up without a rescan.

**Changed back** appears when a Windows or game update, another app or an in-game menu reverses a setting Atrium applied. Each scan compares the values Atrium last wrote with the current ones. **Re-apply** reviews only those settings, separately for Windows and each game. Settings you've taken out of the active profile, undone sessions and running games are left out.

**Restart to finish** appears at the top while something Atrium applied still needs a restart. Click it to see what is waiting. Atrium never restarts your PC. Use Restart in the Start menu, because Shut down isn't enough while Fast Startup is on.

To keep a game on Home, open it from Games and choose **Pin to Home**. Pinning changes nothing in the game.

## Set up your PC

Open **Personalize** on Home or **Run setup again** in Settings. The scan reads your CPU, graphics cards and drivers, memory, display mode, Windows version, device type and which Windows settings exist here.

1. **Hardware** asks whether you use an OLED screen, because Windows can't tell, and whether you notice problems: a USB device that cuts out, crackling audio, pauses while a hard drive wakes up, or trouble that only a restart fixes. Each one you pick adds the setting that can fix it. You can also turn off game detection here.
2. **Usage** asks about Xbox, recording or streaming, Microsoft Edge, tips and app suggestions, animations and mouse acceleration. Yes and Not sure leave the related settings alone.
3. **Profile** shows the proposed changes. **Save for later** goes to Home. **Save & review** opens the list of changes. Neither applies anything. Only **Apply and verify** writes.

Setup remembers your answers for next time. Running it again keeps older profiles, and reuses the last one when nothing in it changed.

**Personalized** contains only what your hardware and answers call for, and keeps the game choices of the active profile. It follows local rules. It doesn't benchmark or predict FPS. Services, scheduled tasks, security changes and every Caution entry stay out. X3D processors with more than eight cores keep Game Bar, which picks the cores a game runs on.

**Esports** is a built-in preset that ignores your usage answers but respects protected features. It picks the settings with evidence or a clear preference and leaves out unproven, Caution and security entries. If you said you use an OLED screen, it also hides the taskbar and turns the screen off after five minutes. Editing it creates a copy, so the preset stays as shipped.

Choosing a profile never puts earlier values back. Use **History** for that.

## Apply the Playbook

Open **Playbook** in the sidebar. The questions follow the ones in the ChamberTech Playbook. While Atrium is open, the page returns to the question you left.

1. **This PC** asks what you use. Everything you switch on becomes a protected feature, which keeps related settings alone in every profile.
2. **Gaming** and **Display & input** cover Xbox, Game Bar, mouse acceleration, the accessibility shortcuts and OLED protection. A question is closed when a protected feature needs everything it would change.
3. **Apps** installs Chrome or Brave through Windows' own package manager and lists the preinstalled apps from the Playbook's list that are on this PC. Nothing is ticked at the start. Removing an app covers your account only, and undo doesn't bring it back.
4. **Security** can stop automatic Windows updates. Memory Integrity, Smart App Control and drive encryption are yours to change: Atrium adds the steps to your list and opens the right page. The Memory Integrity step ticks itself once Windows reports it off, which takes a restart. Windows gives no reading Atrium could use for the other two.
5. **Review** shows what is left to do. **Complete** includes everything your answers allow. **Evidence only** leaves out unproven and Caution entries that you didn't ask for. Each part has its own button, and the Windows changes open in the same review as every other profile.

Your answers are saved as you go. The profile is called Playbook and is updated when you review again. Anything you took out of it on the Windows page stays out until you add it there again.

Changing an answer to No leaves the current Windows value alone. If Atrium changed it earlier, Review lists it under **Restore earlier changes**. The two screen timeouts exclude each other, so restore the old one before you apply the other.

**What Atrium leaves out** lists the parts of the Playbook that only suit a fresh Windows, such as boot options and the power plan. **Create ISO** is coming soon.

## Choose what to tune

Pick a profile on Home, or make a copy under **Manage profiles**. Switching profiles only changes the preview. Windows and each game have their own review and confirmation, and Atrium never mixes them.

On the **Windows** page, select a setting to see what it does, when it helps, what it can cost and how much is known about it. **Add to profile** includes it the next time you apply. **Remove from profile** leaves it alone from then on, but doesn't change the current Windows value. Search, filter by evidence, or use the filter list for **Pending changes**, **In profile**, **Changed back**, **Caution**, **Guides only** and more. The topics at the top are shortcuts into the same list, so a setting can appear under several. A review always covers all pending Windows changes, not only the topic you're looking at.

**Source & details** shows exactly which values a setting touches. Entries marked **Caution** need an extra confirmation. The full list is in [WINDOWS.md](WINDOWS.md).

**Protected features**, also on the Windows page, keeps every profile away from settings that would break something you use: Xbox and Game Pass, recording and voice chat, accessibility and touch, controllers, or work and school. Choose them before you review Esports or an imported profile. **Save filtered copy** makes a profile that keeps those exclusions even after you switch the protection off. Protection can't restore a feature that is already disabled.

In **Games**, choose **Automatic** to follow the profile, **Keep current** to leave a setting alone, or a value of your own. **Show pending only** hides the rest. Close a game before you edit its settings.

Frame limits, refresh rates and resolutions that follow your monitor need that monitor to be the main screen. Over Parsec, Remote Desktop or a USB display they show as unavailable. Switch to your own monitor and rescan.

**Games → Library folders** accepts up to eight local folders for games a scan misses. Atrium looks up to four levels deep and only reads them. If a game has several settings files, for example one per account, choose yours there. Backups follow a file that moved with its folder, but never switch to another account's file.

## Undo changes

After an apply, Atrium reads every value back and shows the result. If a write fails, it puts that group back where it can, keeps the verified changes and tells you about both.

**History → Recovery** lists the last ten sessions with the old and new values. **Undo last session** takes back the newest one. In the newest session, every Windows or game setting also has its own **Undo this change**. In older sessions, **Restore original** puts one Windows setting or one game back to the value from before Atrium's first change. **Restore originals** does that for everything.

Undo keeps any value that something else has changed since, and tells you which. When a setting holds several values, the others still go back, except where they only make sense together, such as mouse acceleration. For a game, it only puts back the values Atrium wrote and leaves the rest of the file alone. Values that didn't exist before are removed again, although empty registry keys can remain. Backups can't recover lost work or undo side effects such as lost cloud sync.

**Can't be undone right now** appears when a change is stuck, for example because it belongs to another power plan, and gives the reason. **Forget this change** takes it out so you can undo the older ones. It shows the saved values first, because Atrium deletes them. Nothing on the PC changes.

**Trusted sessions** is something else: it saves a scan after a match that felt right, so you can compare later. Rescan before you save one. It records values and can't restore them.

## Compare performance

You need three runs before a change and three after it, in the same scene.

1. Start the game, open **Benchmark** and choose the game, or its .exe under **Another game…**. Only the file name is used.
2. Name the scene. Atrium only compares runs of the same scene. Pick one you can repeat exactly, such as a demo.
3. Choose **Record before** and switch to the game. You have a minute. Recording starts five seconds after the game is in front. One tone marks the start and another the end, 30 seconds later. If you leave the game in between, the recording stops and nothing is saved. Two low tones mean it didn't work.
4. Record two more runs, change one thing, then record three runs as After.

**Record 3 runs** does a whole side in one go, with 20 seconds after each run to reset the scene. Every run is saved as it finishes, so you can cancel and keep the ones you have. A button at the top shows the recording and its result on every page.

Atrium shows average FPS and the 1% low, the average speed of the slowest 1% of frames. It calls a change real only when the whole likely range (Welch's 95% interval) is at least 1% away from zero. Otherwise the result is unclear, and that is an honest answer. Runs with different scenes, lengths, resolutions, drivers or game versions aren't compared, and Atrium says why. **How this is judged** on the page has the details.

To test several changes in a row, choose **Keep this change and test another**. Your after runs become the before runs of the next comparison.

**Replay** keeps every test, so you can look up what a change did, compare frame times and see which Windows and game settings differed between the two sides.

Recording uses the bundled Intel PresentMon 2.6.1, which listens to Windows frame events and doesn't touch the game. Atrium checks the file before it runs it. If Windows doesn't let your account record, Benchmark shows the one command that allows it before you start. You can also import PresentMon CSV files. A run needs at least 100 frames. At least the newest 40 runs per game stay on this PC.

These numbers describe how frames were presented. They don't measure input latency, and they can't prove what caused a difference.

## Before you play

**Match Ready** checks your display mode, the selected game, pending Windows restarts, settings that were changed back, protected features and companion apps. Its practice list stays ticked until you choose another game or close Atrium.

**Start awake session** keeps the PC and the screen awake while the chosen game runs. It ends with the game and leaves your power plan alone.

**Find router** reads the Windows routing table and sends nothing. Only the **Test** button that follows sends ten small packets to your router's private address. The result covers that first hop, not a game server.

**Monitor** shows CPU load, memory in use and the busiest GPU engine once a second. **Applications** and **Drivers** list what Windows has registered, read-only. Entries can be inactive or incomplete.

## Work with a technician

**Support** previews a report about this PC before you save it, and you choose what goes in. Atrium sends nothing. The page also reads the records a ChamberTech Playbook installation leaves on a PC.

A signed recommendation consists of a profile and its .sig file. Atrium verifies the signature, shows every choice next to your current value and lets you clear what you don't want. Saving it as a local profile applies nothing. For technicians: the file is JSON with `kind` set to `atrium-recommendation-v1` and `profile` set to a format 1 profile, with a separate 512-byte RSA SHA-256 signature over its exact bytes.

## Keep Atrium up to date

Atrium asks GitHub for a newer version once when it starts and shows a button at the top if there is one. **Settings → Updates** has the switch for that, **Check for updates** and **Install update**. Checking also fetches newer game settings. Atrium downloads the installer, compares it with the signed description, closes, installs and opens again. Profiles, benchmarks and recovery files stay. It won't start an update while it is applying settings, changing apps or recording a benchmark.

For a PC without internet, **Import game settings from a file** in Settings takes catalog.json and its .sig file together.

Updates always install to your account's Atrium folder. A preview zip you still have is left alone, so delete it.

## What this version covers

- The 112 controls include 110 with Playbook sources and all ten GameOptimizer definitions. Game Bar recording is split into your account and a rule for the whole PC. All 20 Playbook service changes and nine scheduled tasks are separate settings.
- 12 guide-only entries explain the rest of the Playbook, including disabling security protections, boot changes and replacing power plans. Atrium never runs the Playbook scripts.
- Service changes affect how a service starts. They leave running services alone.
- Power settings change the plan you use now, mostly on AC power. The OLED screen timeout covers AC and battery. Switch back to the same plan before you undo them, or have **History** forget the change if that plan is gone.
- The processor power setting skips X3D CPUs with more than eight cores. The paging setting needs at least 8 GB of memory.
- Four games with editable settings: Call of Duty, Counter-Strike 2, Fortnite and Rocket League. Valorant gets a checklist that you set in the game.
- Unknown or missing settings, several copies of a file and read-only files can block changes to a game.
- Profiles export and import as JSON. Automatic values are worked out again on the other PC. Only values from the shipped rules or the signed game catalog are accepted.

Windows policy, your Windows version, drivers and hardware can decide whether a setting really takes effect. Changes can lower performance or alter how a game looks. No FPS gain is guaranteed. The game catalog hasn't been validated against live installs of every game, and detection can miss unusual library paths. Atrium doesn't replace drivers, close background programs or change BIOS settings.

## Source map

- [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) supplies catalog.json and its signature, the games, tweaks.json, and Inter with its license. The catalog, detection, hardware, file format and editor code in Rust, and the administrator helper, are adapted from it. Draft games are test inputs only. Atrium has its own interface, recovery journal and command handlers.
- [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) supplies the Windows choices and explanations. Snapshots of its files live in source/playbook. See the included Playbook license and its terms before you redistribute them.
- Only these two projects supply tuning definitions. `node tools/windows.mjs` regenerates src/windows.json and WINDOWS.md. A game catalog update doesn't change any Windows setting. The Windows engine is in src-tauri/src/system.rs and src-tauri/src/system/native.rs.

## Build and test

[RELEASING.md](RELEASING.md) explains how to build the installer and publish an update.

Use Node 22.12+ or 24, pnpm, a current Rust toolchain, WebView2 and the matching Windows linker.

```powershell
pnpm install --frozen-lockfile
node tools/windows.mjs --check
pnpm build
pnpm test
cargo test --offline --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml --features custom-protocol
```

On a new machine, run `cargo fetch` in src-tauri first. The optional read-only Windows probe is `cargo test --offline --manifest-path src-tauri/Cargo.toml system::tests::probe -- --ignored --nocapture`.

For development, run `pnpm dev` and `cargo run --manifest-path src-tauri/Cargo.toml` in separate terminals. The browser alone has no hardware bridge.

`pnpm test:ui` runs the built interface in Edge against a simulated PC. It needs a fresh `pnpm build` and Playwright where Node can find it.

## Local data

Atrium has no accounts, cloud upload or telemetry. The privacy policy is available before setup and in Settings.

- **In the app's local storage:** profiles, setup and Playbook answers, protected features, appearance, game detection, benchmark runs and trusted sessions. Runs and trusted sessions can include hardware details and your notes.
- **In `%LOCALAPPDATA%\app.atrium.desktop`:** recovery files, your library folders and downloaded game settings. Backups can contain complete game settings files.
- **In `HKLM\SOFTWARE\Atrium\Recovery`:** the earlier values of changes that affect every account, so the administrator helper can verify them.

All of this stays after an undo and after you remove Atrium. Ticking **Delete the application data** in the uninstaller deletes everything except the `HKLM` values, and undo stops working. Exported profiles contain your choices, so look at a file before you share it.
