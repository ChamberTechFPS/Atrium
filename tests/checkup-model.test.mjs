import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  currentHardware,
  currentInventory,
  findings,
} from "../src/checkup-model.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const NOW = new Date("2026-12-21T12:00:00Z");
const RTX = "NVIDIA GeForce RTX 4070";
const desktop = { device: "desktop", gpus: [{ name: RTX }] };
const laptop = { device: "laptop", gpus: [{ name: RTX }] };

const stick = (slot, more) => ({
  slot,
  sizeGb: 16,
  ratedMts: 6000,
  runningMts: 6000,
  xmp: true,
  ...more,
});
const sticks = (more) => [stick("DIMM_A2", more), stick("DIMM_B2", more)];
const screen = (more) => ({
  name: "LG ULTRAGEAR",
  oneMonitor: true,
  width: 2560,
  height: 1440,
  refresh: 240,
  maxRefresh: 240,
  builtIn: false,
  ...more,
});
const healthy = {
  display: {
    name: "DELL S2721DGF",
    oneMonitor: true,
    width: 2560,
    height: 1440,
    refresh: 240,
    maxRefresh: 240,
    builtIn: false,
  },
  otherDisplays: [],
  memory: {
    totalGb: 32,
    modules: sticks(),
    emptySlots: 2,
    channels: { used: 2, available: 2 },
  },
  gpu: { name: RTX, driverVersion: "591.59", driverDate: "2026-11-20" },
  cards: [
    { name: RTX, vramGb: 12, driver: "591.59", driverDate: "2026-11-20" },
  ],
  power: { source: "ac", mode: "balanced" },
  security: { memoryIntegrity: true },
  hags: true,
  storage: { freeGb: 412.3, totalGb: 931.5 },
};
/** The healthy PC with some facts replaced. Objects are merged, one level deep. */
const pc = (changes) =>
  Object.fromEntries(
    Object.entries(healthy).map(([name, fact]) => {
      if (!(name in changes)) return [name, fact];
      const change = changes[name];
      const merged =
        change && typeof change === "object" && !Array.isArray(change);
      return [name, merged ? { ...fact, ...change } : change];
    }),
  );
const check = (changes = {}, hw = desktop) => findings(pc(changes), hw, NOW);
const one = (id, changes, hw) => check(changes, hw).find((f) => f.id === id);
const level = (id, changes, hw) => one(id, changes, hw)?.level;
const problems = (found) =>
  found.filter((f) => f.level === "fix" || f.level === "consider");

test("a healthy PC has nothing to fix or consider", () => {
  assert.deepEqual(problems(check()), []);
  assert.ok(check().every((f) => f.level === "good"));
});

test("a fast monitor left at 60 Hz is the first thing to fix", () => {
  const [first] = check({
    display: { refresh: 60 },
    storage: { freeGb: 3 },
    security: { memoryIntegrity: false },
  });
  assert.equal(first.id, "display-rate");
  assert.equal(first.level, "fix");
  assert.equal(first.title, "Your monitor runs at 60 Hz but supports 240 Hz");
  assert.match(first.how, /240 Hz/);
  assert.equal(first.action.settings, "display");
});

test("problems come before the rest, the costliest first", () => {
  const ids = check({
    display: { refresh: 60 },
    memory: {
      modules: sticks({ runningMts: 4800 }),
      channels: { used: 1, available: 2 },
    },
    power: { mode: "efficiency" },
    security: { memoryIntegrity: false },
    storage: null,
  }).map((f) => [f.level, f.id]);
  assert.deepEqual(ids, [
    ["fix", "display-rate"],
    ["fix", "power-mode"],
    ["fix", "memory-channels"],
    ["fix", "memory-speed"],
    ["consider", "memory-integrity"],
    ["good", "gpu-scheduling"],
    ["good", "driver-age"],
    ["unknown", "storage-space"],
  ]);
});

test("Memory Integrity that is off on purpose is not a suggestion", () => {
  const off = pc({ security: { memoryIntegrity: false } });
  const last = (chosen) =>
    findings(off, desktop, NOW, chosen).find(
      ({ id }) => id === "memory-integrity",
    );
  assert.equal(last(false).level, "consider");
  assert.equal(last(true).level, "good");
  assert.match(last(true).title, /as you chose/);
});

test("small refresh rate differences are a choice or a rounding error", () => {
  const rate = (refresh, maxRefresh) =>
    level("display-rate", { display: { refresh, maxRefresh } });
  assert.equal(rate(144, 165), "consider");
  assert.equal(rate(60, 75), "consider");
  assert.equal(rate(165, 170), "good");
  assert.equal(rate(143, 144), "good");
  assert.equal(rate(60, 60), "good");
  assert.equal(rate(60, 100), "fix");
});

test("a 60 Hz maximum hints at the cable, because Windows can't see past it", () => {
  const slow = { display: { refresh: 60, maxRefresh: 60 } };
  assert.match(one("display-rate", slow).how, /cable/);
  assert.equal(one("display-rate", slow, laptop).how, "");
  assert.equal(one("display-rate").how, "");
});

test("a laptop that slows its screen on battery is fine", () => {
  const unplugged = {
    display: { refresh: 60, maxRefresh: 165, builtIn: true },
    power: { source: "battery", mode: "efficiency" },
  };
  assert.equal(level("display-rate", unplugged, laptop), "unknown");
  assert.equal(level("power-mode", unplugged, laptop), "consider");
  const plugged = { ...unplugged, power: { source: "ac", mode: "balanced" } };
  assert.equal(level("display-rate", plugged, laptop), "fix");
});

test("a virtual or remote screen is not judged", () => {
  const parsec = one("display-rate", {
    display: { refresh: 60, maxRefresh: null },
  });
  assert.equal(parsec.level, "unknown");
  assert.match(parsec.why, /Parsec/);
});

test("another monitor below its best rate is mentioned, not pressed", () => {
  const slow = one("other-rates", {
    otherDisplays: [screen({ refresh: 60, maxRefresh: 165 })],
  });
  assert.equal(slow.level, "consider");
  assert.equal(
    slow.title,
    "Your LG ULTRAGEAR runs at 60 Hz but supports 165 Hz",
  );
  assert.equal(slow.action.settings, "display");
  const title = (...otherDisplays) =>
    one("other-rates", { otherDisplays })?.title;
  const unnamed = screen({ name: null, refresh: 60, maxRefresh: 75 });
  assert.match(title(unnamed), /^Your second monitor runs/);
  assert.match(title(screen(), unnamed), /^One of your other monitors runs/);
  assert.match(title(unnamed, unnamed), /^2 of your other monitors run /);
  assert.equal(title(screen()), undefined);
  assert.equal(title(screen({ refresh: 164, maxRefresh: 165 })), undefined);
});

test("the fastest monitor should be the main one, if you play on it", () => {
  const main = (display, other, hw) =>
    one(
      "main-display",
      {
        display: { refresh: 60, maxRefresh: 60, ...display },
        otherDisplays: [screen(other)],
      },
      hw,
    );
  const found = main();
  assert.equal(found.level, "consider");
  assert.match(found.why, /60 Hz.*LG ULTRAGEAR.*240 Hz/);
  assert.match(found.how, /leave it/);
  assert.equal(found.action.settings, "monitors");
  assert.equal(main({ maxRefresh: 240 }), undefined, "only the rate is off");
  assert.equal(main({ maxRefresh: 144 }, { maxRefresh: 165 }), undefined);
  assert.match(main({}, { builtIn: true }, laptop).why, /built-in screen/);
});

test("other screens Atrium can't judge stay silent", () => {
  const ids = (changes, hw) =>
    check(changes, hw)
      .map(({ id }) => id)
      .filter((id) => id === "other-rates" || id === "main-display");
  const slow = { refresh: 60, maxRefresh: 240 };
  const main = { refresh: 60, maxRefresh: 60 };
  const both = (other) => ({ display: main, otherDisplays: [screen(other)] });
  assert.deepEqual(ids(both(slow)), ["main-display", "other-rates"]);
  for (const other of [
    { ...slow, maxRefresh: null },
    { ...slow, refresh: null },
    { ...slow, oneMonitor: false },
  ])
    assert.deepEqual(ids(both(other)), [], JSON.stringify(other));
  // With a virtual or duplicated main screen there is nothing to compare with.
  for (const display of [{ maxRefresh: null }, { ...main, oneMonitor: false }])
    assert.deepEqual(ids({ display, otherDisplays: [screen(slow)] }), [
      "other-rates",
    ]);
  assert.deepEqual(ids({ display: null, otherDisplays: [screen()] }), []);
  // Laptops lower their own screen on battery.
  const unplugged = {
    otherDisplays: [screen({ ...slow, builtIn: true })],
    power: { source: "battery" },
  };
  assert.deepEqual(ids(unplugged, laptop), []);
});

test("a monitor on the motherboard is only reported when it's certain", () => {
  const cable = (name, hw = desktop, builtIn = false) =>
    level("display-cable", { gpu: { name }, display: { builtIn } }, hw);
  for (const integrated of [
    "Intel(R) UHD Graphics 770",
    "Intel(R) HD Graphics 630",
    "Intel(R) Graphics",
    "AMD Radeon(TM) Graphics",
    "AMD Radeon(TM) RX Vega 11 Graphics",
    "AMD Radeon 780M Graphics",
  ])
    assert.equal(cable(integrated), "fix", integrated);
  for (const card of [
    RTX,
    "AMD Radeon RX 7800 XT",
    "Radeon RX Vega",
    "Intel(R) Arc(TM) A380 Graphics",
    "Intel(R) Arc(TM) B580 Graphics",
  ])
    assert.equal(cable(card), undefined, card);
  const onlyIntegrated = {
    device: "desktop",
    gpus: [{ name: "Intel(R) UHD Graphics 770" }],
  };
  const uhd = "Intel(R) UHD Graphics 770";
  assert.equal(cable(uhd, onlyIntegrated), undefined);
  assert.equal(cable(uhd, laptop), undefined, "laptops share the screen");
  assert.equal(cable(uhd, desktop, true), undefined, "an all-in-one");
});

test("a missing graphics driver is reported once", () => {
  const found = check({
    gpu: {
      name: "Microsoft Basic Display Adapter",
      driverVersion: null,
      driverDate: null,
    },
    display: { refresh: 60, maxRefresh: null },
    hags: null,
  });
  assert.equal(found[0].id, "display-driver");
  assert.deepEqual(
    found.filter((f) => /^(display|driver)-/.test(f.id)).map((f) => f.id),
    ["display-driver"],
  );
});

test("XMP is only blamed when the kit is known to have it", () => {
  const speed = (ratedMts, runningMts, xmp, hw) =>
    one(
      "memory-speed",
      { memory: { modules: sticks({ ratedMts, runningMts, xmp }) } },
      hw,
    );
  const off = speed(6000, 4800, true);
  assert.equal(off.level, "fix");
  assert.match(off.how, /XMP or EXPO/);
  assert.match(off.how, /Atrium never changes BIOS settings/);
  // A plain 3200 kit on a processor that stops at 2666.
  assert.equal(speed(3200, 2666, false).level, "consider");
  // Lowered a little, probably on purpose.
  assert.equal(speed(6000, 5600, true).level, "consider");
  assert.equal(speed(6000, 6000, true).level, "good");
  assert.equal(speed(3200, 3192, false).level, "good");
  // EXPO is on, but the firmware still gives the standard speed as the rated one.
  assert.equal(speed(4800, 6000, false).level, "good");
  // Nothing in a laptop's BIOS to turn on.
  assert.equal(speed(5600, 4800, false, laptop).level, "good");
});

test("DDR5 at its standard speed is not called slow, nor good", () => {
  const standard = one("memory-speed", {
    memory: {
      modules: sticks({ ratedMts: 4800, runningMts: 4800, xmp: false }),
    },
  });
  assert.equal(standard.level, "unknown");
  assert.match(standard.how, /box/);
});

test("mixed sticks are held to the slowest, and four are not pushed", () => {
  const mixed = [
    stick("DIMM_A2", { runningMts: 5600 }),
    stick("DIMM_B2", { ratedMts: 5600, runningMts: 5600, xmp: false }),
  ];
  assert.equal(
    level("memory-speed", { memory: { modules: mixed } }),
    "good",
    "the 6000 stick can't outrun the 5600 one",
  );
  const four = [
    ...sticks({ runningMts: 3600 }),
    ...sticks({ runningMts: 3600 }),
  ];
  assert.equal(
    level("memory-speed", { memory: { modules: four } }),
    "consider",
  );
});

test("a single stick is only mentioned when a second one can fix it", () => {
  const single = (more) =>
    level("memory-channels", {
      memory: {
        totalGb: 16,
        modules: [stick("DIMM_A2")],
        emptySlots: 3,
        channels: { used: 1, available: 2 },
        ...more,
      },
    });
  assert.equal(single(), "consider");
  assert.equal(single({ emptySlots: 0 }), undefined, "nowhere to put it");
  assert.equal(single({ totalGb: 32 }), undefined, "the rest is soldered");
  assert.equal(single({ modules: [] }), undefined, "all of it is soldered");
});

test("sticks in one channel are found, unnamed slots are not guessed", () => {
  const channels = (value) =>
    one("memory-channels", { memory: { channels: value } });
  const wrong = channels({ used: 1, available: 2 });
  assert.equal(wrong.level, "fix");
  assert.match(wrong.how, /DIMM_A2, DIMM_B2/);
  assert.equal(channels(null).level, "unknown");
  assert.equal(channels({ used: 1, available: 1 }).level, "unknown");
  assert.equal(channels({ used: 2, available: 2 }).level, "good");
});

test("GPU scheduling only matters where frame generation needs it", () => {
  const scheduling = (name, hags) =>
    level("gpu-scheduling", { gpu: { name }, hags });
  assert.equal(scheduling(RTX, false), "consider");
  assert.equal(scheduling("NVIDIA GeForce RTX 3070", false), undefined);
  assert.equal(scheduling("NVIDIA Quadro RTX 4000", false), undefined);
  assert.equal(scheduling(RTX, null), undefined);
  assert.equal(scheduling(RTX, true), "good");
});

test("the card games run on is judged, not the chip a laptop's screen is wired to", () => {
  const uhd = { name: "Intel(R) UHD Graphics", driverDate: "2026-10-02" };
  const mobile = "NVIDIA GeForce RTX 4070 Laptop GPU";
  const optimus = {
    display: { builtIn: true },
    gpu: uhd,
    cards: [
      { name: mobile, vramGb: 8, driver: "546.33", driverDate: "2023-11-20" },
      { ...uhd, vramGb: 1, driver: "31.0.101.5590" },
    ],
    hags: false,
  };
  const age = one("driver-age", optimus, laptop);
  assert.equal(age.level, "consider");
  assert.equal(
    age.title,
    "Your NVIDIA GeForce RTX 4070 Laptop GPU driver is from November 2023",
  );
  assert.match(age.how, /NVIDIA app/);
  const scheduling = one("gpu-scheduling", optimus, laptop);
  assert.equal(scheduling.level, "consider");
  assert.match(scheduling.why, /RTX 4070 Laptop GPU/);
  // Two real cards: games run on the one with the monitor.
  const two = {
    gpu: { name: RTX, driverDate: "2026-11-20" },
    cards: [
      { name: "NVIDIA RTX A6000", vramGb: 48, driverDate: "2022-01-01" },
      { name: RTX, vramGb: 12, driverDate: "2026-11-20" },
    ],
  };
  assert.equal(level("driver-age", two), "good");
});

test("driver age needs a believable date", () => {
  const driver = (driverDate) => one("driver-age", { gpu: { driverDate } });
  assert.equal(driver("2025-03-14").level, "consider");
  assert.equal(
    driver("2025-03-14").title,
    "Your graphics driver is from March 2025",
  );
  assert.equal(driver("2026-01-05").level, "good");
  assert.equal(driver("2027-02-01").level, "good", "the PC's clock is behind");
  assert.equal(driver("2006-06-21").level, "unknown", "the inbox date");
  assert.equal(driver("not a date").level, "unknown");
  assert.equal(driver(null).level, "unknown");
});

test("space on the Windows drive", () => {
  const space = (freeGb) => one("storage-space", { storage: { freeGb } });
  assert.equal(space(6.2).level, "fix");
  assert.match(space(6.2).title, /^Only 6.2 GB free/);
  assert.equal(space(18.6).level, "consider");
  assert.match(space(18.6).title, /19 GB/);
  assert.equal(space(27.2).level, "good");
});

test("Memory Integrity is explained and never talked down", () => {
  for (const memoryIntegrity of [true, false]) {
    const { why, how } = one("memory-integrity", {
      security: { memoryIntegrity },
    });
    assert.match(why, /cost some performance in CPU-heavy games/);
    assert.match(why, /anti-cheat/);
    assert.doesNotMatch(
      why + how,
      /turn(ing)? (it|this|.*integrity) off|disabl/i,
    );
  }
  assert.equal(level("memory-integrity"), "good");
});

test("a missing fact never looks like a problem", () => {
  const broken = [
    [
      pc({
        display: { refresh: 60 },
        otherDisplays: [screen({ refresh: 60, maxRefresh: 360 })],
        memory: {
          totalGb: 8,
          modules: sticks({ sizeGb: 4, runningMts: 4800 }),
          channels: { used: 1, available: 2 },
        },
        gpu: { driverDate: "2024-01-01" },
        power: { mode: "efficiency" },
        security: { memoryIntegrity: false },
        hags: false,
        storage: { freeGb: 2 },
      }),
      desktop,
    ],
    [
      pc({
        display: { refresh: 60, builtIn: true },
        power: { source: "battery", mode: "efficiency" },
      }),
      laptop,
    ],
    [pc({ gpu: { name: "Intel(R) UHD Graphics 770" } }), desktop],
  ];
  const gaps = [
    (f) => ({ ...f, display: null }),
    (f) => ({ ...f, display: f.display && { ...f.display, refresh: null } }),
    (f) => ({ ...f, display: f.display && { ...f.display, maxRefresh: null } }),
    (f) => ({ ...f, otherDisplays: [] }),
    (f) => ({ ...f, memory: null }),
    (f) => ({ ...f, memory: f.memory && { ...f.memory, channels: null } }),
    (f) => ({
      ...f,
      memory: f.memory && {
        ...f.memory,
        modules: f.memory.modules.map((m) => ({ ...m, ratedMts: null })),
      },
    }),
    (f) => ({
      ...f,
      memory: f.memory && {
        ...f.memory,
        modules: f.memory.modules.map((m) => ({ ...m, runningMts: null })),
      },
    }),
    (f) => ({ ...f, gpu: null }),
    (f) => ({ ...f, gpu: f.gpu && { ...f.gpu, driverDate: null } }),
    (f) => ({ ...f, cards: [] }),
    (f) => ({ ...f, power: { ...f.power, source: null } }),
    (f) => ({ ...f, power: { ...f.power, mode: null } }),
    (f) => ({ ...f, security: { memoryIntegrity: null } }),
    (f) => ({ ...f, hags: null }),
    (f) => ({ ...f, storage: null }),
  ];
  for (const [facts, hw] of broken) {
    const known = new Set(problems(findings(facts, hw, NOW)).map((f) => f.id));
    assert.ok(known.size);
    for (let mask = 0; mask < 1 << gaps.length; mask++) {
      const partial = gaps.reduce(
        (all, gap, i) => (mask & (1 << i) ? gap(all) : all),
        facts,
      );
      for (const { id } of problems(findings(partial, hw, NOW)))
        assert.ok(known.has(id), id + " appeared when facts went missing");
    }
  }
  const nothing = {
    display: null,
    otherDisplays: [],
    memory: null,
    gpu: null,
    cards: [],
    power: { source: null, mode: null },
    security: { memoryIntegrity: null },
    hags: null,
    storage: null,
  };
  for (const hw of [desktop, laptop, { gpus: [] }]) {
    const found = findings(nothing, hw, NOW);
    assert.ok(found.length);
    assert.ok(found.every((f) => f.level === "unknown"));
  }
});

test("a light read brings the scan's facts up to date", () => {
  const card = { name: RTX, vramGb: 12, driver: "560.94" };
  const hw = { cpu: "x", gpus: [card], width: 2560, height: 1440, refresh: 60 };
  const facts = pc({ cards: [{ ...card, driver: "591.59" }] });
  assert.deepEqual(currentHardware(hw, facts), {
    ...hw,
    refresh: 240,
    gpus: [{ ...card, driver: "591.59" }],
  });
  const inventory = { maxHz: 60, restart: true, helpers: [] };
  assert.deepEqual(currentInventory(inventory, { ...facts, restart: false }), {
    maxHz: 240,
    restart: false,
    helpers: [],
  });
  // The same object when nothing changed, so nothing is worked out again.
  const same = pc({ display: { refresh: 60 }, cards: [{ ...card }] });
  assert.equal(currentHardware(hw, same), hw);
  // What couldn't be read keeps the scan's answer.
  const nothing = { display: null, cards: [], restart: null };
  assert.equal(currentHardware(hw, nothing), hw);
  assert.deepEqual(currentInventory(inventory, nothing), inventory);
  const unknown = pc({ display: { refresh: null }, cards: [] });
  assert.equal(currentHardware(hw, unknown).refresh, 0);
});

test("every finding is plain text with an action that exists", () => {
  const settingsPages = new Set(
    [
      ...read("../src-tauri/src/checkup.rs").matchAll(
        /\("(\w+)", "ms-settings:/g,
      ),
    ].map(([, page]) => page),
  );
  assert.ok(settingsPages.size > 3);
  const windowsSettings = read("../src/windows.json");
  const pcs = [
    check(),
    check({
      display: { refresh: 60 },
      memory: {
        totalGb: 8,
        modules: sticks({ runningMts: 4800 }),
        channels: { used: 1, available: 2 },
      },
      gpu: { driverDate: "2024-01-01" },
      power: { mode: "efficiency" },
      security: { memoryIntegrity: false },
      hags: false,
      storage: { freeGb: 2 },
    }),
    check({
      display: null,
      memory: null,
      gpu: { name: "Microsoft Basic Display Adapter" },
      power: { source: null, mode: null },
      security: { memoryIntegrity: null },
      storage: null,
    }),
    check({ memory: { modules: [stick("DIMM_A2")], totalGb: 16 } }),
    check({ display: { maxRefresh: null }, power: { source: "battery" } }),
    ...[1, 2].map((count) =>
      check({
        display: { refresh: 60, maxRefresh: 60 },
        otherDisplays: Array(count).fill(screen({ refresh: 60 })),
      }),
    ),
  ];
  for (const { id, title, why, how, action } of pcs.flat()) {
    for (const text of [title, why, how]) {
      assert.equal(typeof text, "string", id);
      assert.doesNotMatch(text, /—|–|undefined|null|NaN|\(R\)|\(TM\)/, id);
    }
    assert.ok(title && why, id);
    assert.doesNotMatch(title, /\.$/, id);
    for (const text of [why, how].filter(Boolean))
      assert.match(text, /^[A-Z].*\.$/, id);
    if (!action) continue;
    assert.ok(action.label, id);
    if ("settings" in action)
      assert.ok(settingsPages.has(action.settings), action.settings);
    else assert.ok(windowsSettings.includes(`"id": "${action.open}"`), id);
  }
});
