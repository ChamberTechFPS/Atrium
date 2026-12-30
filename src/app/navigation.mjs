// @ts-check
// Every place in the app that the sidebar, search or another page can open.

/** @typedef {import("./types").Destination} Destination */
/** @typedef {import("./types").PageId} PageId */

/**
 * The sidebar, in order: the rooms, the tools, then the rest. `apart` leaves space above a page.
 * @type {{ id: PageId, name: string, apart?: true }[]}
 */
export const pages = [
  { id: "home", name: "Home" },
  { id: "playbook", name: "Playbook" },
  { id: "games", name: "Games" },
  { id: "windows", name: "Windows" },
  { id: "replay", name: "Replay" },
  { id: "benchmark", name: "Benchmark", apart: true },
  { id: "match", name: "Match Ready" },
  { id: "monitor", name: "Monitor" },
  { id: "history", name: "History" },
  { id: "support", name: "Support", apart: true },
  { id: "settings", name: "Settings" },
];

/**
 * Shortcuts into the one list of Windows settings. A setting can appear under several topics.
 * @type {{ id: string, name: string, categories?: string[], settings?: string[] }[]}
 */
export const topics = [
  {
    id: "cpu",
    name: "CPU & power",
    settings: [
      "power-throttling",
      "power-processor",
      "power-pcie",
      "power-usb",
      "power-standby",
      "power-display",
      "power-oled",
      "foreground-boost",
      "scheme",
      "fast-start",
      "game-priority",
      "game-mode-on",
      "auto-game-mode",
      "usb-global",
    ],
  },
  {
    id: "graphics",
    name: "Graphics",
    settings: [
      "gpu-scheduling",
      "windowed-games",
      "game-mode-on",
      "auto-game-mode",
      "power-display",
      "power-oled",
      "game-capture-off",
      "capture-policy",
      "oled-bar",
      "driver-search",
    ],
  },
  {
    id: "storage",
    name: "Memory & storage",
    settings: [
      "kernel-memory",
      "ntfs",
      "power-disk",
      "service-sysmain",
      "service-wsearch",
      "boot",
      "task-microsoft-windows-diskdiagnosticdatacollector",
      "fast-start",
    ],
  },
  {
    id: "network",
    name: "Network & updates",
    categories: ["Network & updates"],
  },
  {
    id: "input",
    name: "Input & latency",
    settings: [
      "mouse-accel-off",
      "controller-bar",
      "power-usb",
      "usb-global",
      "access-sticky",
      "access-toggle",
      "access-filter",
      "game-priority",
      "foreground-boost",
      "service-xboxgipsvc",
      "service-tabletinputservice",
    ],
  },
  {
    id: "services",
    name: "Services & startup",
    categories: ["Services", "Scheduled tasks", "Background apps"],
    settings: ["service-timeout", "app-timeout", "hung-app", "end-tasks"],
  },
  {
    id: "privacy",
    name: "Privacy",
    categories: ["Privacy & suggestions", "Windows security"],
  },
  {
    id: "personalization",
    name: "Personalization",
    categories: ["Desktop & input"],
  },
];

/** @param {(typeof topics)[number]} topic @param {{ id: string, category?: string }} row */
export const inTopic = (topic, row) =>
  !!topic.settings?.includes(row.id) ||
  !!topic.categories?.includes(row.category ?? "");

/** @type {Destination[]} */
export const destinations = [
  { name: "Home", aliases: ["Dashboard"], open: { page: "home" } },
  {
    name: "PC check-up",
    parent: "Home",
    aliases: [
      "Checkup",
      "Refresh rate",
      "XMP",
      "EXPO",
      "Memory speed",
      "Graphics driver",
    ],
    open: { page: "home", section: "checkup" },
  },
  { name: "Changed back", parent: "Home", open: { page: "home" } },
  {
    name: "Playbook",
    aliases: [
      "Set up Windows",
      "Debloat",
      "Remove preinstalled apps",
      "Install a browser",
      "ISO",
      "USB installer",
    ],
    open: { page: "playbook" },
  },
  {
    name: "Games",
    aliases: ["Game settings", "Library folders"],
    open: { page: "games" },
  },
  {
    name: "Windows",
    aliases: ["PC settings", "Windows settings", "Tweaks"],
    open: { page: "windows" },
  },
  ...topics.map(({ id, name }) => ({
    name,
    parent: "Windows",
    open: { page: /** @type {const} */ ("windows"), topic: id },
  })),
  {
    name: "Protected features",
    parent: "Windows",
    aliases: ["Feature protection"],
    open: { page: "windows", view: "protected" },
  },
  {
    name: "Replay",
    aliases: ["Test results", "Performance history", "Before and after"],
    open: { page: "replay" },
  },
  {
    name: "Benchmark",
    aliases: ["FPS", "Frame rate", "1% low", "Stutter"],
    open: { page: "benchmark" },
  },
  {
    name: "Run history",
    parent: "Benchmark",
    open: { page: "benchmark", section: "history" },
  },
  {
    name: "Match Ready",
    aliases: ["Pre-game checks", "Awake session", "Local network check"],
    open: { page: "match" },
  },
  {
    name: "Monitor",
    aliases: ["Monitoring", "Live readings", "Performance"],
    open: { page: "monitor" },
  },
  {
    name: "Applications",
    parent: "Monitor",
    aliases: ["Installed apps", "Startup apps"],
    open: { page: "monitor", view: "applications" },
  },
  {
    name: "Drivers",
    parent: "Monitor",
    open: { page: "monitor", view: "drivers" },
  },
  { name: "History", aliases: ["Recent changes"], open: { page: "history" } },
  {
    name: "Recovery",
    parent: "History",
    aliases: ["Undo", "Restore settings", "Backups", "Restore originals"],
    open: { page: "history" },
  },
  {
    name: "Trusted sessions",
    parent: "History",
    aliases: ["Last good match"],
    open: { page: "history", view: "trusted" },
  },
  {
    name: "Support",
    aliases: [
      "ChamberTech",
      "Support report",
      "Verification report",
      "Signed recommendation",
    ],
    open: { page: "support" },
  },
  {
    name: "Settings",
    aliases: [
      "Updates",
      "Check for updates",
      "Game catalog",
      "Run setup again",
      "About Atrium",
    ],
    open: { page: "settings" },
  },
  {
    name: "Profiles",
    aliases: ["Import profile", "Export profile"],
    open: { kind: "profiles" },
  },
  {
    name: "Appearance Studio",
    aliases: ["Theme", "Accent color", "Sounds"],
    open: { kind: "studio" },
  },
  {
    name: "System details",
    aliases: ["Your PC", "Hardware"],
    open: { kind: "hardware" },
  },
  {
    name: "Evidence library",
    aliases: ["Sources", "Proof", "Videos"],
    open: { kind: "sources" },
  },
  { name: "Privacy policy", open: { kind: "privacy" } },
];

/**
 * Destinations whose name or alias contains the text. Names come before aliases, and matches at
 * the start before matches inside.
 * @param {string} text
 * @returns {{ destination: Destination, alias?: string }[]}
 */
export function searchDestinations(text) {
  const term = text.trim().toLowerCase();
  if (!term) return [];
  return destinations
    .map((destination) => {
      const name = destination.name.toLowerCase();
      if (name.startsWith(term)) return { destination, rank: 0 };
      const alias = destination.aliases?.find((other) =>
        other.toLowerCase().includes(term),
      );
      if (name.includes(term)) return { destination, rank: 1 };
      if (alias) return { destination, alias, rank: 2 };
    })
    .filter((hit) => hit !== undefined)
    .sort((a, b) => a.rank - b.rank)
    .map(({ destination, alias }) => ({ destination, alias }));
}

/**
 * Finds a destination by its exact name, an alias, a page id or a topic id.
 * @param {string} target
 */
export function findDestination(target) {
  const wanted = target.trim().toLowerCase();
  const named = destinations.find((destination) =>
    [destination.name, ...(destination.aliases ?? [])].some(
      (name) => name.toLowerCase() === wanted,
    ),
  );
  if (named) return named;
  return destinations.find(
    ({ open }) =>
      "page" in open &&
      (("topic" in open && open.topic === wanted) ||
        ("view" in open && open.view === wanted) ||
        open.page === wanted),
  );
}
