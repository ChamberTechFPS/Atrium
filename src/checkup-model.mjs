// @ts-check
// Turns what the engine read about this PC into findings. A check that can't be sure says
// "unknown" or nothing at all: a false alarm costs more trust than a missed tip.

/**
 * What the engine's `checkup` command returns. Null means Windows or the firmware didn't say.
 * @typedef {object} Facts
 * @property {Display | null} display The main screen.
 * @property {Display[]} otherDisplays The other screens the desktop is on.
 * @property {{ totalGb: number, modules: Stick[], emptySlots: number, channels: { used: number, available: number } | null } | null} memory
 *   Soldered memory counts towards the total but isn't a stick.
 * @property {{ name: string, driverVersion: string | null, driverDate: string | null } | null} gpu
 *   The card the screen is connected to.
 * @property {Card[]} cards Every card in this PC, the one with the most memory first.
 * @property {{ source: "ac" | "battery" | null, mode: "efficiency" | "balanced" | "performance" | null }} power
 * @property {{ memoryIntegrity: boolean | null }} security
 * @property {boolean | null} hags Null when the graphics card doesn't offer it.
 * @property {{ freeGb: number, totalGb: number } | null} storage The drive Windows is on.
 * @property {boolean | null} restart Windows is waiting for a restart. Match Ready shows it.
 */
/**
 * @typedef {object} Display
 * @property {string | null} name What the monitor calls itself.
 * @property {boolean} oneMonitor False when the desktop is duplicated, or when that isn't known.
 * @property {number} width
 * @property {number} height
 * @property {number | null} refresh
 * @property {number | null} maxRefresh Null for virtual and remote screens.
 * @property {boolean} builtIn
 */
/**
 * @typedef {object} Stick
 * @property {string} slot
 * @property {number} sizeGb
 * @property {number | null} ratedMts
 * @property {number | null} runningMts
 * @property {boolean} xmp Sold with an XMP or EXPO profile.
 */
/** @typedef {{ name: string, vramGb: number, driver: string, driverDate?: string | null }} Card */
/** @typedef {{ device?: string, gpus: { name: string }[] }} Hardware */
/** @typedef {Facts & { hw: Hardware, now: Date, integrityOffByChoice: boolean }} PC */
/** @typedef {"fix" | "consider" | "good" | "unknown"} Level */
/**
 * A page of Windows Settings that `open_settings` knows, or a place inside Atrium.
 * @typedef {{ label: string, settings: string } | { label: string, open: string }} Action
 */
/** @typedef {{ level: Level, title: string, why: string, how: string, action: Action | null }} Verdict */
/** @typedef {Verdict & { id: string }} Finding */

/** @type {Level[]} */
const levels = ["fix", "consider", "good", "unknown"];

/** @param {Level} level @returns {(title: string, why: string, how?: string, action?: Action) => Verdict} */
const verdict =
  (level) =>
  (title, why, how = "", action) => ({
    level,
    title,
    why,
    how,
    action: action ?? null,
  });
const fix = verdict("fix");
const consider = verdict("consider");
const good = verdict("good");
/** The title names what couldn't be checked. */
const unknown = verdict("unknown");

const INTEGRATED =
  /^(Intel\(R\) (U?HD Graphics|Iris|(Arc\(TM\) )?Graphics$)|AMD Radeon(\(TM\))? (RX )?(Vega \d+ |\d{3}M )?Graphics$)/i;
const DEDICATED =
  /GeForce|Quadro|RTX|Radeon (RX|Pro|VII)|Arc\(TM\) (Pro )?[AB]\d{2,3}\b/i;
/** What Windows calls a card that has no driver of its own. */
const NO_DRIVER = /^Microsoft Basic Display/i;
const BIOS =
  "Restart into the BIOS, usually with Delete or F2, turn on XMP or EXPO and save. If the PC becomes unstable, turn it off again. Atrium never changes BIOS settings.";

/** @param {string} name */
const plainName = (name) => name.replace(/\((R|TM)\)/gi, "");
/** @param {Hardware} hw */
const screenName = (hw) => (hw.device === "laptop" ? "screen" : "monitor");
/** On battery, lower speeds are normal. Only a desktop can be assumed to be plugged in. @param {PC} pc */
const pluggedIn = ({ power, hw }) =>
  power.source === "ac" || (!power.source && hw.device === "desktop");

/** @param {{ name: string }} card */
const isDedicated = ({ name }) =>
  DEDICATED.test(name) && !INTEGRATED.test(name);
/**
 * The card games run on. Laptops often wire the screen to the integrated chip, and games still use
 * the dedicated one.
 * @param {PC} pc @returns {{ name: string, driverDate?: string | null } | null}
 */
function gameCard({ gpu, cards }) {
  if (!gpu || NO_DRIVER.test(gpu.name) || isDedicated(gpu)) return gpu;
  return cards.find(isDedicated) ?? gpu;
}

/** @param {PC} pc */
function displayDriver({ gpu }) {
  if (!gpu)
    return unknown("Graphics card", "Windows didn’t report a graphics card.");
  if (!NO_DRIVER.test(gpu.name)) return null;
  return fix(
    "Your graphics card has no driver",
    "Windows is using its basic display driver, so most games crawl or won’t start.",
    "Run Windows Update, or get the driver from NVIDIA, AMD or Intel. Restart when it’s installed.",
    { label: "Open Windows Update", settings: "update" },
  );
}

/** @param {PC} pc */
function displayCable({ display, gpu, hw }) {
  // Laptops and all-in-ones often wire their own panel to the integrated graphics.
  if (hw.device !== "desktop" || !display?.maxRefresh || display.builtIn)
    return null;
  if (!gpu || !INTEGRATED.test(gpu.name)) return null;
  const card = hw.gpus.find(isDedicated);
  if (!card) return null;
  return fix(
    "Your monitor is plugged into the motherboard",
    `Your ${plainName(card.name)} isn’t connected to it, so every frame has to go through the ${plainName(gpu.name)}. That costs speed and adds delay.`,
    "Shut the PC down and move the monitor’s cable to a port on the graphics card. Those sit lower on the back of the case, away from the USB ports.",
  );
}

/** @param {PC} pc */
function refreshRate(pc) {
  const { display, gpu, hw } = pc;
  // Without its driver a card lists no real rates. That finding comes first.
  if (gpu && NO_DRIVER.test(gpu.name)) return null;
  if (!display?.refresh) return unknown("Refresh rate", "Windows didn’t say.");
  const { refresh, maxRefresh, width, height } = display;
  if (!maxRefresh)
    return unknown(
      "Refresh rate",
      "Your desktop is on a screen that isn’t connected to your graphics card, such as Parsec, Remote Desktop or a USB dock. What it reports says nothing about your monitor.",
      "Check again with your own monitor as the main screen.",
    );
  const screen = screenName(hw);
  const gain = maxRefresh / refresh;
  if (gain < 1.04)
    return good(
      `Your ${screen} runs at ${refresh} Hz`,
      maxRefresh > refresh
        ? `Close enough to its fastest rate, ${maxRefresh} Hz.`
        : `That’s the most Windows offers at ${width} × ${height}.`,
      refresh <= 75 && screen === "monitor"
        ? "If it’s sold as a faster monitor, check its cable, the port and its own menu."
        : "",
    );
  if (!pluggedIn(pc))
    return unknown(
      "Refresh rate",
      `Your screen runs at ${refresh} of its ${maxRefresh} Hz. Many laptops lower it on battery to save power.`,
      "Plug in the charger, then check again.",
    );
  const title = `Your ${screen} runs at ${refresh} Hz but supports ${maxRefresh} Hz`;
  const how = `Open the display settings and set the refresh rate to ${maxRefresh} Hz.`;
  const action = { label: "Open display settings", settings: "display" };
  // Up to a quarter faster can be a choice, for HDR or a steady 120. More than that is a mistake.
  return gain > 1.25
    ? fix(
        title,
        `It shows ${refresh} frames a second at most. Anything your games render beyond that never reaches you.`,
        how,
        action,
      )
    : consider(
        title,
        "It’s a small, free step up. Leave it if you chose this rate on purpose.",
        how,
        action,
      );
}

/** @typedef {Display & { refresh: number, maxRefresh: number }} Monitor */

/** One real monitor whose rates mean something. @param {Display | null} display @returns {display is Monitor} */
const isKnown = (display) =>
  !!display?.oneMonitor && !!display.refresh && !!display.maxRefresh;

/** @param {Display} display @param {number} others How many screens it could be. */
function otherName({ name, builtIn }, others) {
  if (builtIn) return "Your built-in screen";
  if (name) return "Your " + name;
  return others === 1 ? "Your second monitor" : "One of your other monitors";
}

/** Many players have a fast monitor next to a slower one. @param {PC} pc */
function mainDisplay({ display, otherDisplays }) {
  const others = otherDisplays.filter(isKnown);
  if (!isKnown(display) || !others.length) return null;
  const fastest = others.reduce((best, other) =>
    other.maxRefresh > best.maxRefresh ? other : best,
  );
  // 144 next to 165 makes no difference worth moving a desktop for.
  if (fastest.maxRefresh / display.maxRefresh <= 1.25) return null;
  const name = otherName(fastest, otherDisplays.length);
  return consider(
    "Your fastest screen isn’t the main one",
    `Most games open on the main one, which supports up to ${display.maxRefresh} Hz. ${name} supports up to ${fastest.maxRefresh} Hz.`,
    "If you play on the faster one, select it in the display settings and choose “Make this my main display”. If you play on the main one, leave it.",
    { label: "Open display settings", settings: "monitors" },
  );
}

/** @param {PC} pc */
function otherRates(pc) {
  const { otherDisplays } = pc;
  const slow = otherDisplays
    .filter(isKnown)
    .filter(({ refresh, maxRefresh }) => maxRefresh / refresh >= 1.04)
    .filter(({ builtIn }) => !builtIn || pluggedIn(pc));
  if (!slow.length) return null;
  const [{ refresh, maxRefresh }] = slow;
  const alone = slow.length === 1;
  return consider(
    alone
      ? `${otherName(slow[0], otherDisplays.length)} runs at ${refresh} Hz but supports ${maxRefresh} Hz`
      : `${slow.length} of your other monitors run below their best rate`,
    "Games on your main screen don’t need it. A higher rate makes the mouse, scrolling and games on that screen smoother.",
    alone
      ? `Open the display settings, select that screen and set the refresh rate to ${maxRefresh} Hz. Leave it if you chose this rate on purpose.`
      : "Open the display settings, select each screen and raise its refresh rate. Leave them if you chose these rates on purpose.",
    { label: "Open display settings", settings: "display" },
  );
}

/** @param {PC} pc */
function powerMode(pc) {
  if (pc.power.source === "battery")
    return consider(
      "This PC is running on battery",
      "Most laptops hold back the processor and graphics card on battery, so games run slower.",
      "Plug in the charger before you play.",
    );
  switch (pluggedIn(pc) ? pc.power.mode : null) {
    case "efficiency":
      return fix(
        "Windows is set to save power",
        "It holds your processor below full speed, even while you play.",
        "Set the power mode to Balanced or Best performance. If there is no power mode, choose the Balanced plan in Control Panel under Power Options.",
        { label: "Open power settings", settings: "power" },
      );
    case "balanced":
      return good(
        "Windows uses balanced power",
        "Your processor still reaches full speed in games.",
      );
    case "performance":
      return good(
        "Windows is set for performance",
        "Nothing holds your processor back.",
      );
    default:
      return unknown(
        "Power mode",
        "Windows doesn’t say whether your power plan favors speed or saving. That’s normal for a custom plan.",
      );
  }
}

/** @param {PC} pc */
function memoryChannels({ memory }) {
  if (!memory)
    return unknown("Memory", "Your PC’s firmware doesn’t describe it.");
  const { modules, channels, emptySlots, totalGb } = memory;
  if (modules.length < 2) {
    const [stick] = modules;
    // A laptop can pair one stick with memory on its board, and some PCs only have one slot.
    if (!stick || stick.sizeGb < totalGb || !emptySlots) return null;
    return consider(
      "Your memory is a single stick",
      "The processor can read two at once, so it gets half the memory speed it could. CPU-heavy games feel that most.",
      `Add a second ${stick.sizeGb} GB stick of the same model. Your motherboard’s manual shows which slot pairs with ${stick.slot || "the one in use"}.`,
    );
  }
  if (!channels || channels.available < 2)
    return unknown(
      "Memory channels",
      "Your motherboard doesn’t name its slots by channel, so Atrium can’t tell if your sticks share one.",
      "Two sticks usually belong in the second and fourth slot from the processor.",
    );
  if (channels.used < 2)
    return fix(
      "Your memory sticks share one channel",
      "The processor can read two channels at once, so it gets half the memory speed it could. CPU-heavy games feel that most.",
      `Shut the PC down, unplug it and move a stick to the other channel. Two sticks usually belong in the second and fourth slot from the processor. In use now: ${modules.map(({ slot }) => slot).join(", ")}.`,
    );
  return good(
    channels.used === 2
      ? "Your memory runs in dual channel"
      : `Your memory runs in ${channels.used} channels`,
    "The sticks are in the right slots.",
  );
}

/** Standard speeds that faster kits also fall back to while XMP or EXPO is off. */
const FALLBACK_MTS = [1333, 2133, 2400, 2666, 2667, 4800];

/** @param {PC} pc */
function memorySpeed({ memory, hw }) {
  if (!memory?.modules.length) return null;
  const speeds = memory.modules.flatMap(({ ratedMts, runningMts, xmp }) =>
    ratedMts && runningMts ? [{ ratedMts, runningMts, xmp }] : [],
  );
  if (speeds.length < memory.modules.length)
    return unknown("Memory speed", "Your PC’s firmware doesn’t report it.");
  // Mixed sticks all run at the speed of the slowest.
  const { ratedMts: rated, xmp } = speeds.reduce((slowest, stick) =>
    stick.ratedMts < slowest.ratedMts ? stick : slowest,
  );
  const running = Math.min(...speeds.map(({ runningMts }) => runningMts));

  if (hw.device === "laptop")
    return good(
      `Your memory runs at ${running} MT/s`,
      "Laptops set their own memory speed.",
    );
  if (running < rated * 0.98) {
    const title = `Your memory runs at ${running} MT/s but is rated for ${rated} MT/s`;
    if (!xmp)
      return consider(
        title,
        "Many processors and motherboards stop below what the memory can do, so this may be the most your PC supports.",
        "Look up the memory speed your processor and motherboard support. If it’s higher, raise it in the BIOS. Atrium never changes BIOS settings.",
      );
    if (memory.modules.length > 2 && rated >= 4800)
      return consider(
        title,
        "With more than two sticks, many motherboards can’t hold the rated speed.",
        BIOS,
      );
    if (running > rated * 0.9)
      return consider(
        title,
        "The difference is small, and someone may have lowered it to keep the PC stable.",
        BIOS,
      );
    return fix(
      title,
      "XMP or EXPO, the setting that runs memory at the speed on its box, is probably off. CPU-heavy games feel that most.",
      BIOS,
    );
  }
  if (running > rated * 1.02)
    return good(
      `Your memory runs at ${running} MT/s`,
      "That’s above its standard speed, so XMP, EXPO or a manual setting is on.",
    );
  if (!xmp && FALLBACK_MTS.includes(running))
    return unknown(
      "Memory speed",
      `Your memory runs at ${running} MT/s, a standard speed. Some faster kits show the same until XMP or EXPO is on.`,
      "Compare it with the speed on the memory’s box. If that’s higher, turn on XMP or EXPO in the BIOS.",
    );
  return good(
    `Your memory runs at its rated ${rated} MT/s`,
    "That’s as fast as it was made to run.",
  );
}

/** @param {PC} pc */
function storageSpace({ storage }) {
  if (!storage) return unknown("Free space", "Windows didn’t report it.");
  const { freeGb } = storage;
  const free = `${freeGb < 10 ? freeGb : Math.round(freeGb)} GB`;
  if (freeGb >= 25)
    return good(
      `${free} free on your Windows drive`,
      "Enough for updates, shader caches and the page file.",
    );
  return (freeGb < 10 ? fix : consider)(
    `Only ${free} free on your Windows drive`,
    "Windows keeps updates, shader caches and its page file there. When it fills up, games stutter, crash or stop updating.",
    "Remove what you don’t need, or move a game to another drive.",
    { label: "Open storage settings", settings: "storage" },
  );
}

/** @param {PC} pc */
function memorySize({ memory }) {
  if (!memory || memory.totalGb >= 12) return null;
  return consider(
    `${memory.totalGb} GB of memory is tight for new games`,
    "Many ask for 16 GB. With less, Windows moves data to the drive while you play, and you see that as stutter.",
    "Close browsers and launchers before you play. If games still stutter, add memory if your PC allows it.",
  );
}

/** @param {PC} pc */
function gpuScheduling(pc) {
  const { hags } = pc;
  const card = gameCard(pc);
  if (hags)
    return good(
      "GPU scheduling is on",
      "Some frame generation features need it.",
    );
  if (hags === null || !card || !/GeForce RTX [45]0\d0/i.test(card.name))
    return null;
  return consider(
    "GPU scheduling is off",
    `DLSS Frame Generation on your ${plainName(card.name)} doesn’t work without it.`,
    "Turn it on if you use frame generation, then restart. If you don’t, leave it.",
    { label: "Show the setting", open: "gpu-scheduling" },
  );
}

const DAY = 86_400_000;

/** @param {string} card */
function whereToUpdate(card) {
  if (/NVIDIA/i.test(card)) return "in the NVIDIA app or on nvidia.com";
  if (/AMD|Radeon/i.test(card)) return "in AMD Software or on amd.com";
  if (/Intel/i.test(card)) return "on intel.com";
  return "on the website of your graphics card’s maker";
}

/** @param {PC} pc */
function driverAge(pc) {
  const card = gameCard(pc);
  if (!card || NO_DRIVER.test(card.name)) return null;
  const released = new Date(card.driverDate ?? NaN);
  // Some drivers that come with Windows carry a made-up date, such as 2006.
  if (!(released.getFullYear() >= 2015))
    return unknown(
      "Graphics driver",
      "Windows doesn’t say when it was released.",
    );
  // With more than one card, say whose driver this is.
  const driver =
    pc.cards.length > 1 ? plainName(card.name) + " driver" : "graphics driver";
  const title = `Your ${driver} is from ${released.toLocaleDateString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })}`;
  if (pc.now.getTime() - released.getTime() <= 365 * DAY)
    return good(title, "Recent enough for current games.");
  return consider(
    title,
    "Games that came out since then can run worse or crash without a newer one.",
    `Look for a newer one ${whereToUpdate(card.name)}. If there is none, your card gets no more updates and this is fine.`,
  );
}

/** @param {PC} pc */
function memoryIntegrity({ security, integrityOffByChoice }) {
  const why =
    "It keeps harmful drivers out of Windows, and some anti-cheat asks for it. It can cost some performance in CPU-heavy games.";
  switch (security.memoryIntegrity) {
    case true:
      return good("Memory Integrity is on", why);
    case false:
      if (integrityOffByChoice)
        return good("Memory Integrity is off, as you chose", why);
      return consider(
        "Memory Integrity is off",
        why,
        "To turn it on, open Device security, then Core isolation. Windows warns you there about drivers that would stop working.",
        { label: "Open Windows Security", settings: "security" },
      );
    default:
      return unknown("Memory Integrity", "Windows didn’t say if it’s on.");
  }
}

/**
 * The scan's hardware with what a light read found since. The same object when nothing changed.
 * @template {object} T
 * @param {T} hw
 * @param {Pick<Facts, "display" | "cards">} facts
 * @returns {T}
 */
export function currentHardware(hw, { display, cards }) {
  const next = { ...hw };
  if (display) {
    const { width, height, refresh } = display;
    Object.assign(next, { width, height, refresh: refresh ?? 0 });
  }
  if (cards.length) Object.assign(next, { gpus: cards });
  return JSON.stringify(next) === JSON.stringify(hw) ? hw : next;
}
/**
 * @template {{ maxHz: number | null, restart: boolean }} T
 * @param {T} inventory
 * @param {Pick<Facts, "display" | "restart">} facts
 * @returns {T}
 */
export const currentInventory = (inventory, { display, restart }) => ({
  ...inventory,
  maxHz: display ? display.maxRefresh : inventory.maxHz,
  restart: restart ?? inventory.restart,
});

/**
 * Every check, in order of what getting it wrong costs a player.
 * @type {[id: string, check: (pc: PC) => Verdict | null][]}
 */
const checks = [
  ["display-driver", displayDriver],
  ["display-cable", displayCable],
  ["display-rate", refreshRate],
  ["main-display", mainDisplay],
  ["other-rates", otherRates],
  ["power-mode", powerMode],
  ["memory-channels", memoryChannels],
  ["memory-speed", memorySpeed],
  ["storage-space", storageSpace],
  ["memory-size", memorySize],
  ["gpu-scheduling", gpuScheduling],
  ["driver-age", driverAge],
  ["memory-integrity", memoryIntegrity],
];

/**
 * What to tell the player: problems first, each level in order of impact.
 * @param {Facts} facts
 * @param {Hardware} hw
 * @param {Date} [now]
 * @param {boolean} [integrityOffByChoice] The Playbook answers ask for Memory Integrity to be off.
 * @returns {Finding[]}
 */
export function findings(
  facts,
  hw,
  now = new Date(),
  integrityOffByChoice = false,
) {
  const pc = { ...facts, hw, now, integrityOffByChoice };
  return checks
    .flatMap(([id, check]) => {
      const result = check(pc);
      return result ? [{ id, ...result }] : [];
    })
    .sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level));
}
