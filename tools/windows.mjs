// Regenerate the Windows option list from the two pinned, inert source snapshots.
// No script, registry target or command supplied by a profile is executable.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { byEvidence, countEvidence, evidenceLevels } from "../src/evidence.mjs";
import { evidence } from "./windows-evidence.mjs";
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
      "Blocks Game Bar recording for every account on this PC.",
      "Can stop Game Bar from opening at all. Leave it off on Ryzen 9 X3D, which needs Game Bar to pick the right cores.",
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
  "Puts the game first and holds back Windows Update while you play.",
  "Background work such as video encoding can slow down while a game runs.",
  "Choice",
  "Next game",
);
reg(
  4,
  28,
  "auto-game-mode",
  "Automatic Game Mode detection",
  "Lets Windows turn Game Mode on by itself when it recognizes a game.",
  "Nothing to lose, but Windows Game Mode is the switch that matters.",
  "Choice",
  "Next game",
  "On",
);
define(
  "windowed-games",
  "Windowed game optimizations",
  "Lowers input delay in DirectX 10 and 11 games that run in a window or borderless.",
  "Can cause screen tearing when V-Sync is off, and a few older games misbehave.",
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
  "Lets the graphics card manage its own work queue.",
  "Uses some extra video memory. With 8 GB or less, turn it off if games stutter.",
);
game(
  "game-priority",
  "Game scheduling priority",
  "Raises the CPU priority of games that register with the Windows multimedia scheduler.",
  "Voice chat, music and streaming can stutter when a registered game takes the lead.",
  "Review",
  "Restart",
  "Game priority",
);
game(
  "foreground-boost",
  "Foreground CPU boost",
  "Gives the window you are using longer turns on the CPU, as Windows already does.",
  "Costs an admin prompt and a restart for no change from the Windows default.",
  "Review",
  "Restart",
  "Foreground boost",
);
game(
  "mouse-accel-off",
  "Disable mouse acceleration",
  "Pointer distance depends only on how far you move the mouse, not how fast.",
  "The desktop pointer feels different until you get used to it.",
  "Review",
  "Sign out",
  "Off",
);
game(
  "game-capture-off",
  "Disable Game Bar recording",
  "Turns off Game Bar recording for your account.",
  "You can no longer save clips with Game Bar.",
  "Review",
  "Next game",
  "Off",
);
reg(
  4,
  27,
  "controller-bar",
  "Disable the Game Bar controller shortcut",
  "Stops the Xbox button on a controller from opening Game Bar during a game.",
  "You open Game Bar with Win + G instead.",
);
group = "Desktop & input";
game(
  "menu-delay-off",
  "Instant menus",
  "Opens submenus as soon as you point at them.",
  "Passing over a menu can open it by accident.",
  "Choice",
  "Sign out",
  "No delay",
);
reg(
  4,
  21,
  "min-animate",
  "Reduce window animations",
  "Skips the animation when you minimize or restore a window.",
  "Windows appear and vanish more abruptly.",
  "Choice",
  "Sign out",
  "Reduced",
);
reg(
  4,
  [18, 19],
  "visual-effects",
  "Simplify Windows effects",
  "Turns off most desktop animations, fades and shadows in one step.",
  "Also turns off underlined shortcut letters and activating windows by hovering, if you use them.",
  "Review",
  "Sign out",
  "Performance",
);
reg(
  8,
  0,
  "taskbar-left",
  "Align taskbar to the left",
  "Moves Start and your pinned apps to the left edge.",
  "Icons move away from where you are used to.",
  "Choice",
  "Sign out",
  "Left",
);
for (const [index, id, label, why, risk] of [
  [
    1,
    "view",
    "Task View",
    "Removes the Task View button to make room for other icons.",
    "Win + Tab still opens it.",
  ],
  [
    2,
    "search",
    "Search",
    "Removes the search box to make room for other icons.",
    "You press the Windows key and type to search instead.",
  ],
  [
    3,
    "widgets",
    "Widgets",
    "Removes the Widgets button from the taskbar.",
    "Weather and news no longer show on the taskbar.",
  ],
  [
    4,
    "chat",
    "Chat",
    "Removes the old Chat button from the taskbar.",
    "No known downside.",
  ],
  [
    16,
    "copilot",
    "Copilot",
    "Removes the older Copilot button from the taskbar.",
    "Does not remove the Copilot app.",
  ],
]) {
  reg(
    8,
    index,
    "hide-" + id,
    "Hide " + label + " on the taskbar",
    why,
    risk,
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
  "Shows whether a file is really a document or a program.",
  "Renaming a file can change its type by accident.",
  "Choice",
  "Sign out",
  "Visible",
);
reg(
  8,
  6,
  "hidden",
  "Show hidden files",
  "Shows hidden folders such as AppData, where many games keep their settings.",
  "You also see files that Windows hides to prevent accidental edits.",
  "Choice",
  "Sign out",
  "Visible",
);
reg(
  8,
  7,
  "this-pc",
  "Open Explorer at This PC",
  "Opens File Explorer on your drives instead of Home.",
  "Recent files take one more click.",
  "Choice",
  "Sign out",
  "This PC",
);
define(
  "classic-menu",
  "Classic right-click menu",
  "Brings back the full right-click menu without the extra click.",
  "Some newer app entries disappear, and a Windows update can undo it.",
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
  "Goes straight to the sign-in prompt.",
  "Applies to every account. You still have to sign in.",
  "Review",
  "Restart",
  "Skipped",
);
for (const [i, id, label, shortcut] of [
  [9, "sticky", "Sticky Keys", "press Shift five times"],
  [10, "toggle", "Toggle Keys", "hold Num Lock"],
  [11, "filter", "Filter Keys", "hold the right Shift key"],
]) {
  reg(
    8,
    i,
    "access-" + id,
    "Disable " + label + " shortcut",
    "Stops the " + label + " prompt when you " + shortcut + ".",
    "Also turns " +
      label +
      " off and resets its options. Skip this if you use it.",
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
  "Uses dark colors in Windows and in apps that support them.",
  "A few apps ignore it or get harder to read.",
  "Choice",
  "Sign out",
  "Dark",
);
reg(
  8,
  14,
  "transparency",
  "Disable transparency",
  "Replaces see-through backgrounds with solid ones.",
  "The desktop loses its glass look.",
);
reg(
  8,
  15,
  "snap",
  "Disable Snap Assist",
  "Stops Windows from suggesting a second window after you snap one.",
  "You place the neighboring window yourself.",
);
group = "Privacy & suggestions";
reg(
  5,
  [0, 1],
  "diagnostics",
  "Limit Windows diagnostic data",
  "Sends Microsoft the least diagnostic data your edition allows.",
  "Windows settings will say that your organization manages this option.",
  "Review",
  "Restart",
  "Minimum",
);
reg(
  5,
  [2, 3],
  "diag-loggers",
  "Reduce diagnostic logging",
  "Stops two Windows diagnostic logs from starting with the PC.",
  "Less information is available when you troubleshoot a problem.",
  "Review",
  "Restart",
);
reg(
  5,
  4,
  "ads-id",
  "Turn off the advertising ID",
  "Stops apps from using your advertising ID to personalize ads.",
  "You still see ads, only less tailored ones.",
);
reg(
  5,
  5,
  "usage",
  "Stop tracking app launches",
  "Stops Windows from tracking which apps you open.",
  "Start can no longer show your most used apps.",
);
reg(
  5,
  [6, 7],
  "activity",
  "Limit activity history",
  "Stops Windows from saving and uploading a history of what you do.",
  "Applies to every account and can stop features that link your devices.",
  "Review",
  "Restart",
);
reg(
  5,
  8,
  "copilot-pc",
  "Disable legacy Copilot for all users",
  "Applies the old policy that turned off Copilot in Windows.",
  "Does not affect the Copilot app. Uninstall that in Settings > Apps.",
  "Review",
  "Restart",
);
reg(
  5,
  9,
  "copilot-user",
  "Disable legacy Copilot for this account",
  "Applies the old policy that turned off Copilot for your account.",
  "Does not affect the Copilot app. Uninstall that in Settings > Apps.",
);
reg(
  5,
  10,
  "recall",
  "Disable Recall snapshots",
  "Stops Recall from saving pictures of your screen on Copilot+ PCs.",
  "Deletes the snapshots you already have, and undo cannot bring them back.",
  "Caution",
  "Restart",
);
reg(
  5,
  11,
  "click-to-do",
  "Disable Click to Do",
  "Turns off the AI actions for text and images on your screen.",
  "Every account on this PC loses Click to Do.",
  "Choice",
  "Restart",
);
reg(
  5,
  12,
  "web-search",
  "Hide web suggestions in Start",
  "Keeps web results out of Start search.",
  "File Explorer also stops suggesting your earlier searches.",
);
reg(
  5,
  13,
  "start-suggest",
  "Hide Start recommendations",
  "Hides tips and app promotions in Start.",
  "New apps and recent files can still appear there.",
);
reg(
  5,
  14,
  "start-account",
  "Reduce Start account prompts",
  "Hides account reminders in the Start menu.",
  "You can miss a reminder about backup or account security.",
);
reg(
  5,
  15,
  "ai-apps",
  "Block apps from using Windows AI models",
  "Stops apps from using the AI models built into Windows.",
  "Text and image features that need those models stop working for every account.",
  "Review",
  "Restart",
  "Denied",
);
reg(
  5,
  [16, 17, 18, 19],
  "dictionary",
  "Limit typing personalization",
  "Stops Windows from learning from your typing, handwriting and contacts.",
  "Word suggestions and handwriting recognition get less accurate.",
  "Review",
);
reg(
  5,
  20,
  "search-history",
  "Disable device search history",
  "Stops Windows from keeping your recent searches on this device.",
  "Earlier searches no longer appear as suggestions.",
);
reg(
  5,
  [21, 22],
  "cloud-search",
  "Disable cloud search",
  "Keeps OneDrive, Outlook and work results out of Windows search.",
  "You look for online files in their own app instead.",
);
reg(
  5,
  [23, 24, 25],
  "suggested-apps",
  "Stop suggested apps",
  "Stops Windows from suggesting apps and installing promoted ones.",
  "You no longer get app recommendations.",
);
reg(
  5,
  [26, 27, 28, 29, 30, 31],
  "tips",
  "Reduce Windows tips and ads",
  "Turns off tips, setup reminders and promotions across Windows.",
  "You hear less about new Windows features.",
);
reg(
  5,
  [32, 33],
  "spotlight",
  "Hide lock screen tips",
  "Removes tips and promotions from the lock screen.",
  "The facts about Spotlight pictures go too.",
);
guide(
  "block-programs",
  "Block telemetry programs",
  "The Playbook stops three diagnostic programs from starting.",
  "Can break compatibility checks before a Windows upgrade. Atrium does not do this.",
  "5-privacy.yml",
);
guide(
  "hosts",
  "Telemetry domain block list",
  "The Playbook blocks six diagnostic addresses in the hosts file.",
  "Can break tools that share those addresses. Atrium does not edit the hosts file.",
  "Update-HostsTelemetryBlocks.ps1",
);

group = "Power & performance";
reg(
  1,
  0,
  "power-throttling",
  "Disable power throttling",
  "Stops Windows from slowing down background apps to save power.",
  "Background apps then compete with your game, and laptops run hotter and empty faster.",
  "Caution",
  "Restart",
);
reg(
  1,
  1,
  "usb-global",
  "Clear the old USB suspend override",
  "Removes an old override that stops USB devices from sleeping.",
  "Idle USB devices can sleep again, which is the Windows default.",
  "Review",
  "Restart",
  "System default",
);
define(
  "kernel-memory",
  "Keep more system code in memory",
  "Keeps Windows drivers and system code in memory instead of the page file.",
  "Leaves less memory for games, which can cause stutter when memory runs low.",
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
for (const [id, name, why, risk, impact = "Review"] of [
  [
    "usb",
    "Keep USB devices awake",
    "Keeps idle USB devices awake while the PC runs on AC power.",
    "Uses a little more power. Microsoft advises against it as a general setting.",
  ],
  [
    "pcie",
    "Reduce PCI Express power saving",
    "Keeps the links to the graphics card, SSD and capture card fully awake on AC power.",
    "Uses more power and adds heat when the PC is idle.",
  ],
  [
    "processor",
    "Performance CPU limits",
    "Holds the processor at full clock speed and stops cores from parking on AC power.",
    "Adds heat, power use and fan noise, even when the PC is idle.",
    "Caution",
  ],
  [
    "display",
    "Keep the screen awake",
    "Keeps the screen on while the PC runs on AC power.",
    "A still picture can burn in on OLED. Replaces the five-minute OLED timeout.",
  ],
  [
    "standby",
    "Prevent automatic sleep",
    "Stops the PC from going to sleep by itself on AC power.",
    "It keeps using power until you put it to sleep.",
  ],
  [
    "disk",
    "Keep disks awake",
    "Keeps hard drives spinning on AC power.",
    "Hard drives use more power and make more noise.",
  ],
  [
    "oled",
    "Five-minute OLED timeout",
    "Turns the screen off after five idle minutes.",
    "The screen can go dark while you read or watch. Replaces Keep the screen awake.",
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
    impact,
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
  "Hides the taskbar until you move the pointer to the edge.",
  "Reaching a pinned app takes a moment longer.",
  [extra("Explorer", "Taskbar", "shell", "3")],
  "Playbook · Enable-OledSafety.ps1",
  "Choice",
  "Immediate",
  "Auto-hide",
);
define(
  "fast-start",
  "Disable Fast Startup",
  "Makes Shut down a full shutdown, so Windows and drivers start fresh next time.",
  "Starting the PC takes longer.",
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
  "The setup script creates its own power plan and turns off hibernation on desktops.",
  "Replacing your plan can erase custom settings. Atrium changes single values in the plan you use and keeps hibernation.",
  "Set-ChamberPowerPlan.ps1",
);
guide(
  "boot",
  "Boot options",
  "The Playbook changes how Windows keeps time, hides the boot animation and skips the boot menu delay.",
  "Can make recovery or starting another system harder. Atrium never edits boot settings.",
  "2-bcd.yml",
);
guide(
  "ntfs",
  "Last-access timestamps",
  "The Playbook stops Windows from noting when a file was last opened.",
  "Backup and cleanup tools can rely on those dates, and undo cannot bring them back.",
  "4-registry.yml",
);
reg(
  4,
  9,
  "service-timeout",
  "Shorter service shutdown",
  "Gives services only 1.5 seconds to stop when Windows shuts down.",
  "A service that is still saving, such as a database or sync tool, can lose data.",
  "Caution",
  "Restart",
  "1.5 seconds",
);
reg(
  4,
  10,
  "hung-app",
  "Earlier frozen app detection",
  "Marks an app as not responding after two seconds instead of five.",
  "A game that pauses to load can look frozen and tempt you to close it.",
  "Review",
  "Sign out",
  "2 seconds",
);
reg(
  4,
  11,
  "app-timeout",
  "Shorter app shutdown",
  "Gives apps only two seconds to close when you sign out.",
  "An app that is still saving can lose your work.",
  "Caution",
  "Sign out",
  "2 seconds",
);
reg(
  4,
  12,
  "end-tasks",
  "Auto-close unresponsive apps",
  "Closes apps that block a shutdown without asking you first.",
  "Unsaved work is gone for good, and undo cannot bring it back.",
  "Caution",
  "Sign out",
  "Auto-close",
);
group = "Network & updates";
game(
  "network-throttle-off",
  "Remove multimedia network throttling",
  "Lifts a cap on network packets that Windows applies while sound or video plays.",
  "An independent test found that network drivers held up the processor longer without the cap.",
  "Caution",
  "Restart",
  "Uncapped",
);
reg(
  4,
  [14, 15],
  "tcp-default",
  "Clear legacy TCP delay overrides",
  "Removes two old TCP settings that other tweaking tools add.",
  "Custom network tuning is gone until you undo this.",
  "Review",
  "Restart",
  "System default",
);
reg(
  4,
  [16, 17],
  "socket-default",
  "Reset socket buffer overrides",
  "Removes old network buffer sizes that other tweaking tools add.",
  "Custom network tuning is gone until you undo this.",
  "Review",
  "Restart",
  "System default",
);
reg(
  5,
  37,
  "delivery",
  "Disable peer update sharing",
  "Stops this PC from sharing Windows updates with other PCs.",
  "Other PCs at home download every update themselves.",
  "Review",
  "Restart",
);
reg(
  4,
  22,
  "driver-search",
  "Limit automatic driver searches",
  "Asks Windows Update not to look for device drivers.",
  "New devices may not work until you install a driver yourself, and Windows does not always honor this.",
  "Caution",
  "Restart",
  "Limited",
);
reg(
  4,
  23,
  "maintenance",
  "Restore automatic maintenance",
  "Removes an override that stops Windows from running its own upkeep.",
  "Upkeep can use the disk while the PC is idle.",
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
    "Lets Windows size its download buffer to your connection.",
    "Custom network tuning is gone until you undo this.",
  ],
  [
    "tcp-ecn",
    "ecncapability",
    "disabled",
    "Disable TCP congestion notifications",
    "Stops Windows from using early congestion signals from routers.",
    "If it was on, Windows loses an early warning on busy networks.",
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
// The Playbook sets NoAutoUpdate to 1, which stops Windows from looking for updates at all and makes
// it ignore the "notify" option next to it. With 0, Windows keeps looking and tells you.
define(
  "updates",
  "Install Windows updates yourself",
  "Windows tells you about updates instead of downloading and installing them.",
  "You miss security fixes until you install them yourself, and Settings says your organization manages updates.",
  [{ ...regs[7][7], set: "0" }, regs[7][8]],
  "Playbook · " + task(7).slice(0, -4),
  "Caution",
  "Restart",
  "Notify only",
);
group = "Background apps";
reg(
  5,
  38,
  "background",
  "Limit background Store apps",
  "Stops Store apps from running in the background.",
  "Mail, Phone Link and similar apps can stop syncing and sending notifications.",
  "Caution",
  "Restart",
  "Denied",
);
reg(
  5,
  39,
  "edge-start",
  "Disable Edge startup boost",
  "Stops Edge from loading itself when you sign in.",
  "The first Edge window opens more slowly, and Edge says your organization manages it.",
  "Choice",
  "Next launch",
);
reg(
  5,
  40,
  "edge-run",
  "Close Edge background processes",
  "Closes Edge completely when you close its last window.",
  "Edge extensions and website notifications stop until you open it again.",
  "Review",
  "Next launch",
);
reg(
  9,
  [0, 1, 2, 3],
  "search-priority",
  "Lower search indexing priority",
  "Runs search indexing at the lowest priority.",
  "New files take longer to show up in search.",
  "Review",
  "Restart",
  "Low",
);
reg(
  9,
  [4, 5],
  "shell-priority",
  "Restore shell process priorities",
  "Removes priority overrides that other tools put on parts of the Windows desktop.",
  "Custom priorities are gone until you undo this.",
  "Review",
  "Restart",
  "System default",
);
reg(
  9,
  [6, 7],
  "compat-priority",
  "Lower compatibility check priority",
  "Runs the Windows compatibility scan at the lowest priority.",
  "The scan takes longer to finish.",
  "Review",
  "Restart",
  "Low",
);
reg(
  9,
  8,
  "error-priority",
  "Lower crash reporting priority",
  "Runs crash reporting at the lowest priority.",
  "Crash reports take longer to finish.",
  "Review",
  "Restart",
  "Low",
);
guide(
  "onedrive",
  "OneDrive removal and setup",
  "The Playbook removes OneDrive and its startup entry.",
  "Files that exist only in the cloud disappear from this PC. Check that everything has synced, then uninstall it in Settings > Apps > Installed apps.",
  "6-debloat.yml",
);
const apps = [
  ...raw("source/playbook/Invoke-BalancedDebloat.ps1.txt").matchAll(
    /New-DebloatTarget -DisplayName '([^']+)' -AppxNames @\(([^)]+)\)/g,
  ),
].map(([, name, packages]) => ({
  id: name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, ""),
  name,
  packages: [...packages.matchAll(/'([^']+)'/g)].map((m) => m[1]),
}));
// The names reach the Windows package manager, so none may be a pattern.
assert(
  apps.length === 22 &&
    apps.every(
      ({ packages }) =>
        packages.length && packages.every((name) => /^[\w.]+$/.test(name)),
    ),
);
guide(
  "inbox",
  "Preinstalled app cleanup",
  "Uninstall preinstalled apps you never use in Settings > Apps > Installed apps.",
  "An app’s data goes with it, and some apps only come back through the Microsoft Store.",
  "Invoke-BalancedDebloat.ps1",
  apps.slice(0, -2).map((app) => app.name),
);
guide(
  "xbox-apps",
  "Xbox app cleanup",
  "The optional Xbox list removes the Xbox app and Game Bar.",
  "Breaks Game Pass, sign-in and cloud saves. Ryzen 9 X3D processors need Game Bar to pick the right cores.",
  "Invoke-BalancedDebloat.ps1",
  apps.slice(-2).map((app) => app.name),
);
group = "Services";
// Caution marks services that something on a home PC can depend on.
const services = [
  [
    "diagnostic tracking",
    "Stops the service that collects and sends diagnostic data.",
    "Microsoft gets less to work with when you report a problem.",
    "Review",
  ],
  [
    "Windows error reporting",
    "Stops Windows from collecting details when an app crashes.",
    "You lose the crash details that help find out why a game keeps crashing.",
    "Caution",
  ],
  [
    "diagnostics collector",
    "Stops a collector that developer tools such as Visual Studio use.",
    "Profiling in Visual Studio stops working.",
    "Caution",
  ],
  [
    "device management messages",
    "Stops the service that receives messages from a company or school.",
    "Breaks management on a work or school PC.",
    "Caution",
  ],
  [
    "Windows Insider service",
    "Stops the service that delivers Insider preview builds.",
    "You stop getting Insider builds.",
    "Review",
  ],
  [
    "Windows Search",
    "Stops Windows from indexing your files.",
    "Searching in Start, File Explorer and Outlook gets slow and can miss files.",
    "Caution",
  ],
  [
    "SysMain",
    "Stops Windows from preloading the apps you use most.",
    "Apps and games can take longer to start, most of all from a hard drive.",
    "Caution",
  ],
  [
    "media sharing",
    "Stops Windows Media Player from sharing your library.",
    "TVs and other devices can no longer play media from this PC that way.",
    "Review",
  ],
  [
    "touch keyboard and handwriting",
    "Stops the service behind the touch keyboard and pen input.",
    "Breaks Japanese, Chinese and Korean typing, the emoji panel, clipboard history and voice typing.",
    "Caution",
  ],
  [
    "downloaded maps",
    "Stops Windows from managing offline maps.",
    "Apps can no longer use downloaded maps.",
    "Review",
  ],
  [
    "program compatibility assistant",
    "Stops Windows from watching for older programs that have problems.",
    "Older games lose automatic compatibility fixes.",
    "Caution",
  ],
  [
    "Remote Registry",
    "Blocks remote access to the registry of this PC.",
    "Remote support tools used at work may need it.",
    "Review",
  ],
  [
    "telephony",
    "Stops support for phone and modem software.",
    "VPN connections and calling apps can fail.",
    "Caution",
  ],
  [
    "fax",
    "Stops the Windows fax service.",
    "Windows can no longer send or receive faxes.",
    "Review",
  ],
  [
    "retail demo",
    "Stops the service that runs the demo on display PCs in shops.",
    "No known downside at home.",
    "Review",
  ],
  [
    "Xbox sign-in",
    "Stops the service that signs you in to Xbox.",
    "Game Pass and Microsoft Store games can no longer sign in.",
    "Caution",
  ],
  [
    "Xbox game saves",
    "Stops Xbox cloud saves.",
    "Progress no longer syncs, so another PC or a reinstall can lose it.",
    "Caution",
  ],
  [
    "Xbox networking",
    "Stops the Xbox networking service.",
    "Party chat and multiplayer in Xbox games can fail.",
    "Caution",
  ],
  [
    "Xbox accessory management",
    "Stops the service that manages Xbox accessories.",
    "Xbox controllers can lose their settings, updates and some features.",
    "Caution",
  ],
  [
    "Gaming Services",
    "Stops the service that installs and starts Game Pass games.",
    "Game Pass games and many Microsoft Store games will not start.",
    "Caution",
  ],
];
const svc = [
  ...pb(3).matchAll(
    /!service:\s+name: '([^']+)'\s+operation: change\s+startup: 4/g,
  ),
];
assert.equal(services.length, svc.length);
for (const [i, [, key]] of svc.entries()) {
  const [label, why, risk, impact] = services[i];
  define(
    "service-" + key.toLowerCase().replaceAll(".", "-"),
    "Disable " + label,
    why,
    risk,
    [extra("service", key, "service", "4", "HKLM")],
    "Playbook · 3-services.yml",
    impact,
    "Restart",
    "Disabled",
  );
}
group = "Scheduled tasks";
const tasks = [
  [
    "compatibility appraiser",
    "Stops the scan that checks whether your apps are ready for the next Windows version.",
    "Windows Update may not warn you about an app that will break.",
  ],
  [
    "program inventory",
    "Stops Windows from listing your installed programs for Microsoft.",
    "Compatibility checks have less to work with.",
  ],
  [
    "compatibility patch database",
    "Stops Windows from updating its list of fixes for older programs.",
    "An older game can miss a compatibility fix.",
  ],
  [
    "app list backup",
    "Stops Windows from noting your desktop apps for Windows Backup.",
    "Windows Backup may not remember your apps when you move to a new PC.",
  ],
  [
    "experience improvement reports",
    "Stops usage reports from PCs that joined the improvement program.",
    "Microsoft gets less data. Nothing on this PC changes.",
  ],
  [
    "USB experience reports",
    "Stops reports about the USB devices you connect.",
    "Microsoft gets less data. Nothing on this PC changes.",
  ],
  [
    "disk diagnostic data collection",
    "Stops reports about your drives.",
    "Microsoft gets less data. A separate task warns you about a failing drive.",
  ],
  [
    "Windows feedback prompts",
    "Stops Windows from asking for your feedback.",
    "You open Feedback Hub yourself when you want to report something.",
  ],
  [
    "scenario feedback prompts",
    "Stops feedback questions about features you just used.",
    "You open Feedback Hub yourself when you want to report something.",
  ],
];
const scheduled = [
  ...pb(3).matchAll(/!scheduledTask:\s+path: '([^']+)'\s+operation: disable/g),
];
assert.equal(tasks.length, scheduled.length);
for (const [i, [, path]] of scheduled.entries()) {
  const [label, why, risk] = tasks[i];
  define(
    "task-" + path.split("\\").at(-1).toLowerCase().replaceAll(" ", "-"),
    "Disable " + label,
    why,
    risk,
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
  "Isolates sensitive parts of Windows from the rest of the system.",
  "Can lower frame rates by a few percent, and older virtual machine software may stop working.",
  "Caution",
);
game(
  "memory-integrity-on",
  "Enable Memory Integrity",
  "Stops untrusted code from running in the Windows kernel.",
  "One test of 15 games measured 2% to 5% lower average frame rates with it on. An incompatible driver can stop a device or Windows from starting.",
  "Caution",
);
guide(
  "disable-vbs",
  "Disable virtualization protections",
  "Turning off Memory Integrity can raise frame rates in exchange for weaker protection.",
  "Some anti-cheats refuse to run without it, and harmful drivers get in more easily. Atrium will not turn it off. The switch is in Windows Security > Device security > Core isolation.",
  "7-security.yml",
);
guide(
  "smart-app",
  "Turn off Smart App Control",
  "The Playbook can turn off Smart App Control, which blocks unknown programs.",
  "You lose a safety check, and without recent Windows updates you need a reset to turn it back on. Atrium leaves it alone.",
  "7-security.yml",
);
guide(
  "defender",
  "Restore Windows antivirus policies",
  "The Playbook removes old policies that turn Microsoft Defender off.",
  "Your organization or another security product may have set them. Check your protection in Windows Security first.",
  "7-security.yml",
);
guide(
  "encryption",
  "Turn off device encryption",
  "The setup option turns off device encryption, which makes it easier to move a drive to another PC.",
  "Anyone who finds or steals the drive can read your files. Atrium does not decrypt drives.",
  "7-security.yml",
);
assert.deepEqual(
  Object.keys(evidence).sort(),
  list.map((d) => d.id).sort(),
  "Every entry needs exactly one line in tools/windows-evidence.mjs",
);
for (const entry of list) {
  const [level, note, source] = evidence[entry.id];
  assert(
    evidenceLevels.some(({ id }) => id === level),
    entry.id,
  );
  Object.assign(entry, {
    evidence: level,
    evidenceNote: note,
    evidenceSource: source,
  });
}
// Account for each registry operation, including the security options which
// conflict with GameOptimizer's positive protection settings at the same paths and the update
// policy that Atrium sets to "keep looking".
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
  "PreventDeviceEncryption",
  "NoAutoUpdate",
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
const controls = list.filter((d) => d.fields.length);
const summary = [
  "# Atrium Windows settings",
  "",
  "Most Windows tweaks do not make games faster. Every entry says how much is known about it:",
  "",
  ...countEvidence(controls).map(
    ({ label, count }, i) =>
      `- **${label}** (${count} of ${controls.length} controls): ${evidenceLevels[i].detail}`,
  ),
  "",
  "**Caution** marks an entry that can break something you use, lose data or make games run worse. It needs an extra confirmation. Presets never pick a Caution or unproven entry, but you can still choose one yourself.",
  "",
  "**Admin** applies to every account. **Guide only** entries have no Apply button. Change one group at a time and run the benchmark before and after, so you can tell what helped. Recovery puts saved values back, but it cannot restore lost work or data that Windows removed.",
  "",
  "The catalog combines [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) and [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) by ChamberTechFPS. Each entry names the project its values come from. Availability varies with Windows, drivers and permissions.",
];
const evidenceCell = ({ evidence: id, evidenceNote, evidenceSource }) => {
  const { label } = evidenceLevels.find((level) => level.id === id);
  // Parentheses in a link target end the Markdown link early.
  const url = evidenceSource?.replaceAll("(", "%28").replaceAll(")", "%29");
  return `**${label}.** ${evidenceNote}${url ? ` [Source](${url})` : ""}`;
};
for (const category of new Set(list.map((x) => x.category))) {
  summary.push(
    "",
    "## " + category,
    "",
    "| Setting | Evidence | What it does | Trade-off | Scope and timing | From |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const d of list
    .filter((x) => x.category === category)
    .sort(byEvidence)) {
    const scope =
      d.impact === "Guide"
        ? "Guide only"
        : (d.admin ? "Admin" : "Your account") + " · " + d.when;
    const label = d.name + (d.impact === "Caution" ? " **△ Caution**" : "");
    summary.push(
      "| " +
        [label, evidenceCell(d), d.why, d.risk, scope, d.source].join(" | ") +
        " |",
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
  ["src/apps.json", JSON.stringify(apps, null, 2) + "\n"],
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
