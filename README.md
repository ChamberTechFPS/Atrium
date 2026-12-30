<p align="center">
  <img src="docs/media/atrium-portal.gif" alt="Atrium opening animation" width="720">
</p>

<h1 align="center">Atrium</h1>

<p align="center">
  A Windows game and PC tuning app that shows you every change before it happens, measures the result, and can put it all back.
</p>

<p align="center">
  <a href="https://github.com/ChamberTechFPS/Atrium/releases">Download</a> ·
  <a href="GUIDE.md">User guide</a> ·
  <a href="WINDOWS.md">Every Windows setting</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

---

Most people think PC optimization isn't worth the trouble. Half the guides out there tell you to paste a registry script and hope. The other half tell you not to bother. I built Atrium so you don't have to pick either one.

Atrium reads your hardware, suggests the Windows and in-game settings that fit it, explains the trade-off for each one, and only writes what you approve. Every write is read back to confirm it worked, and every original value is saved so you can undo it. Then you can benchmark the same scene before and after, so you get a number instead of a feeling.

> [!NOTE]
> Atrium 0.1.0 is the first release. It's unsigned, Windows x64 only, and I haven't tested it against every game install out there. Read the [limits](#limits) before you apply anything.

## Download

1. Get `Atrium_<version>_x64-setup.exe` from the [Releases page](https://github.com/ChamberTechFPS/Atrium/releases/latest).
2. Close any older copy of Atrium and run it. It installs for your account and doesn't need administrator access.

The installer is unsigned, so Windows SmartScreen may warn you the first time. Choose **More info → Run anyway** if you trust the download. Scanning is read-only. Atrium only asks for administrator access when you apply or restore a machine-wide setting.

After that, Atrium updates itself. It tells you when there's a new version, and **Settings → Updates** installs it. If you used a preview zip, delete its folder. Your profiles and backups carry over.

## What it does

<p align="center">
  <img src="docs/media/home.png" alt="Atrium Home screen" width="820">
  <br><sub>Home screen from an earlier preview.</sub>
</p>

**Set up for your PC.** A three-step wizard scans your CPU, GPU and driver, RAM, display mode and Windows version, then asks what it can't see: an OLED screen, crackling audio, whether you use Xbox, recording or Edge. You get a **Personalized** profile with only what your answers call for, or the **Esports** preset, a fixed list without the unproven and risky changes.

**The Playbook, as questions.** What do you use, do you want Game Bar, which preinstalled apps can go, which browser do you want? Your answers become a list of changes. Pick **Complete** for everything your answers allow, or **Evidence only** to skip the parts nobody has measured a gain for. You review the list before anything happens. The parts that only suit a fresh Windows, such as boot options, my power plan and OneDrive removal, are left out and listed on the last step. Creating a Windows ISO with your answers baked in is coming soon.

**112 Windows controls.** Power, scheduling, input, display, services, scheduled tasks and more, each with what you gain, what might break, and when it takes effect. Risky entries are marked **Caution** and need an extra confirmation. The full list is in [WINDOWS.md](WINDOWS.md).

**Per-game settings.** Editable profiles for Call of Duty, Counter-Strike 2, Fortnite and Rocket League, plus a Valorant checklist. 14 more games are listed as coming soon. Add your own library folders if your games live somewhere unusual.

**Protected features.** Tell Atrium you use Xbox, recording, voice chat, controllers, accessibility tools or work software, and it keeps every profile away from the settings that would break them.

**Benchmark.** Record before and after captures with the bundled Intel PresentMon, or import a PresentMon CSV. Recording starts five seconds after the game is in front and takes 30 seconds. You get average FPS and the 1% low from three runs per side, and Atrium can record all three in one go. Atrium only calls a change real when its whole likely range is at least 1% away from zero, so you don't read noise as a gain. **Replay** keeps every test and the runs behind it.

**PC check-up.** Home looks for mistakes that cost more than any tweak wins back, like a 240 Hz monitor running at 60 Hz or memory below its rated speed. It checks all your monitors, and the graphics card your games really use on a laptop with two. Read-only.

**Match Ready.** A pre-match check for your display mode, selected game, pending Windows restarts and companion apps. It can keep the PC awake while the game runs and time the link to your router.

**Monitor.** Live CPU, memory and GPU usage, plus read-only lists of installed applications and drivers.

**Recovery.** The last ten sessions are kept with the values from before. Undo the latest session or any single setting in it, restore one setting or game from an older session, or go back to all your originals. If a change needs a restart, a reminder stays at the top until you've done it. **Changed back** tells you when a Windows update, another app or a game menu reverses something Atrium applied, and offers to re-apply just those settings.

**Trusted sessions.** Save a scan of the PC as a snapshot, then compare against it later to see what drifted.

## How it stays safe

- **Nothing is written until you confirm it.** Switching profiles only changes the preview. Only **Apply and verify** writes anything.
- **Every write is verified.** New values are read back. If a group fails, Atrium rolls that group back and tells you.
- **Originals are kept.** Recovery restores previous values, including removing values that didn't exist before.
- **No scripts are run.** Atrium never runs the Playbook scripts. Each setting is an individual value you can inspect under **Source & details**.
- **Security stays yours.** Atrium never switches off Memory Integrity, Smart App Control, Defender or drive encryption. If you ask for it, you get the steps and make the change yourself.
- **Updates are signed.** The installer and the game settings come from GitHub, and Atrium only uses them if they carry my signature. That key is kept offline, so a hijacked GitHub account can't push you an update.
- **No account, no telemetry.** Atrium goes online for updates only. It asks GitHub once at startup, and you can switch that off. If you pick a browser, Windows downloads it.

## Limits

I'd rather you hear these from me than find out the hard way.

- **No FPS gain is guaranteed.** Some tweaks can lower performance on some systems. That's why the benchmark exists: measure your own machine.
- Benchmarks measure frame presentation intervals. They don't measure input latency, and they can't prove what caused a difference.
- The game catalog hasn't been validated against live installs of every game. Detection can miss non-standard library paths.
- The **Complete** Playbook includes risky and unproven changes. It can turn off Windows Search and the accessibility shortcuts, and **Remove Xbox → Everything** breaks Game Pass. Protect what you use first and read the cautions.
- Changing a Playbook answer to No doesn't put the old value back by itself. The review offers to restore it.
- Undo covers settings, not apps. A preinstalled app you remove has to come back from the Microsoft Store.
- Atrium doesn't replace drivers, close background programs or touch BIOS settings.
- Backups can't recover lost work or undo side effects like lost cloud sync.

## Where the settings come from

All tuning definitions come from two of my other projects, pinned to specific revisions:

- [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer) supplies the signed game catalog, game profiles and its Windows definitions.
- [Playbook](https://github.com/ChamberTechFPS/Playbook) supplies the Windows choices and explanations. Atrium adapts them into individual, reversible settings.

## Build from source

You'll need Node 22.12+ or 24, pnpm, a current Rust toolchain, WebView2 and the MSVC or GNU Windows linker.

```powershell
pnpm install --frozen-lockfile
node tools/windows.mjs --check
pnpm build
pnpm test
cargo test --offline --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml --features custom-protocol
```

`node tools/fetch-presentmon.mjs` followed by `pnpm installer` makes the installer. [RELEASING.md](RELEASING.md) covers publishing one.

For development, run `pnpm dev` and `cargo run --manifest-path src-tauri/Cargo.toml` in two terminals. The UI on its own has no hardware bridge. More detail is in the [user guide](GUIDE.md#build-and-test).

**Stack:** Tauri 2, Rust, React 19, TypeScript, Vite.

## Your data

Profiles, setup answers, benchmarks and trusted sessions live in the app's local storage. Recovery files live under `%LOCALAPPDATA%\app.atrium.desktop`, and machine-wide originals under `HKLM\SOFTWARE\Atrium\Recovery`. These stay after you remove the app, so you can still recover. Ticking **Delete the application data** in the uninstaller deletes the local storage and the recovery files, and undo stops working. The values under `HKLM` stay either way. Nothing leaves your PC unless you export it.

## License

Atrium bundles third-party components under their own licenses: Inter (SIL Open Font License), Intel PresentMon (MIT) and Playbook content (CC BY-NC-SA 4.0). Their license files ship in every release.
