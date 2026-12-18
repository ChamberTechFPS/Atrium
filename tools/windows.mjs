// Regenerate the Windows option list from the two pinned, inert source snapshots.
// No script, registry target or command supplied by a profile is executable.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const raw = (name) =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8").replaceAll(
    "\r",
    "",
  );
const files = readdirSync(new URL("../source/playbook/", import.meta.url));
const task = (n) =>
  files.find((name) => name.startsWith(n + "-") && name.endsWith(".yml.txt"));
const pb = (n) => raw("source/playbook/" + task(n));
const go = JSON.parse(raw("tweaks.json")).tweaks;
const list = [];
const regs = {};
for (const n of [1, 4, 5, 6, 7, 8, 9]) {
  regs[n] = pb(n)
    .split(/^  - !registryValue:\n/m)
    .slice(1)
    .map((block) => {
      const pairs = Object.fromEntries(
        [
          ...block
            .split(/^  - !/m)[0]
            .matchAll(/^      (\w+): '?([^'\n]+)'?/gm),
        ].map((m) => [m[1], m[2].trim()]),
      );
      const { path, value, type, data, operation } = pairs;
      assert(path && value && (type || operation === "delete"), block);
      return {
        hive: path.slice(0, 4),
        key: path.slice(5),
        name: value,
        type:
          operation === "delete"
            ? "delete"
            : { REG_DWORD: "dword", REG_SZ: "sz", REG_BINARY: "binary" }[type],
        set: data ?? null,
      };
    });
}
const keyOf = (v) => (v.hive + "\\" + v.key + "\\" + v.name).toLowerCase();
const covered = new Set();
let group;
function define(
  id,
  name,
  why,
  risk,
  fields,
  from,
  impact = "Choice",
  when = "Sign out",
  target = "Enabled",
) {
  assert(!list.some((d) => d.id === id), id);
  for (const v of fields) {
    assert(v.type && v.name && v.hive === fields[0].hive, id);
    assert(!covered.has(keyOf(v)), keyOf(v));
    covered.add(keyOf(v));
  }
  const admin = fields.some((v) => v.hive === "HKLM");
  list.push({
    id,
    name,
    category: group,
    why,
    risk,
    impact,
    when,
    target,
    source: from,
    admin,
    fields,
  });
}
function reg(
  n,
  indices,
  id,
  name,
  why,
  risk,
  impact = "Choice",
  when = "Sign out",
  target = "Off",
) {
  const fields = [indices].flat().map((i) => regs[n][i]);
  define(
    id,
    name,
    why,
    risk,
    fields,
    "Playbook · " + task(n).slice(0, -4),
    impact,
    when,
    target,
  );
}
function game(
  id,
  name,
  why,
  risk,
  impact = "Review",
  when = "Restart",
  target = "On",
) {
  const spec = go.find((t) => t.id === id);
  const fields = spec.values.map(({ hive, key, name, type, set }) => ({
    hive,
    key,
    name,
    type,
    set,
  }));
  const both = fields.every((a) =>
    regs[4].some(
      (b) => keyOf(a) === keyOf(b) && a.set === b.set && a.type === b.type,
    ),
  );
  const source = both ? "GameOptimizer + Playbook" : "GameOptimizer";
  if (id === "game-capture-off") {
    define(
      id,
      name,
      why,
      risk,
      fields.filter((v) => v.hive === "HKCU"),
      source,
      impact,
      when,
      target,
    );
    define(
      "capture-policy",
      "Block game recording for all users",
      "Prevent Windows game recording across accounts on a shared PC.",
      "Other users also lose Game Bar recording. Leave this off to keep their preferences.",
      fields.filter((v) => v.hive === "HKLM"),
      source,
      "Caution",
      "Restart",
      "Blocked",
    );
  } else define(id, name, why, risk, fields, source, impact, when, target);
}
function guide(id, name, why, risk, source, details = []) {
  define(
    id,
    name,
    why,
    risk,
    [],
    "Playbook · " + source,
    "Guide",
    "Manual",
    "Manual",
  );
  list.at(-1).details = details;
}
const extra = (key, name, type, set, hive = "HKCU") => ({
  hive,
  key,
  name,
  type,
  set,
});
group = "Gaming & input";
game(
  "game-mode-on",
  "Windows Game Mode",
  "Ask Windows to prioritize games while you play.",
  "Background work may take longer. Gains depend on the game.",
  "Choice",
  "Next game",
);
reg(
  4,
  28,
  "auto-game-mode",
  "Automatic Game Mode detection",
  "Allow Windows to recognize games and use Game Mode automatically.",
  "Some games may still need to be identified by Windows.",
  "Choice",
  "Next game",
  "On",
);
define(
  "windowed-games",
  "Windowed game optimizations",
  "Lower display delay for supported DirectX 10 and 11 games in a window or borderless mode.",
  "Some older games may flicker. This leaves your HDR and variable refresh choices alone.",
  [
    extra(
      "Software\\Microsoft\\DirectX\\UserGpuPreferences",
      "DirectXUserGlobalSettings",
      "merge",
      "SwapEffectUpgradeEnable=1",
    ),
  ],
  "Playbook · Enable-WindowedGameOptimizations.ps1",
  "Review",
  "Next game",
  "On",
);
game(
  "gpu-scheduling",
  "GPU scheduling",
  "Let a supported graphics card manage more of its own work. Some frame generation features need this.",
  "An unsupported driver can ignore it. Check for stutter or instability after restarting.",
);
game(
  "game-priority",
  "Game scheduling priority",
  "Give games that use Windows multimedia scheduling more CPU priority.",
  "Background audio or streaming may suffer. Games that skip this scheduler may see no change.",
  "Review",
  "Restart",
  "Game priority",
);
game(
  "foreground-boost",
  "Foreground CPU boost",
  "Favor the active window when Windows shares CPU time.",
  "Streaming, voice chat or other background apps may become less responsive.",
  "Review",
  "Restart",
  "Foreground boost",
);
game(
  "mouse-accel-off",
  "Disable mouse acceleration",
  "Make pointer movement more predictable in Windows and games that use its pointer settings.",
  "Your desktop aim will feel different. Games using raw mouse input may be unaffected.",
  "Review",
  "Sign out",
  "Off",
);
game(
  "game-capture-off",
  "Disable Game Bar recording",
  "Avoid recording overhead if you never save Windows gameplay clips.",
  "You lose background clips for this account. Keep recording if you use it.",
  "Review",
  "Next game",
  "Off",
);
reg(
  4,
  27,
  "controller-bar",
  "Disable the Game Bar controller shortcut",
  "Avoid opening the overlay when you press the controller’s Xbox button.",
  "That button no longer opens Game Bar.",
);
group = "Desktop & input";
game(
  "menu-delay-off",
  "Instant menus",
  "Open submenus as soon as you hover over them.",
  "Accidental hovers can open menus. This changes desktop behavior only.",
  "Choice",
  "Sign out",
  "No delay",
);
reg(
  4,
  21,
  "min-animate",
  "Reduce window animations",
  "Skip the animation when you minimize or restore a window.",
  "The transition may feel abrupt. This has no direct effect on game FPS.",
  "Choice",
  "Sign out",
  "Reduced",
);
reg(
  4,
  [18, 19],
  "visual-effects",
  "Simplify Windows effects",
  "Reduce desktop animations and visual effects.",
  "Changes several visual preferences together, including cues you may rely on.",
  "Review",
  "Sign out",
  "Performance",
);
reg(
  8,
  0,
  "taskbar-left",
  "Align taskbar to the left",
  "Put Start and pinned apps at the left edge.",
  "Changes where you reach for icons.",
  "Choice",
  "Sign out",
  "Left",
);
for (const [index, id, label, loss] of [
  [1, "view", "Task View", "Use Win + Tab to switch desktops."],
  [2, "search", "Search", "Press the Windows key and type to search."],
  [3, "widgets", "Widgets", "Glanceable widgets disappear from the taskbar."],
  [4, "chat", "Chat", "Open messaging from Start instead."],
  [16, "copilot", "Copilot", "The app may still be installed."],
]) {
  reg(
    8,
    index,
    "hide-" + id,
    "Hide " + label + " on the taskbar",
    "Make room for pinned games by hiding this shortcut.",
    loss,
    "Choice",
    "Sign out",
    "Hidden",
  );
}
reg(
  8,
  5,
  "file-ext",
  "Show file extensions",
  "See the difference between a settings file and an executable.",
  "Renaming the extension can change how the file opens.",
  "Choice",
  "Sign out",
  "Visible",
);
reg(
  8,
  6,
  "hidden",
  "Show hidden files",
  "Find hidden game configuration folders more easily.",
  "You may see files normally hidden to prevent accidental edits.",
  "Choice",
  "Sign out",
  "Visible",
);
reg(
  8,
  7,
  "this-pc",
  "Open Explorer at This PC",
  "Get straight to your drives when looking for game folders.",
  "Home and recent files take an extra click.",
  "Choice",
  "Sign out",
  "This PC",
);
define(
  "classic-menu",
  "Classic right-click menu",
  "Reach older Explorer commands without an extra click.",
  "Newer shell commands can disappear. Windows updates may ignore this setting.",
  [
    extra(
      "Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32",
      "(Default)",
      "sz",
      "",
    ),
  ],
  "Playbook · 8-configure-windows.yml",
  "Review",
  "Sign out",
  "Classic",
);
reg(
  8,
  8,
  "lock-screen",
  "Skip the decorative lock screen",
  "Show the sign-in prompt sooner on supported editions.",
  "Hides lock screen widgets and images for all accounts. Sign-in is still required.",
  "Review",
  "Restart",
  "Skipped",
);
for (const [i, id, label, shortcut] of [
  [9, "sticky", "Sticky Keys", "pressing Shift five times"],
  [10, "toggle", "Toggle Keys", "holding Num Lock"],
  [11, "filter", "Filter Keys", "holding right Shift"],
]) {
  reg(
    8,
    i,
    "access-" + id,
    "Disable " + label + " shortcut",
    "Avoid prompts triggered by " + shortcut + " while playing.",
    "Resets other preferences for " +
      label +
      ". Keep your settings if you rely on this feature.",
    "Caution",
    "Sign out",
    "Shortcut off",
  );
}
reg(
  8,
  [12, 13],
  "dark",
  "Windows dark mode",
  "Use a darker interface for Windows and supported apps.",
  "Some apps ignore the theme or become harder to read.",
  "Choice",
  "Sign out",
  "Dark",
);
reg(
  8,
  14,
  "transparency",
  "Disable transparency",
  "Use solid backgrounds for easier reading.",
  "The desktop loses its translucent effects.",
);
reg(
  8,
  15,
  "snap",
  "Disable Snap Assist",
  "Avoid suggestions after placing a window beside a game.",
  "You will need to arrange neighboring windows yourself.",
);
group = "Privacy & suggestions";
reg(
  5,
  [0, 1],
  "diagnostics",
  "Limit Windows diagnostic data",
  "Request the lowest diagnostic level allowed by this Windows edition.",
  "Required diagnostics may still be sent. Support has less data for troubleshooting.",
  "Review",
  "Restart",
  "Minimum",
);
reg(
  5,
  [2, 3],
  "diag-loggers",
  "Reduce diagnostic logging",
  "Stop two Windows telemetry logging sessions from starting at boot.",
  "Reduces information available to troubleshoot issues.",
  "Review",
  "Restart",
);
reg(
  5,
  4,
  "ads-id",
  "Turn off the advertising ID",
  "Limit personalized ads based on this Windows account.",
  "Ads can still appear.",
);
reg(
  5,
  5,
  "usage",
  "Stop tracking app launches",
  "Limit the app usage history Windows uses for suggestions.",
  "Frequently used apps may be harder to find.",
);
reg(
  5,
  [6, 7],
  "activity",
  "Limit activity history",
  "Turn off the activity feed and publishing of activity records.",
  "Cross-device activity features may stop working.",
  "Review",
  "Restart",
);
reg(
  5,
  8,
  "copilot-pc",
  "Disable legacy Copilot for all users",
  "Apply the Windows Copilot policy across this PC.",
  "May not affect the standalone Copilot app. Other accounts lose the integrated feature.",
  "Review",
  "Restart",
);
reg(
  5,
  9,
  "copilot-user",
  "Disable legacy Copilot for this account",
  "Hide the integrated assistant where the policy is supported.",
  "Newer standalone Copilot apps may ignore this policy.",
);
reg(
  5,
  10,
  "recall",
  "Disable Recall snapshots",
  "Prevent Recall from saving screen snapshots on compatible PCs.",
  "You cannot search past screen activity. Existing snapshots may be removed by Windows.",
  "Caution",
  "Restart",
);
reg(
  5,
  11,
  "click-to-do",
  "Disable Click to Do",
  "Remove screen-based AI quick actions on supported devices.",
  "Text and image shortcuts from Click to Do become unavailable.",
  "Choice",
  "Restart",
);
reg(
  5,
  12,
  "web-search",
  "Hide web suggestions in Start",
  "Keep Windows search focused on local results.",
  "You may need to search the web separately.",
);
reg(
  5,
  13,
  "start-suggest",
  "Hide Start recommendations",
  "Reduce promotional suggestions in Start.",
  "You may miss useful recommendations.",
);
reg(
  5,
  14,
  "start-account",
  "Reduce Start account prompts",
  "Show fewer account notifications in the Start menu.",
  "Some account reminders may be less visible.",
);
reg(
  5,
  15,
  "ai-apps",
  "Block apps from using Windows AI models",
  "Limit access to system text and image generation features.",
  "Apps relying on these models may lose features.",
  "Review",
  "Restart",
  "Denied",
);
reg(
  5,
  [16, 17, 18, 19],
  "dictionary",
  "Limit typing personalization",
  "Restrict learning from typed words, handwriting and contacts.",
  "Suggestions and handwriting recognition may be less accurate.",
  "Review",
);
reg(
  5,
  20,
  "search-history",
  "Disable device search history",
  "Keep recent queries out of personalized search.",
  "You lose recent search suggestions.",
);
reg(
  5,
  [21, 22],
  "cloud-search",
  "Disable cloud search",
  "Exclude Microsoft and work account results from Windows Search.",
  "Online files and work results may be harder to find.",
);
reg(
  5,
  [23, 24, 25],
  "suggested-apps",
  "Stop suggested apps",
  "Reduce suggested apps and silent promotional installs.",
  "You may miss app recommendations.",
);
reg(
  5,
  [26, 27, 28, 29, 30, 31],
  "tips",
  "Reduce Windows tips and ads",
  "Cut down on setup suggestions, promotions and tips.",
  "New Windows features may be less discoverable.",
);
reg(
  5,
  [32, 33],
  "spotlight",
  "Hide lock screen tips",
  "Reduce promotional overlays on the lock screen.",
  "You lose Spotlight tips and information.",
);
guide(
  "block-programs",
  "Block telemetry programs",
  "The Playbook attempts to prevent three diagnostic programs from running.",
  "This can disrupt compatibility checks. Atrium leaves executable redirection untouched.",
  "5-privacy.yml",
);
guide(
  "hosts",
  "Telemetry domain block list",
  "The Playbook blocks six diagnostic domains using the hosts file.",
  "Shared endpoints may also serve troubleshooting tools. Atrium does not edit the hosts file.",
  "Update-HostsTelemetryBlocks.ps1",
);

group = "Power & performance";
reg(
  1,
  0,
  "power-throttling",
  "Disable power throttling",
  "Let background processes use more of the CPU when busy.",
  "Battery drain, temperatures and competition with games can increase.",
  "Review",
  "Restart",
);
reg(
  1,
  1,
  "usb-global",
  "Clear the old USB suspend override",
  "Return global USB power behavior to the active plan.",
  "Some USB devices may sleep again.",
  "Review",
  "Restart",
  "System default",
);
define(
  "kernel-memory",
  "Keep more system code in memory",
  "Reduce paging of some Windows components on systems with at least 8 GB of memory.",
  "Leaves less memory available for games and can worsen memory pressure.",
  [
    extra(
      "SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management",
      "DisablePagingExecutive",
      "dword",
      "1",
      "HKLM",
    ),
  ],
  "Playbook · 4-registry.yml",
  "Caution",
  "Restart",
  "Resident",
);
for (const [id, name, why, risk] of [
  [
    "usb",
    "Keep USB devices awake",
    "Avoid idle power transitions for USB devices.",
    "Connected devices can draw more power.",
  ],
  [
    "pcie",
    "Reduce PCI Express power saving",
    "Avoid power transitions on the graphics and expansion bus.",
    "Can increase idle heat and power draw.",
  ],
  [
    "processor",
    "Performance CPU limits",
    "Request full minimum and maximum CPU performance and keep cores available on AC power.",
    "Can increase heat and fan noise. Skipped on multi-chip X3D processors with more than eight cores.",
  ],
  [
    "display",
    "Keep the screen awake",
    "Avoid screen blanking while plugged in.",
    "Static images increase OLED wear. This conflicts with the five-minute OLED option.",
  ],
  [
    "standby",
    "Prevent automatic sleep",
    "Keep long downloads and unattended tasks running on AC power.",
    "The computer stays awake until you put it to sleep.",
  ],
  [
    "disk",
    "Keep disks awake",
    "Avoid spin-up delays on hard drives while plugged in.",
    "Increases energy use. SSDs may see little benefit.",
  ],
  [
    "oled",
    "Five-minute OLED timeout",
    "Turn the screen off after five idle minutes on AC and battery to reduce static image exposure.",
    "The screen may turn off while reading. This conflicts with keeping the screen awake.",
  ],
])
  define(
    "power-" + id,
    name,
    why,
    risk,
    (id === "processor"
      ? ["max", "min", "parking"]
      : id === "oled"
        ? ["display", "battery-display"]
        : [id]
    ).map((key) =>
      extra(
        "active scheme " + id,
        key,
        "power",
        id === "oled" ? "300" : id === "processor" ? "100" : "0",
        "HKLM",
      ),
    ),
    "Playbook · " +
      (id === "oled" ? "8-configure-windows.yml" : "Set-ChamberPowerPlan.ps1"),
    "Review",
    "Current plan",
    id === "oled"
      ? "5 minutes"
      : id === "processor"
        ? "100% on AC"
        : id === "usb" || id === "pcie"
          ? "Saving off on AC"
          : "Never on AC",
  );
define(
  "oled-bar",
  "Auto-hide the taskbar",
  "Reduce static elements on OLED screens.",
  "Move the pointer to the screen edge to see pinned apps.",
  [extra("Explorer", "Taskbar", "shell", "3")],
  "Playbook · Enable-OledSafety.ps1",
  "Choice",
  "Immediate",
  "Auto-hide",
);
define(
  "fast-start",
  "Disable Fast Startup",
  "Allow a fresh driver start after shutdown while retaining hibernation.",
  "Booting after shutdown can take longer.",
  [
    extra(
      "SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power",
      "HiberbootEnabled",
      "dword",
      "0",
      "HKLM",
    ),
  ],
  "Playbook · Set-ChamberPowerPlan.ps1",
  "Review",
  "Shutdown",
  "Off",
);
guide(
  "scheme",
  "Chamber power plan and hibernation",
  "The setup script creates a separate power plan and turns off hibernation on desktops.",
  "Replacing an existing plan could erase custom settings. Atrium adjusts the active plan above and keeps hibernation available.",
  "Set-ChamberPowerPlan.ps1",
);
guide(
  "boot",
  "Boot options",
  "The Playbook changes how processors keep time at startup, hides the boot animation and skips the boot menu delay.",
  "These settings can complicate recovery or choosing another operating system. Atrium leaves the boot configuration intact.",
  "2-bcd.yml",
);
guide(
  "ntfs",
  "Last-access timestamps",
  "The Playbook reduces file metadata updates on NTFS drives.",
  "Tools relying on access dates can lose information that undo cannot reconstruct.",
  "4-registry.yml",
);
reg(
  4,
  9,
  "service-timeout",
  "Shorter service shutdown",
  "Wait 1.5 seconds for services at shutdown.",
  "Services may have insufficient time to save data.",
  "Caution",
  "Restart",
  "1.5 seconds",
);
reg(
  4,
  10,
  "hung-app",
  "Earlier frozen app detection",
  "Mark apps as unresponsive after two seconds.",
  "Busy apps can look frozen when they are still working.",
  "Review",
  "Sign out",
  "2 seconds",
);
reg(
  4,
  11,
  "app-timeout",
  "Shorter app shutdown",
  "Wait two seconds for apps at sign-out.",
  "Slow apps may not finish saving.",
  "Caution",
  "Sign out",
  "2 seconds",
);
reg(
  4,
  12,
  "end-tasks",
  "Auto-close unresponsive apps",
  "Reduce shutdown prompts for stuck apps.",
  "Unsaved work may be lost. Restoring the setting cannot recover lost work.",
  "Caution",
  "Sign out",
  "Auto-close",
);
group = "Network & updates";
game(
  "network-throttle-off",
  "Remove multimedia network throttling",
  "Lift the Windows multimedia packet cap where it applies.",
  "CPU load can rise under heavy traffic. Lower ping is not guaranteed.",
  "Review",
  "Restart",
  "Uncapped",
);
reg(
  4,
  [14, 15],
  "tcp-default",
  "Clear legacy TCP delay overrides",
  "Remove two global overrides that can interfere with Windows defaults.",
  "Existing custom network tuning will change.",
  "Review",
  "Restart",
  "System default",
);
reg(
  4,
  [16, 17],
  "socket-default",
  "Reset socket buffer overrides",
  "Allow Windows to choose send and receive buffer sizes.",
  "Network behavior may change for tuned applications.",
  "Review",
  "Restart",
  "System default",
);
reg(
  5,
  37,
  "delivery",
  "Disable peer update sharing",
  "Download updates without sharing update data with other PCs.",
  "Other devices may need to download more data directly.",
  "Review",
  "Restart",
);
reg(
  4,
  22,
  "driver-search",
  "Limit automatic driver searches",
  "Reduce unwanted driver replacements where Windows honors this option.",
  "You may need to find drivers yourself. This does not block every driver update.",
  "Caution",
  "Restart",
  "Limited",
);
reg(
  4,
  23,
  "maintenance",
  "Restore automatic maintenance",
  "Remove the old setting that prevents Windows maintenance.",
  "Background maintenance may use resources when the PC is idle.",
  "Review",
  "Restart",
  "System default",
);
for (const [id, key, value, label, benefit, risk] of [
  [
    "tcp-auto",
    "autotuninglevel",
    "normal",
    "Restore TCP auto-tuning",
    "Let Windows adjust how much data it receives at once. This may help downloads on fast connections.",
    "Overrides custom network tuning. Older routers may struggle with larger transfers.",
  ],
  [
    "tcp-ecn",
    "ecncapability",
    "disabled",
    "Disable TCP congestion notifications",
    "May help connections through older network equipment that mishandles these signals.",
    "Compatible networks lose an early warning when busy. Lower ping is not guaranteed.",
  ],
]) {
  assert(pb(9).includes("netsh int tcp set global " + key + "=" + value));
  define(
    id,
    label,
    benefit,
    risk,
    [extra("TCP", key, "tcp", value, "HKLM")],
    "Playbook · 9-network.yml",
    "Review",
    "New connections",
    value === "normal" ? "Normal" : "Disabled",
  );
}
guide(
  "updates",
  "Automatic Windows updates",
  "The optional Playbook policy stops automatic updates so you can choose when to install them.",
  "Missing patches can expose the PC. Use Windows Update to schedule a restart instead.",
  "7-security.yml",
);
group = "Background apps";
reg(
  5,
  38,
  "background",
  "Limit background Store apps",
  "Reduce activity from closed Store apps.",
  "Mail, Phone Link and other apps can stop syncing or sending notifications.",
  "Review",
  "Restart",
  "Denied",
);
reg(
  5,
  39,
  "edge-start",
  "Disable Edge startup boost",
  "Avoid preloading Edge when you sign in.",
  "Edge can open more slowly and show a managed settings notice.",
  "Choice",
  "Next launch",
);
reg(
  5,
  40,
  "edge-run",
  "Close Edge background processes",
  "Reduce Edge activity after its last window closes.",
  "Extensions and notifications may stop until you reopen Edge.",
  "Review",
  "Next launch",
);
reg(
  9,
  [0, 1, 2, 3],
  "search-priority",
  "Lower search indexing priority",
  "Let other work go first while Windows builds its search index.",
  "Search results may take longer to update.",
  "Review",
  "Restart",
  "Low",
);
reg(
  9,
  [4, 5],
  "shell-priority",
  "Restore shell process priorities",
  "Remove old priority overrides for the Windows interface and app broker.",
  "Custom priorities for those processes will be lost until restored.",
  "Review",
  "Restart",
  "System default",
);
reg(
  9,
  [6, 7],
  "compat-priority",
  "Lower compatibility check priority",
  "Give foreground tasks priority over the compatibility scan.",
  "Windows compatibility checks may take longer to finish.",
  "Review",
  "Restart",
  "Low",
);
reg(
  9,
  8,
  "error-priority",
  "Lower crash reporting priority",
  "Let other work go first while Windows handles an app crash.",
  "Crash reporting can take longer.",
  "Review",
  "Restart",
  "Low",
);
guide(
  "onedrive",
  "OneDrive removal and setup",
  "The Playbook removes OneDrive and its setup startup entry.",
  "Cloud-only files can become inaccessible locally. Check sync and backups before using Installed apps to uninstall.",
  "6-debloat.yml",
);
const apps = [
  ...raw("source/playbook/Invoke-BalancedDebloat.ps1.txt").matchAll(
    /New-DebloatTarget -DisplayName '([^']+)'/g,
  ),
].map((m) => m[1]);
guide(
  "inbox",
  "Preinstalled app cleanup",
  "Use Installed apps to remove unused apps from the Playbook list. This can free storage.",
  "App data may be lost. Reinstallation can require the Store. Review each app before uninstalling.",
  "Invoke-BalancedDebloat.ps1",
  apps.slice(0, -2),
);
guide(
  "xbox-apps",
  "Xbox app cleanup",
  "The optional Xbox list removes the launcher and overlay components.",
  "Game Pass, sign-in, recording and cloud saves may stop working. Reinstallation may require the Store.",
  "Invoke-BalancedDebloat.ps1",
  apps.slice(-2),
);
group = "Services";
const services = [
  [
    "Diagnostic tracking",
    "Reduce background diagnostics",
    "Windows support will have less usage data.",
  ],
  [
    "Windows error reporting",
    "Reduce activity after application crashes",
    "You lose automatic error reports and some troubleshooting information.",
  ],
  [
    "Diagnostics collector",
    "Avoid background diagnostic collection",
    "Developer profiling tools may stop working.",
  ],
  [
    "Device management messaging",
    "Skip work or school device messages on a personal PC",
    "Workplace or school management may break.",
  ],
  [
    "Windows Insider",
    "Skip Insider preview support",
    "You may stop receiving Insider preview builds.",
  ],
  [
    "Windows Search",
    "Reduce disk usage from indexing",
    "File and Outlook searches may slow down or miss results.",
  ],
  [
    "SysMain",
    "Avoid preloading apps you rarely use",
    "Frequently used apps may load more slowly.",
  ],
  [
    "Media sharing",
    "Stop legacy media library sharing",
    "Other devices may no longer see your media.",
  ],
  [
    "Touch keyboard and handwriting",
    "Skip input components on desktops without touch",
    "Touch, pen and on-screen input can stop working.",
  ],
  [
    "Downloaded maps",
    "Prevent offline map maintenance",
    "Offline maps may become outdated or unavailable.",
  ],
  [
    "Program compatibility assistant",
    "Avoid background checks for older programs",
    "Older games may lose automatic compatibility fixes.",
  ],
  [
    "Remote Registry",
    "Limit remote registry administration",
    "Remote IT tools may stop working.",
  ],
  [
    "Telephony",
    "Avoid legacy phone support",
    "Some calling software or VPN connections may fail.",
  ],
  ["Fax", "Skip unused fax support", "Windows fax features stop working."],
  [
    "Retail demo",
    "Prevent retail demonstration features",
    "Retail demo mode will not work.",
  ],
  [
    "Xbox sign-in",
    "Avoid Xbox sign-in activity if you never use Xbox services",
    "Xbox and Game Pass sign-in can fail.",
  ],
  [
    "Xbox game saves",
    "Avoid background syncing when you don’t play Xbox games",
    "Cloud saves may fall out of date.",
  ],
  [
    "Xbox networking",
    "Stop Xbox networking support",
    "Xbox multiplayer and party chat may fail.",
  ],
  [
    "Xbox accessory management",
    "Avoid Xbox accessory background activity",
    "Controller configuration and firmware updates may fail.",
  ],
  [
    "Gaming Services",
    "Keep Game Pass services from starting if you only play outside the Microsoft Store",
    "Store and Game Pass games may stop launching.",
  ],
];
const svc = [
  ...pb(3).matchAll(
    /!service:\s+name: '([^']+)'\s+operation: change\s+startup: 4/g,
  ),
];
assert.equal(services.length, svc.length);
for (const [i, [, key]] of svc.entries()) {
  const [label, benefit, risk] = services[i];
  define(
    "service-" + key.toLowerCase().replaceAll(".", "-"),
    "Disable " + label,
    benefit + ".",
    risk,
    [extra("service", key, "service", "4", "HKLM")],
    "Playbook · 3-services.yml",
    "Caution",
    "Restart",
    "Disabled",
  );
}
group = "Scheduled tasks";
const tasks = [
  "Compatibility appraiser",
  "Program inventory",
  "Compatibility patch database",
  "Compatibility backup",
  "Experience improvement reports",
  "USB experience reports",
  "Disk diagnostic data collection",
  "Windows feedback prompts",
  "Scenario feedback prompts",
];
const scheduled = [
  ...pb(3).matchAll(/!scheduledTask:\s+path: '([^']+)'\s+operation: disable/g),
];
assert.equal(tasks.length, scheduled.length);
for (const [i, [, path]] of scheduled.entries()) {
  define(
    "task-" + path.split("\\").at(-1).toLowerCase().replaceAll(" ", "-"),
    "Disable " + tasks[i],
    [
      "Reduce scheduled app compatibility scans.",
      "Avoid inventory refreshes for installed software.",
      "Reduce scheduled searches for compatibility fixes.",
      "Avoid this scheduled application backup task.",
      "Reduce background usage reports.",
      "Limit collection of USB usage data.",
      "Reduce scheduled reports on drive behavior.",
      "Reduce Windows requests for feedback.",
      "Skip extra feedback requests after feature changes.",
    ][i],
    i < 4
      ? "Windows may miss upgrade or app compatibility issues."
      : i === 6
        ? "Less drive information is available when investigating faults."
        : "Windows will receive less information for diagnosing issues.",
    [extra("task", path, "task", "0", "HKLM")],
    "Playbook · 3-services.yml",
    "Review",
    "Next run",
    "Disabled",
  );
}
group = "Windows security";
game(
  "vbs-on",
  "Enable virtualization-based security",
  "Ask Windows to isolate sensitive system functions using virtualization.",
  "Requires compatible firmware and hardware. Some drivers or older virtual machines may conflict.",
  "Caution",
);
game(
  "memory-integrity-on",
  "Enable Memory Integrity",
  "Ask Windows to check kernel code in an isolated environment.",
  "Incompatible drivers can stop devices or Windows from starting. Check Windows Security for incompatible drivers first.",
  "Caution",
);
guide(
  "disable-vbs",
  "Disable virtualization protections",
  "The optional Playbook setting targets legacy driver compatibility.",
  "Reduces kernel protection and can prevent some competitive games from launching. Atrium keeps these protections in place.",
  "7-security.yml",
);
guide(
  "smart-app",
  "Turn off Smart App Control",
  "The Playbook option allows more unfamiliar applications to run.",
  "This removes an application safety check and can be hard to reverse. Atrium leaves it untouched.",
  "7-security.yml",
);
guide(
  "defender",
  "Restore Windows antivirus policies",
  "The Playbook removes older policy overrides intended to turn off protection.",
  "These policies can be managed or protected. Inspect protection status in Windows Security.",
  "7-security.yml",
);
guide(
  "encryption",
  "Turn off device encryption",
  "The setup option simplifies access when moving a disk between machines.",
  "Files on a lost or stolen drive may be exposed. Atrium does not decrypt disks.",
  "7-security.yml",
);
// Account for each registry operation, including the security options which
// conflict with GameOptimizer's positive protection settings at the same paths.
const referenceOnly = [
  "Debugger",
  "OneDriveSetup",
  "EnableVirtualizationBasedSecurity",
  "RequirePlatformSecurityFeatures",
  "Enabled",
  "VerifiedAndReputablePolicyState",
  "DisableAntiSpyware",
  "DisableRealtimeMonitoring",
  "DisableAntiVirus",
  "NoAutoUpdate",
  "AUOptions",
  "PreventDeviceEncryption",
];
const unmatched = [];
for (const [step, values] of Object.entries(regs)) {
  for (const field of values) {
    const matching = list
      .flatMap((d) => d.fields)
      .find((v) => keyOf(v) === keyOf(field));
    if (matching && matching.set === field.set && matching.type === field.type)
      continue;
    assert(
      ["5", "6", "7"].includes(step) && referenceOnly.includes(field.name),
      "Unmapped Playbook value " + keyOf(field),
    );
    unmatched.push(field.name);
  }
}
assert.deepEqual([...new Set(unmatched)].sort(), referenceOnly.sort());
const summary = [
  "# Atrium Windows settings",
  "",
  "Start with **Gaming & input**. Add only settings you want to try, review them together, and use **Recovery** to restore saved values. Test one group at a time so you can tell what helped. The app does not measure FPS gains.",
  "",
  "A **Caution** entry requires an extra confirmation. **Admin** applies across accounts. **Guide only** entries have no Apply button. Restoring settings cannot recover lost work or data removed by Windows.",
  "",
  "The catalog combines [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) and [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) by ChamberTechFPS. Each entry identifies the source of its settings. Availability varies with Windows, drivers and permissions.",
];
for (const category of new Set(list.map((x) => x.category))) {
  summary.push(
    "",
    "## " + category,
    "",
    "| Setting | Benefit | Risk or limitation | Scope and timing | Source |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const d of list.filter((x) => x.category === category)) {
    const scope =
      d.impact === "Guide"
        ? "Guide only"
        : (d.admin ? "Admin" : "Your account") + " · " + d.when;
    const label = d.name + (d.impact === "Caution" ? " **△ Caution**" : "");
    summary.push(
      "| " + [label, d.why, d.risk, scope, d.source].join(" | ") + " |",
    );
  }
  for (const d of list.filter(
    (x) => x.category === category && x.details?.length,
  )) {
    summary.push(
      "",
      "### " + d.name,
      "",
      ...d.details.map((name) => "- " + name),
    );
  }
}
for (const [file, data] of [
  ["src/windows.json", JSON.stringify(list, null, 2) + "\n"],
  ["WINDOWS.md", summary.join("\n") + "\n"],
]) {
  if (process.argv.includes("--check"))
    assert.equal(
      raw(file),
      data,
      "Regenerate " + file + " with node tools/windows.mjs",
    );
  else writeFileSync(new URL("../" + file, import.meta.url), data);
}
console.log(
  list.length,
  "entries",
  list.filter((x) => x.fields.length).length,
  "controls",
  list.filter((x) => x.admin).length,
  "machine-wide",
);
