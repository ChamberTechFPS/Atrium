// What is known about each Windows entry: [level, one-sentence note, source]. The levels are defined
// in src/evidence.mjs. A null source means the note states taste, or a fact checked on Windows itself.
// Keep notes free of promises: if a gain was not measured or documented, the level is not "proven".
const learn = "https://learn.microsoft.com/en-us/";
const policy = learn + "windows/client-management/mdm/policy-csp-";
const winuser = learn + "windows/win32/api/winuser/";
const power = learn + "windows-hardware/customize/power-settings/";
const services =
  learn +
  "windows-server/security/windows-services/security-guidelines-for-disabling-system-services-in-windows-server";
const privacy =
  learn +
  "windows/privacy/manage-connections-from-windows-operating-system-components-to-microsoft-services";
const ryzenX3d =
  "https://forums.tomshardware.com/threads/amds-ryzen-7000x3d-install-guide-pinpoints-performance-pitfalls.3799173/";
const usb = learn + "windows-hardware/drivers/usbcon/usb-selective-suspend";
const kernelProtectionCost =
  "https://www.tomshardware.com/news/windows-vbs-harms-performance-rtx-4090";
const ryzenPowerPlans =
  "https://gamersnexus.net/news-pc/2870-ryzen-power-plan-update-min-frequency-90-pct";
const burnIn = "https://en.wikipedia.org/wiki/Screen_burn-in";

export const evidence = {
  // Gaming & input
  "game-mode-on": [
    "situational",
    "On by default and rarely changes average FPS, but Ryzen 9 X3D processors rely on it.",
    ryzenX3d,
  ],
  "auto-game-mode": [
    "unproven",
    "Microsoft does not document this value, and Game Mode works by default without it.",
    null,
  ],
  "windowed-games": [
    "proven",
    "Microsoft documents the lower latency; DirectX 12 and exclusive fullscreen games already have it.",
    "https://devblogs.microsoft.com/directx/updates-in-graphics-and-gaming/",
  ],
  "gpu-scheduling": [
    "situational",
    "Needed for DLSS Frame Generation on RTX 40 and 50 cards; otherwise frame rates barely change.",
    "https://www.tomshardware.com/how-to/enable-frame-generation-windows-10",
  ],
  "game-priority": [
    "unproven",
    "Microsoft documents that two of its four values do nothing, and only games that register can benefit.",
    learn + "windows/win32/procthread/multimedia-class-scheduler-service",
  ],
  "foreground-boost": [
    "unproven",
    "Microsoft documents that the default value on home PCs already means exactly this.",
    learn + "archive/blogs/embedded/master-your-quantum",
  ],
  "mouse-accel-off": [
    "situational",
    "Only changes games that use the Windows pointer; games with raw mouse input ignore it.",
    learn +
      "windows/win32/dxtecharts/taking-advantage-of-high-dpi-mouse-movement",
  ],
  "game-capture-off": [
    "situational",
    "Only saves work if background recording was on, and Windows leaves that off by default.",
    policy + "applicationmanagement",
  ],
  "capture-policy": [
    "preference",
    "A rule for shared PCs that gains nothing over turning recording off for your own account.",
    policy + "applicationmanagement",
  ],
  "controller-bar": [
    "preference",
    "Prevents an accidental overlay; frame rates do not change.",
    null,
  ],

  // Desktop & input
  "menu-delay-off": [
    "preference",
    "Makes the desktop feel quicker; games are not affected.",
    winuser + "nf-winuser-systemparametersinfow",
  ],
  "min-animate": [
    "preference",
    "Makes the desktop feel quicker; games are not affected.",
    winuser + "nf-winuser-systemparametersinfow",
  ],
  "visual-effects": [
    "preference",
    "Can make a very old PC feel quicker on the desktop; games are not affected.",
    learn +
      "previous-versions/windows/it-pro/windows-2000-server/cc957204(v=technet.10)",
  ],
  "taskbar-left": ["preference", "A matter of taste.", null],
  "hide-view": ["preference", "A matter of taste.", null],
  "hide-search": ["preference", "A matter of taste.", null],
  "hide-widgets": [
    "unproven",
    "Windows 11 24H2 and newer usually refuse this change; use Settings > Personalization > Taskbar.",
    "https://oofhours.com/2025/05/02/what-is-windows-11s-new-ucpd-feature/",
  ],
  "hide-chat": [
    "unproven",
    "Microsoft has retired the Chat button, so there is usually nothing left to hide.",
    policy + "experience",
  ],
  "hide-copilot": [
    "unproven",
    "Since version 24H2 Copilot is an ordinary pinned app, so unpin it from the taskbar instead.",
    policy + "windowsai",
  ],
  "file-ext": [
    "preference",
    "Makes a program disguised as a document easier to spot.",
    null,
  ],
  hidden: [
    "preference",
    "A convenience when you look for save files and settings.",
    null,
  ],
  "this-pc": ["preference", "Saves one click on the way to your drives.", null],
  "classic-menu": [
    "preference",
    "A convenience that Microsoft neither documents nor supports.",
    null,
  ],
  "lock-screen": [
    "preference",
    "Saves one key press; Microsoft lists it for Pro, Enterprise and Education, not Home.",
    policy + "admx-controlpaneldisplay",
  ],
  "access-sticky": [
    "situational",
    "Only worth it if the prompt has interrupted a game.",
    winuser + "ns-winuser-stickykeys",
  ],
  "access-toggle": [
    "situational",
    "Only worth it if the prompt has interrupted a game.",
    winuser + "ns-winuser-togglekeys",
  ],
  "access-filter": [
    "situational",
    "Only worth it if the prompt has interrupted a game.",
    winuser + "ns-winuser-filterkeys",
  ],
  dark: ["preference", "A matter of taste.", null],
  transparency: [
    "preference",
    "Can make text easier to read; games are not affected.",
    null,
  ],
  snap: ["preference", "A matter of taste.", null],

  // Privacy & suggestions
  diagnostics: [
    "preference",
    "A privacy choice; on Home and Pro the lowest level still sends required data.",
    learn +
      "windows/privacy/configure-windows-diagnostic-data-in-your-organization",
  ],
  "diag-loggers": [
    "preference",
    "A privacy choice; no effect on games has been measured.",
    null,
  ],
  "ads-id": [
    "preference",
    "A privacy choice that Microsoft documents.",
    privacy,
  ],
  usage: ["preference", "A privacy choice that Microsoft documents.", privacy],
  activity: [
    "preference",
    "A privacy choice; Windows 11 has already dropped the Timeline that used this history.",
    learn + "windows/whats-new/deprecated-features",
  ],
  "copilot-pc": [
    "unproven",
    "Microsoft has retired this policy, and it only ever applied to single accounts.",
    policy + "windowsai",
  ],
  "copilot-user": [
    "unproven",
    "Microsoft has retired this policy, and the current Copilot app ignores it.",
    policy + "windowsai",
  ],
  recall: [
    "preference",
    "A privacy choice; Recall saves nothing until you turn it on yourself.",
    policy + "windowsai",
  ],
  "click-to-do": [
    "preference",
    "Only matters on Copilot+ PCs, where Click to Do is on by default.",
    policy + "windowsai",
  ],
  "web-search": [
    "preference",
    "Tidier results; Microsoft documents this policy for the File Explorer search box.",
    policy + "admx-windowsexplorer",
  ],
  "start-suggest": ["preference", "Less clutter in Start.", null],
  "start-account": ["preference", "Fewer reminders in Start.", null],
  "ai-apps": [
    "preference",
    "A privacy choice that mostly matters on Copilot+ PCs.",
    null,
  ],
  dictionary: [
    "preference",
    "A privacy choice that Microsoft documents.",
    privacy,
  ],
  "search-history": ["preference", "A privacy choice.", null],
  "cloud-search": ["preference", "A privacy choice.", null],
  "suggested-apps": [
    "preference",
    "Fewer apps you did not ask for; games are not affected.",
    null,
  ],
  tips: ["preference", "Fewer interruptions; FPS does not change.", null],
  spotlight: ["preference", "Less clutter on the lock screen.", null],
  "block-programs": [
    "unproven",
    "No gain has been measured, and malware uses the same trick, so security tools can flag it.",
    "https://attack.mitre.org/techniques/T1546/012/",
  ],
  hosts: [
    "unproven",
    "No gain has been measured, and Microsoft Defender can flag the edited file as a threat.",
    "https://www.bleepingcomputer.com/news/microsoft/windows-10-hosts-file-blocking-telemetry-is-now-flagged-as-a-risk/",
  ],

  // Power & performance
  "power-throttling": [
    "unproven",
    "Windows already runs the game in front at full speed, so only background apps gain.",
    learn + "windows/win32/procthread/quality-of-service",
  ],
  "usb-global": [
    "situational",
    "Only does something if another tool added this override.",
    usb,
  ],
  "kernel-memory": [
    "unproven",
    "Microsoft recommends it for debugging drivers; no gain in games has been measured.",
    learn +
      "previous-versions/windows/it-pro/windows-server-2003/cc757875(v=ws.10)",
  ],
  "power-usb": [
    "situational",
    "Can fix a mouse, headset or audio interface that drops out or wakes slowly.",
    usb,
  ],
  "power-pcie": [
    "situational",
    "Can fix audio crackle or a card that drops out; a busy link already runs at full speed.",
    power + "pci-express-settings-link-state-power-management",
  ],
  "power-processor": [
    "unproven",
    "An independent 2017 test of early Ryzen showed 5% at most; on Intel hybrids it only reaches efficiency cores.",
    ryzenPowerPlans,
  ],
  "power-display": [
    "preference",
    "Handy when you watch without touching the mouse; FPS does not change.",
    null,
  ],
  "power-standby": [
    "preference",
    "Handy for long downloads; FPS does not change.",
    null,
  ],
  "power-disk": [
    "situational",
    "Avoids a pause when a game loads from a sleeping hard drive; SSDs gain nothing.",
    null,
  ],
  "power-oled": [
    "situational",
    "Only worth it on OLED, where a still picture can burn in.",
    burnIn,
  ],
  "oled-bar": [
    "situational",
    "Only worth it on OLED, where a taskbar that never moves can burn in.",
    burnIn,
  ],
  "fast-start": [
    "situational",
    "Can fix problems that only a restart clears, and updates that wait for one.",
    learn +
      "troubleshoot/windows-client/setup-upgrade-and-drivers/updates-not-install-with-fast-startup",
  ],
  scheme: [
    "unproven",
    "Only AMD’s own 2017 figures show a custom plan beating Balanced; Atrium knows of no independent test.",
    ryzenPowerPlans,
  ],
  boot: [
    "unproven",
    "Microsoft describes the timing option it changes as a debugging setting.",
    learn + "windows-hardware/drivers/devtest/bcdedit--set",
  ],
  ntfs: [
    "unproven",
    "No gain in games has been measured.",
    learn + "windows-server/administration/windows-commands/fsutil-behavior",
  ],
  "service-timeout": [
    "preference",
    "Saves a few seconds at shutdown and nothing in games.",
    learn + "windows/win32/services/service-control-handler-function",
  ],
  "hung-app": [
    "unproven",
    "It only changes when the warning appears; a stuck app does not recover any sooner.",
    winuser + "nf-winuser-ishungappwindow",
  ],
  "app-timeout": [
    "preference",
    "Saves a few seconds at sign-out and nothing in games.",
    null,
  ],
  "end-tasks": [
    "preference",
    "Skips one question at shutdown and does nothing in games.",
    null,
  ],

  // Network & updates
  "network-throttle-off": [
    "unproven",
    "The cap still allows about 10,000 packets per second, far more than online games send.",
    learn +
      "archive/blogs/markrussinovich/vista-multimedia-playback-and-network-throughput",
  ],
  "tcp-default": [
    "unproven",
    "Windows 11 does not read the first value, and the second belongs to a messaging feature most PCs lack.",
    null,
  ],
  "socket-default": [
    "situational",
    "Only does something if another tool set these values.",
    null,
  ],
  delivery: [
    "preference",
    "By default Windows only shares inside your own network, so your internet connection is not used.",
    learn + "windows/deployment/do/waas-delivery-optimization-reference",
  ],
  "driver-search": [
    "situational",
    "Useful if Windows Update keeps replacing a driver you chose; otherwise leave it alone.",
    null,
  ],
  maintenance: [
    "situational",
    "Only does something if another tool turned maintenance off.",
    learn + "windows/win32/taskschd/task-maintenence",
  ],
  "tcp-auto": [
    "situational",
    "Already the Windows default, so it only helps if another tool limited it.",
    learn +
      "windows-server/networking/technologies/network-subsystem/net-sub-performance-tuning-nics",
  ],
  "tcp-ecn": [
    "unproven",
    "Windows leaves this off by default, so most PCs see no change.",
    "https://en.wikipedia.org/wiki/Explicit_Congestion_Notification",
  ],
  updates: ["preference", "A matter of control, not speed.", null],

  // Background apps
  background: [
    "unproven",
    "Windows already pauses Store apps you are not using, so there is little left to save.",
    learn + "windows/uwp/launch-resume/app-lifecycle",
  ],
  "edge-start": [
    "preference",
    "Frees a little memory if you use another browser; no effect on games has been measured.",
    learn + "deployedge/microsoft-edge-policies/startupboostenabled",
  ],
  "edge-run": [
    "preference",
    "Frees a little memory if you use another browser; no effect on games has been measured.",
    learn + "deployedge/microsoft-edge-policies/backgroundmodeenabled",
  ],
  "search-priority": [
    "unproven",
    "Windows already pauses indexing while the PC is busy.",
    learn + "windows/win32/search/-search-indexing-process-overview",
  ],
  "shell-priority": [
    "situational",
    "Only does something if another tool changed these priorities.",
    null,
  ],
  "compat-priority": [
    "unproven",
    "No gain has been measured; turning off the compatibility appraiser task stops the scan itself.",
    null,
  ],
  "error-priority": [
    "unproven",
    "Crash reporting only runs after an app has already crashed.",
    learn + "windows/win32/wer/about-wer",
  ],
  onedrive: [
    "preference",
    "Worth it if you do not use OneDrive; otherwise pause syncing while you play.",
    null,
  ],
  inbox: [
    "preference",
    "Frees storage and tidies Start; no effect on games has been measured.",
    null,
  ],
  "xbox-apps": [
    "unproven",
    "No gain has been measured, and some processors lose performance without Game Bar.",
    ryzenX3d,
  ],

  // Services
  "service-diagtrack": [
    "preference",
    "A privacy choice; no effect on games has been measured.",
    services,
  ],
  "service-wersvc": [
    "unproven",
    "It only runs after a crash, and Microsoft advises against disabling it.",
    services,
  ],
  "service-diagnosticshub-standardcollector-service": [
    "unproven",
    "It only runs when a developer tool starts it.",
    services,
  ],
  "service-dmwappushservice": [
    "unproven",
    "It only works for PCs managed by a company or school.",
    services,
  ],
  "service-wisvc": [
    "unproven",
    "It only matters if you joined the Windows Insider Program.",
    services,
  ],
  "service-wsearch": [
    "situational",
    "Can help an old PC whose hard drive is kept busy by indexing; an SSD has little to gain.",
    learn + "windows/win32/search/-search-indexing-process-overview",
  ],
  "service-sysmain": [
    "unproven",
    "No credible gaming test shows a gain.",
    services,
  ],
  "service-wmpnetworksvc": [
    "unproven",
    "It only does something if you share media from this PC.",
    null,
  ],
  "service-tabletinputservice": [
    "unproven",
    "Microsoft says there is little or nothing to gain, and current Windows 11 no longer has this service.",
    "https://blogs.windows.com/japan/2020/10/19/dont-stop-the-service-or-how-to-disable-touch-keyboard-correctly/",
  ],
  "service-mapsbroker": [
    "unproven",
    "It only runs when an app opens downloaded maps.",
    services,
  ],
  "service-pcasvc": ["unproven", "No gain has been measured.", services],
  "service-remoteregistry": [
    "unproven",
    "Windows 11 already ships with this service disabled.",
    null,
  ],
  "service-tapisrv": [
    "unproven",
    "It only runs when an app needs it, and Microsoft advises against disabling it.",
    services,
  ],
  "service-fax": ["unproven", "It only runs when you use a fax.", null],
  "service-retaildemo": [
    "unproven",
    "It only runs on display PCs in shops.",
    null,
  ],
  "service-xblauthmanager": [
    "unproven",
    "It only runs when a game or app signs in to Xbox.",
    services,
  ],
  "service-xblgamesave": [
    "unproven",
    "It only runs when a game uses Xbox cloud saves.",
    services,
  ],
  "service-xboxnetapisvc": [
    "unproven",
    "It only runs when a game uses Xbox networking.",
    null,
  ],
  "service-xboxgipsvc": [
    "unproven",
    "It only runs when an Xbox accessory needs it.",
    null,
  ],
  "service-gamingservices": ["unproven", "No gain has been measured.", null],

  // Scheduled tasks
  "task-microsoft-compatibility-appraiser": [
    "situational",
    "Helps if Task Manager shows CompatTelRunner.exe keeping the processor or disk busy.",
    null,
  ],
  "task-programdataupdater": [
    "preference",
    "A privacy choice; newer Windows versions no longer have this task.",
    null,
  ],
  "task-pcapatchdbtask": ["unproven", "No gain has been measured.", null],
  "task-marebackup": ["unproven", "No gain has been measured.", null],
  "task-consolidator": [
    "preference",
    "A privacy choice; no effect on games has been measured.",
    null,
  ],
  "task-usbceip": [
    "preference",
    "A privacy choice; no effect on games has been measured.",
    null,
  ],
  "task-microsoft-windows-diskdiagnosticdatacollector": [
    "preference",
    "A privacy choice; no effect on games has been measured.",
    null,
  ],
  "task-dmclient": ["preference", "Fewer interruptions.", null],
  "task-dmclientonscenariodownload": [
    "preference",
    "Fewer interruptions.",
    null,
  ],

  // Windows security
  "vbs-on": [
    "situational",
    "Turn it on if an anti-cheat asks for it or you want stronger protection.",
    "https://www.ea.com/games/battlefield/redsec/news/battlefield-6-anticheat-update-season-3",
  ],
  "memory-integrity-on": [
    "situational",
    "Turn it on if an anti-cheat asks for it or you want stronger protection.",
    "https://support.riotgames.com/en-us/riot/support-tools/enabling-memory-integrity",
  ],
  "disable-vbs": [
    "proven",
    "One test of 15 games measured 2% to 5% higher average frame rates with it off.",
    kernelProtectionCost,
  ],
  "smart-app": [
    "situational",
    "Only helps if it blocks a program you trust; FPS does not change.",
    "https://support.microsoft.com/en-us/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003",
  ],
  defender: [
    "situational",
    "Only needed if another tool turned Microsoft Defender off.",
    null,
  ],
  encryption: [
    "situational",
    "Slowed some SSD tests by up to 45%; no effect on FPS has been shown.",
    "https://www.tomshardware.com/news/windows-software-bitlocker-slows-performance",
  ],
};
