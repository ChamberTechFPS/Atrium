# Atrium 0.5 · Design research

**Can a player check the PC they’re about to use without changing it?** Home now puts the selected profile, pending Windows choices, display mode, detected games and recent change history together. Selecting a profile previews a plan. Only an explicit apply or restore writes settings.

## What competition players described

| Evidence | Design decision |
| --- | --- |
| In [PC Gamer’s interviews with Azuwu and yxngstxr](https://www.pcgamer.com/hardware/gaming-monitors/vindicated-after-speaking-to-some-pro-counter-strike-players-im-sure-i-was-right-when-i-said-360-hz-is-the-sweet-spot-for-competitive-fps/), both CS2 players discussed whether the PC could actually deliver enough frames to use a high refresh rate. One also discussed visual clarity. | Show the current Windows resolution and refresh rate on Home. Label the number in Hz. Atrium has no measured in-game FPS or latency to report. |
| [The same players discussed their different mouse polling choices](https://www.pcgamer.com/hardware/gaming-mice/speaking-to-pro-counter-strike-players-convinced-me-to-finally-increase-my-mouses-polling-rate-but-not-all-the-way-to-8k/). Even teammates had different preferences. | Keep Personalized and Esports distinct. Previewing Esports preserves the player’s other profiles. Give users a clear way to check the exact input changes before applying. |
| [Dot Esports reported T1 player Meteor’s account of VALORANT Champions](https://dotesports.com/valorant/news/valorant-pro-blames-old-pcs-for-rampant-vct-tech-issues). Interruptions and crashes during rounds disrupted concentration. The report does not establish the cause. | Surface recent changes and a route to undo the last session from Home. Avoid a synthetic performance score or a promise that a match will run smoothly. |
| A [University of Waterloo study of professional League of Legends coaching](https://uwspace.uwaterloo.ca/items/e7bb3e22-60b7-403d-b19e-48de99338430) describes reproducing stage conditions in practice. See [the discussion of physical setup on page 75 of the PDF](https://dspacemainprd01.lib.uwaterloo.ca/server/api/core/bitstreams/2213a847-4740-4696-b107-d142246a1e82/content#page=75). | Make the selected profile visible on arrival, put import and export in Manage profiles, and distinguish saved choices from values found on the PC. |

These reports support a design hypothesis about repeatable setup. They don’t establish a consensus about navigation, endorsement of any tweak or permission to install software at a tournament.

## What other optimizers do

- [AMD Software](https://www.amd.com/en/products/software/adrenalin.html) puts profiles on its home screen. Atrium lets players start a Windows review from the profile banner.
- [NVIDIA App](https://www.nvidia.com/en-us/geforce/news/gfecnt/202411/nvidia-app-download-and-features/) gives users a shortcut from Home to per-game controls. Atrium opens detected games directly and keeps PC and game changes separate.
- [Hone](https://support.hone.gg/hc/en-gb/articles/4758186993183-Using-Hone) exposes explanations and a backup workflow. Atrium keeps benefits and risks beside each choice while putting technical values behind Source & details.
- [Razer Cortex](https://www.razer.com/cortex/booster) describes automatic restoration after a gaming session. Atrium’s changes persist. Recovery and the Home undo action make the manual restore path visible.

## Public feedback and limits

Some [Hone reviewers](https://www.trustpilot.com/review/hone.gg) praise ease of use. Other comments describe uncertainty about what changed. A participant in an [NVIDIA App feedback discussion](https://www.reddit.com/r/nvidia/comments/1uaql94/nvidia_app_feature_request_discussion/) requested a way to save and restore tuning choices. These are self-selected comments. They give usability clues, with no reliable estimate of preference or performance.

The navigation follows Chamber’s brief. The wordmark returns Home. PC settings and Games are the two main destinations. Recovery and Settings open over the current screen. PC categories expand in place. There is no persistent offline badge. This research changed the interface only. All optimization choices still come from Playbook and GameOptimizer.

## What to test with players next

1. Ask a player to confirm the active profile and desktop refresh rate before a scrim. Check whether they mistake Hz for FPS.
2. Ask them to compare two profiles and return to the first. Check whether they can tell when Windows actually changes.
3. Ask them to find a setting that would affect clips, then open Recovery and return. Watch for lost context or a missed warning.

The automated walkthrough checks navigation and UI state. These player tasks still need real usability sessions.
