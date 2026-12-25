# Atrium 0.7.0 · Windows walkthrough

I tested the portable Windows executable on this PC and used an isolated Edge fixture for actions that would change the active profile, write settings, or require unavailable games. This is a developer walkthrough, not a study with recruited participants.

## What I found on this PC

| Task | Observation | Follow-up |
|---|---|---|
| Start setup and run the scan | Detected Windows 11 Pro, Core i5-13600K, Arc A380, 64 GB and 2560 × 1440 at 60 Hz. | A first-time user could only escape setup by guessing that the logo was clickable. Added Explore dashboard. |
| Compare presets without applying | With the default answers, Personalized showed 8 matches and 0 pending. Esports showed 84 matches, 15 to review and 7 unavailable. Its warning appeared before saving. | Kept the review step. Did not apply either preset. |
| Check match readiness | Windows also listed a 240 Hz mode at this resolution. No supported games were detected. The initial screen named an undetected game. | Made empty selection explicit and disabled starting an awake session until a game is selected. Confirm the intended monitor and mode before changing display settings. |
| Find performance and recovery | Scrolling the sidebar was necessary to discover Monitoring and Recovery. | Moved Performance higher and pinned Recovery and Settings shortcuts. |
| Review protections and drivers | Protected groups displayed with exclusions. The driver inventory included both the Intel adapter and a virtual display adapter. | Keep the distinction between registered and active hardware. |
| Monitor CPU, RAM and GPU | All three returned live values. The original two-column layout pushed the GPU graph below the fold. | Changed to a three-column layout at default width. |
| Begin benchmark | PresentMon reported denied trace access before capture. No supported game was running. | Clarified where to import CSV. No claims about FPS gains. |
| Check ChamberTech status | Found an ISO-OOBE 1.4.0 receipt and no verification report in the expected folder. | Localized timestamps. Missing records are a reason to verify, not evidence of a failed installation. |
| Inspect Recovery | Empty journal showed disabled restore actions. | No live changes, restores or elevation. |

## Automated checks

26 JavaScript tests and 61 Rust tests passed. Two hardware probes are excluded from the normal Rust suite. The GPU probe also passed separately. TypeScript and the release build passed. The GNU linker warned of multiple non-default manifests. The packaged preview launched and reported version 0.7.0. No elevated operations were tested.

The isolated interface walkthrough covers protections, sample inventory, monitoring, a Playbook warning, a trusted session with changed refresh rate, search, Windows workspaces, imported CSV comparison, navigation, game pinning, setup, review and simulated apply. The UI fixture does not issue Windows writes. Rust and JavaScript tests cover file handling, profile rules, signatures, recovery, measurement and account selection.

## Remaining validation

Run an actual supported title to test the awake request and exit behavior, record repeated captures with tracing access, validate a genuine signed technician recommendation, and exercise selective undo on a disposable test installation. The optional local gateway probe was not run. A real player should try the workflow unaided before treating the navigation as validated.
