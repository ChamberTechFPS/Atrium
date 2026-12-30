# Evidence library

This is the list behind Atrium’s Evidence library and the sources shown next to a setting. The app reads it from `src/sources.json`. It lists 35 pages, checked on 23 December 2026, and Microsoft’s page about processor power on 30 December 2026. TechPowerUp’s memory test refuses automated visitors, so it was only checked through search excerpts; open it once yourself.

A source never proves a gain on someone else’s PC. The most a page can do is give a reason to try a setting. Only a before and after test in Atrium shows what it did.

- **From the maker**: the company that sells or built the feature says so.
- **Independent**: someone else measured or explained it.
- **How to measure**: about testing itself.

## Input delay

### [Counter-Strike 2 with NVIDIA Reflex and GeForce RTX 40 Series GPUs](https://www.nvidia.com/en-us/geforce/news/counter-strike-2-released-featuring-nvidia-reflex/)

NVIDIA · From the maker

- **Supports:** NVIDIA measured up to 35% less system latency in Counter-Strike 2 with Reflex on.
- **Limits:** The maker’s best case; it helps most when the graphics card is the limit, and Boost can cost a little frame rate.
- **Shown with:** Counter-Strike 2: NVIDIA Reflex

### [NVIDIA Reflex: Reducing PC Latency in Apex Legends: From The Rift, VALORANT Episode 9 Act III, Fortnite Ch. 2 Remix & More](https://www.nvidia.com/en-us/geforce/news/reflex-low-latency-apex-legends-valorant-fortnite-cs2/)

NVIDIA · From the maker

- **Supports:** NVIDIA reports up to 46% less PC latency in Fortnite with Reflex on an RTX 40 graphics card.
- **Limits:** The maker’s own best case, not what every PC will see.
- **Shown with:** Fortnite: NVIDIA Reflex

### [Hands on with Nvidia’s latency-slashing Reflex technology](https://www.pcgamer.com/nvidia-reflex-latency-analyzer-tested-benchmarks/)

PC Gamer · Independent

- **Supports:** Fortnite and VALORANT consistently responded faster with Reflex on.
- **Limits:** Adding Boost made a negligible difference on the test PC, and Apex Legends gave mixed results.
- **Shown with:** Fortnite: NVIDIA Reflex; Valorant: NVIDIA Reflex Low Latency

### [AMD Software: Adrenalin Edition 24.5.1 for Anti-Lag 2 Technical Preview Release Notes](https://www.amd.com/en/resources/support-articles/release-notes/RN-RAD-WIN-24-5-1-AL2-TECH-PREVIEW.html)

AMD · From the maker

- **Supports:** AMD measured up to an average of 37% less latency in Counter-Strike 2 with Anti-Lag 2.
- **Limits:** AMD’s own test of a 2024 preview driver on five Radeon graphics chips.
- **Shown with:** the library only

### [How To Reduce Lag - A Guide To Better System Latency](https://www.nvidia.com/en-us/geforce/guides/system-latency-optimization-guide/)

NVIDIA · From the maker

- **Supports:** NVIDIA advises exclusive fullscreen, V-Sync off and a high mouse polling rate for the least delay.
- **Limits:** With G-SYNC it suggests V-Sync plus Reflex if you don’t want tearing, for slightly more delay.
- **Shown with:** Fortnite: V-Sync; Call of Duty: V-Sync (gameplay); Valorant: V-Sync; Call of Duty: Display mode; Call of Duty: Preferred display mode; Valorant: Display mode

## Display and V-Sync

### [CS2 - Video Settings Recommendations](https://help.steampowered.com/en/faqs/view/418E-7A04-B0DA-9032)

Valve · From the maker

- **Supports:** Valve explains that V-Sync adds input delay, because the game sleeps before it reads your mouse.
- **Limits:** If you have G-SYNC and Reflex, Valve recommends turning V-Sync on together with both.
- **Shown with:** Counter-Strike 2: NVIDIA Reflex; Counter-Strike 2: V-Sync

### [PC graphics options explained](https://www.pcgamer.com/pc-graphics-options-explained/)

PC Gamer · Independent

- **Supports:** V-Sync stops tearing, but adds input delay and can stutter when the frame rate drops below the refresh rate.
- **Limits:** An explanation, not a measurement.
- **Shown with:** Counter-Strike 2: V-Sync; Fortnite: V-Sync; Call of Duty: V-Sync (gameplay); Valorant: V-Sync

### [Updates in Graphics and Gaming](https://devblogs.microsoft.com/directx/updates-in-graphics-and-gaming/)

Microsoft · From the maker

- **Supports:** Microsoft says the newer way of showing windowed games generally lowers latency.
- **Limits:** Only for DirectX 10 and 11 games in a window or borderless, and it gives no measurements.
- **Shown with:** Windowed game optimizations

### [Demystifying Fullscreen Optimizations](https://devblogs.microsoft.com/directx/demystifying-full-screen-optimizations/)

Microsoft · From the maker

- **Supports:** Microsoft’s data shows optimized fullscreen performing as well as exclusive fullscreen on average, or better.
- **Limits:** Microsoft judged its own feature, and individual games can differ.
- **Shown with:** Call of Duty: Display mode; Call of Duty: Preferred display mode; Valorant: Display mode

### [Esports Arms Race: Latency and Refresh Rate for Competitive Gaming Tasks](https://research.nvidia.com/publication/2019-09_esports-arms-race-latency-and-refresh-rate-competitive-gaming-tasks)

NVIDIA Research · From the maker

- **Supports:** Players hit moving targets better at 120 Hz than at 60 Hz, and better again at 240 Hz.
- **Limits:** A simple clicking task instead of a real match, by a company that sells graphics cards.
- **Shown with:** Call of Duty: Refresh rate

### [Monitor refresh rate impacts FPS video gamers’ perceptions of display ‘smoothness’ and target acquisition performance](https://research.nvidia.com/publication/2026-06_monitor-refresh-rate-impacts-fps-video-gamers-perceptions-display-smoothness)

University of Limerick and NVIDIA · Independent

- **Supports:** 101 players aimed better above 60 Hz.
- **Limits:** It found no significant difference between 144 and 360 Hz, and NVIDIA took part in the study.
- **Shown with:** Call of Duty: Refresh rate

## Windows

### [Windows 10 Game Mode tested: good for minimum fps, bad for multitasking](https://www.pcgamer.com/windows-10-game-mode-tested-good-for-minimum-fps-bad-for-multitasking/)

PC Gamer · Independent

- **Supports:** With a video playing, Game Mode raised minimum frame rates by 20 to 30% in some games on a budget PC.
- **Limits:** A faster PC barely changed and the video stuttered; this was Windows 10 in 2017.
- **Shown with:** Windows Game Mode

### [AMD Ryzen 9 7950X3D Review](https://www.tomshardware.com/reviews/amd-ryzen-9-7950x3d-cpu-review)

Tom’s Hardware · Independent

- **Supports:** This processor needs Game Mode and Xbox Game Bar to put a game on the cores with the large cache.
- **Limits:** Only matters on Ryzen processors with two core groups, where one has the extra cache.
- **Shown with:** Windows Game Mode; Xbox app cleanup

### [Windows 10 Hardware-Accelerated GPU Scheduling Benchmarks](https://gamersnexus.net/guides/3599-windows-10-hardware-accelerated-gpu-scheduling-benchmarks)

Gamers Nexus · Independent

- **Supports:** GPU scheduling brought no significant gain in frame rate or consistency in any game tested.
- **Limits:** Tested at its launch in 2020, and it says the feature was built for future uses, not to speed up games directly.
- **Shown with:** GPU scheduling

### [Tested: Nvidia GPU Hardware Scheduling with AMD and Intel CPUs](https://www.tomshardware.com/news/gpu-hardware-scheduling-tested)

Tom’s Hardware · Independent

- **Supports:** Across five games, GPU scheduling changed frame rates by less than 1% on average.
- **Limits:** Tested in 2020 with two graphics cards; single results went both ways, up to about 5%.
- **Shown with:** GPU scheduling

### [Tested: Default Windows VBS Setting Slows Games Up to 10%, Even on RTX 4090](https://www.tomshardware.com/news/windows-vbs-harms-performance-rtx-4090)

Tom’s Hardware · Independent

- **Supports:** Turning VBS off raised the average frame rate by up to 5% across 15 games.
- **Limits:** Only 2% at 4K ultra, on one fast PC, and turning it off gives up a Windows security feature.
- **Shown with:** Disable virtualization protections; Enable virtualization-based security; Enable Memory Integrity

### [Enable Memory Integrity (HVCI/VBS)](https://support.riotgames.com/en-us/riot/support-tools/enabling-memory-integrity)

Riot Games · From the maker

- **Supports:** Riot shows how to turn on Memory Integrity when its anti-cheat asks for it.
- **Limits:** It’s about being allowed to play, not about speed.
- **Shown with:** Disable virtualization protections; Enable virtualization-based security; Enable Memory Integrity

### [Tested: Windows 11 Pro’s On-By-Default Encryption Slows SSDs Up to 45%](https://www.tomshardware.com/news/windows-software-bitlocker-slows-performance)

Tom’s Hardware · Independent

- **Supports:** Software encryption slowed some tests of one fast SSD by up to 45%.
- **Limits:** These were storage tests, not frame rates, and other results were much closer.
- **Shown with:** Turn off device encryption

### [Multimedia Class Scheduler Service](https://learn.microsoft.com/en-us/windows/win32/procthread/multimedia-class-scheduler-service)

Microsoft Learn · From the maker

- **Supports:** Microsoft documents that two values in this popular tweak, GPU Priority and SFIO Priority, aren’t used.
- **Limits:** The other values only reach programs that register with this service.
- **Shown with:** Game scheduling priority

### [Vista Multimedia Playback and Network Throughput](https://learn.microsoft.com/en-us/archive/blogs/markrussinovich/vista-multimedia-playback-and-network-throughput)

Microsoft · From the maker

- **Supports:** A Microsoft engineer explains that this network limit slows local file copies, not internet traffic.
- **Limits:** Written for Windows Vista in 2007. The limit it describes, about 15 MB/s, is below many internet connections today.
- **Shown with:** Remove multimedia network throttling

### [USB Selective Suspend](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/usb-selective-suspend)

Microsoft Learn · From the maker

- **Supports:** Microsoft strongly recommends leaving USB selective suspend on.
- **Limits:** It’s about saving power, and doesn’t cover a device that drops out.
- **Shown with:** Keep USB devices awake; Clear the old USB suspend override

### [What is Windows Service Host SuperFetch and how do you fix it?](https://www.pcgamer.com/what-is-windows-service-host-superfetch-and-how-do-you-fix-it/)

PC Gamer · Independent

- **Supports:** SuperFetch, now called SysMain, helps apps load from hard drives and does little on an SSD.
- **Limits:** It has no game tests, and says turning it off is unlikely to help a PC that already runs fine.
- **Shown with:** Disable SysMain

### [Ryzen Power Plan Update: Min. Frequency 90%, Disables Core Parking](https://gamersnexus.net/news-pc/2870-ryzen-power-plan-update-min-frequency-90-pct)

Gamers Nexus · Independent

- **Supports:** On the first Ryzen processors, High performance beat the Balanced plan by about 5% at most.
- **Limits:** From 2017, about the old Balanced plan. AMD’s own chart for its new plan shows gains of up to 22% over that one.
- **Shown with:** Performance CPU limits; Chamber power plan and hibernation

### [Processor power management options](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/configure-processor-power-management-options)

Microsoft Learn · From the maker

- **Supports:** Processors with two kinds of cores have a second set of clock speed and parking settings.
- **Limits:** It only describes the settings, and has no game tests.
- **Shown with:** Performance CPU limits

## Graphics settings

### [Fortnite PC Battle Royale performance and settings guide](https://www.pcgamer.com/fortnite-system-requirements-and-settings/)

PC Gamer · Independent

- **Supports:** Lowered, shadows gave 80% more FPS; effects and post processing 15%; view distance, anti-aliasing and motion blur 3 to 5%; textures 1 to 2%.
- **Limits:** Tested in 2018. Fortnite has since moved to a new engine, so expect different numbers.
- **Shown with:** Fortnite: Shadows; Fortnite: Effects; Fortnite: Post processing; Fortnite: Textures; Fortnite: View distance; Fortnite: Anti-aliasing; Fortnite: Motion blur

### [I’ve tested every graphics setting in Call of Duty: Modern Warfare 4—tweak these four options for the best performance](https://www.pcgamer.com/games/call-of-duty/ive-tested-every-graphics-setting-in-call-of-duty-modern-warfare-4-tweak-these-four-options-for-the-best-performance/)

PC Gamer · Independent

- **Supports:** Lowering shadow, shadow filtering, detail and terrain quality took one PC from 107 to 124 FPS.
- **Limits:** The four were lowered together, and the gain was much smaller with upscaling on.
- **Shown with:** Call of Duty: Shadow quality; Call of Duty: Shadow filtering; Call of Duty: Detail quality level; Call of Duty: Terrain quality

### [Call of Duty: Modern Warfare PC Graphics and Performance Guide](https://www.nvidia.com/en-us/geforce/guides/call-of-duty-modern-warfare-pc-graphics-and-performance-guide/)

NVIDIA · From the maker

- **Supports:** Screen space reflections were among the costliest effects; maximum textures cost less than 2 FPS.
- **Limits:** NVIDIA tested the 2019 game on its own hardware, so later games can differ.
- **Shown with:** Call of Duty: Screen space reflections; Call of Duty: Screen space reflections (variant); Call of Duty: Texture resolution; Call of Duty: Texture filter anisotropic; Call of Duty: Tessellation; Call of Duty: Particle resolution

### [Counter-Strike 2 performance guide: best settings, fps boost, and more](https://www.digitaltrends.com/computing/cs-go-2-performance-guide/)

Digital Trends · Independent

- **Supports:** Shadow quality affects performance quite a lot, and FSR can raise frame rates.
- **Limits:** It doesn’t measure either setting on its own, and prefers high shadows because they reveal enemies.
- **Shown with:** Counter-Strike 2: Global shadow quality; Counter-Strike 2: FidelityFX Super Resolution

## Mouse and memory

### [Taking Advantage of High-Definition Mouse Movement](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/taking-advantage-of-high-dpi-mouse-movement)

Microsoft Learn · From the maker

- **Supports:** Windows adds pointer acceleration to normal mouse input, but not to the raw input many games use.
- **Limits:** It explains how input works; it doesn’t test aim.
- **Shown with:** Disable mouse acceleration

### [Do you need a mouse with an 8K polling rate?](https://www.tomshardware.com/peripherals/gaming-mice/do-you-need-a-mouse-with-an-8k-polling-rate)

Tom’s Hardware · Independent

- **Supports:** Going from 1,000 to 8,000 Hz saves at most 0.875 ms and can slow down a weaker processor.
- **Limits:** The saving is calculated and the slowdown isn’t measured.
- **Shown with:** the library only

### [DDR5 Memory Performance Scaling with AMD Zen 5](https://www.techpowerup.com/review/ddr5-memory-performance-scaling-with-amd-zen-5/22.html)

TechPowerUp · Independent

- **Supports:** On a Ryzen 9 9950X, standard-speed DDR5 fell well behind faster memory in some tests.
- **Limits:** Other tests barely changed, and the reviewer notes that X3D processors rely less on memory.
- **Shown with:** the library only

### [AMD Extended Profiles for Overclocking (EXPO)](https://www.amd.com/en/products/processors/technologies/expo.html)

AMD · From the maker

- **Supports:** AMD says faster memory profiles can give higher and smoother frame rates.
- **Limits:** AMD also says that running memory beyond its published specifications voids any AMD product warranty.
- **Shown with:** the library only

## Reading a test

### [PresentMon: console application](https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md)

Intel and contributors · How to measure

- **Supports:** Describes how PresentMon times each frame until it appears on the screen.
- **Limits:** It defines the measurements, but doesn’t explain why a frame was late.
- **Shown with:** the library only

### [Bench Theory: How Reliable Are Benchmarks?](https://gamersnexus.net/guides/3240-bench-theory-reliability-standard-deviation-game-benchmarks)

Gamers Nexus · How to measure

- **Supports:** Results vary from run to run, so several short runs often tell more than one long run.
- **Limits:** 1% lows vary more than averages, because they come from fewer frames.
- **Shown with:** the library only

### [The Problem with GPU Benchmarks](https://gamersnexus.net/gpus-gn-extras-cpus/problem-gpu-benchmarks-reality-vs-numbers-animation-error-methodology-white)

Gamers Nexus · How to measure

- **Supports:** 1% lows average the slowest frames, so they reveal stutter that average FPS hides.
- **Limits:** They’re still averages, so even these figures can smooth over a problem.
- **Shown with:** the library only

## Worth knowing

- **CS2 and V-Sync.** Atrium’s catalog turns V-Sync off in Counter-Strike 2. Valve recommends the opposite for anyone with G-SYNC and Reflex: all three on together. Both are shown next to the setting. It’s a good first video.
- **Pages that couldn’t be checked.** Blur Busters, TechSpot (Hardware Unboxed) and Epic’s help pages refuse automated visitors, so none of them is listed. TechPowerUp’s Reflex test was removed for the same reason: its figures couldn’t be confirmed. The best ones to open yourself and add are Blur Busters’ G-SYNC 101 (frame caps and V-Sync), TechSpot’s memory speed and VRAM tests, and Epic’s page about low frame rates in Fortnite.
- **Gaps.** No source here measures a frame cap with a variable refresh rate display. None covers Rocket League. The VALORANT guide only has sources for Reflex, V-Sync and display mode.
- **Old tests.** Game Mode (2017), GPU scheduling (2020), Fortnite (2018) and the Ryzen power plan (2017) need newer numbers. That’s where your own tests add most.

## Add a source

Add an entry to `sources` in `src/sources.json`:

```json
{
  "id": "publisher-subject",
  "topic": "latency",
  "kind": "independent",
  "publisher": "Publisher",
  "title": "Title of the page",
  "url": "https://example.com/page",
  "shows": "One sentence about what it supports.",
  "limits": "One sentence about what it doesn’t show."
}
```

`topic` is one of `latency`, `display`, `windows`, `graphics`, `mouse`, `measuring`. `kind` is `vendor`, `independent` or `method`. Each sentence can be 140 characters at most and ends with a period. Then add the id under `settings` for each setting the page is really about.

## Add your videos

`videos` in `src/sources.json` is empty on purpose. While it is, the app doesn’t show “Tested by ChamberTech” anywhere. To add a video, replace every placeholder below and put the entry between the brackets of `"videos": []`:

```json
"videos": [
  {
    "title": "TITLE AS IT APPEARS ON YOUTUBE",
    "url": "https://www.youtube.com/watch?v=VIDEO_ID_HERE",
    "tested": "GRAPHICS CARD · PROCESSOR · GAME",
    "settings": ["windows/game-mode-on"]
  }
]
```

1. **url**: only the address with the 11-character video id. Leave out `&si=`, `&list=` and anything else YouTube adds. To open at the result, end it with `&t=95s`.
2. **tested**: the hardware and game people see on screen, for example `RTX 4070 · Ryzen 7 7800X3D · Counter-Strike 2`.
3. **settings**: every setting the video really tests. The video then appears first in the proof for that setting. Put a comma between two entries, but not after the last one.
4. Run `pnpm test`. It reports a broken address, a missing field or a setting key that doesn’t exist.
5. Build Atrium again. The app only opens addresses that were in this file when it was built.

Setting keys you’re likely to need:

| Setting | Key |
| --- | --- |
| Windows Game Mode | `windows/game-mode-on` |
| GPU scheduling | `windows/gpu-scheduling` |
| Windowed game optimizations | `windows/windowed-games` |
| Disable virtualization protections | `windows/disable-vbs` |
| Performance CPU limits | `windows/power-processor` |
| Disable SysMain | `windows/service-sysmain` |
| Game scheduling priority | `windows/game-priority` |
| Remove multimedia network throttling | `windows/network-throttle-off` |
| Counter-Strike 2: NVIDIA Reflex | `cs2/setting.r_low_latency` |
| Counter-Strike 2: V-Sync | `cs2/setting.mat_vsync` |
| Counter-Strike 2: Global shadow quality | `cs2/setting.videocfg_shadow_quality` |
| Fortnite: NVIDIA Reflex | `fortnite/LatencyTweak2` |
| Fortnite: Shadows | `fortnite/sg.ShadowQuality` |
| Fortnite: Rendering mode | `fortnite/PreferredFeatureLevel` |
| Call of Duty: Shadow quality | `call-of-duty/ShadowQuality@0` |
| Call of Duty: Texture resolution | `call-of-duty/TextureQuality@0` |
| Valorant: NVIDIA Reflex Low Latency | `valorant/NVIDIA Reflex Low Latency` |

A Windows key is `windows/` plus the `id` in `src/windows.json`. A game key is the game’s `slug`, a slash and the setting’s `key` in `catalog.json`. For VALORANT, use the label in its guide.

## Ten tests to film first

Ordered by how much an answer is worth. Results that say “no difference” are just as useful.

1. **Memory Integrity off and on.** The biggest Windows claim with a real trade-off. Say in the video what protection people give up, and turn it back on.
2. **Fortnite shadows, Epic and off.** Likely the clearest visible change, and the only listed test is from 2018.
3. **CS2: V-Sync off, against G-SYNC, V-Sync and Reflex together.** Settles where Atrium and Valve disagree. Needs a latency measurement as well as FPS.
4. **Reflex off and on in CS2 or VALORANT.** Test once with the graphics card at its limit and once at low settings. FPS can stay the same or drop a little, so measure delay.
5. **Game Mode off and on, with Discord and a video running.** The listed test is from 2017.
6. **GPU scheduling off and on.** Restart between the two sides. Leave frame generation out of it.
7. **Call of Duty: shadows, shadow filtering, detail and terrain.** Change them together first, then shadows alone.
8. **CPU limits at 100% and the normal Balanced plan.** Show temperature and power too. On a Ryzen 9 X3D, also show whether the cores still park.
9. **The “do nothing” bundle: game priority, network throttling and SysMain.** Test each one separately against the same before runs. Expect no clear difference and show it.
10. **Memory profile (XMP or EXPO) off and on.** It isn’t a setting in Atrium, so leave it out of `settings` or wait for a place in the app. Still a good answer to a common question.

## Film it so it counts

1. **Show the PC.** At the start, open System details in Atrium. Graphics card, processor, memory, driver, Windows build, resolution and refresh rate should be readable.
2. **Change one thing.** Show the old value, change it on camera and show the new value. Restart when Atrium says so, on both sides.
3. **Record three runs before and three after.** Use Atrium’s Benchmark, 30 seconds or longer each, with the same length every time.
4. **Use the same scene.** A replay, a demo or a fixed route, started at the same moment. Write it in the scene field, for example “Dust2 demo, tick 4000”.
5. **Keep the rest still.** No driver or game update between the sides. Same background apps, same recording setup. A capture card or a camera keeps recording software from affecting the result. If you do record on the same PC, record both sides.
6. **Warm up first.** Do one run you throw away, so shaders are ready and temperatures are steady.
7. **Show every run, also the bad ones.** End on the test in Replay, with all six runs and the verdict. If Atrium says there’s no clear difference, say that.
8. **Measure delay separately.** FPS says little about input delay. For Reflex and V-Sync, use a Reflex Analyzer monitor, NVIDIA LDAT or a high-speed camera, and take many clicks per side.
9. **Add timestamps.** Put these in the description: hardware, before runs, the change, after runs, result. Then link to the result with `&t=`.
10. **Say what you tested.** “On this PC, in this scene” is a stronger claim than “this boosts FPS”. Name any sponsor whose product is in the test.
