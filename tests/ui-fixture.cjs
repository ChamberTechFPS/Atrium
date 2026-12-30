// The example PC and mocked engine that every tests/ui*.cjs file runs the built app against.
const { chromium } = require("playwright");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const path = require("node:path");
const catalog = JSON.parse(fs.readFileSync("catalog.json"));
const data = {
  version: catalog.version,
  history: [],
  original: [],
  blocked: [],
  hw: {
    device: "desktop",
    cpu: "AMD Ryzen 7 7800X3D",
    cores: 8,
    threads: 16,
    gpus: [{ name: "NVIDIA GeForce RTX 4070", driver: "560.09" }],
    width: 2560,
    height: 1440,
    refresh: 240,
    ramGb: 32,
    os: "Windows 11",
  },
  windows: require("../src/windows.json").map((d) => ({
    id: d.id,
    want: d.fields[0]?.set ?? "",
    now: d.id === "game-mode-on" ? "0" : null,
    current: d.id === "game-mode-on" ? "Off" : "Windows default",
    supported: !!d.fields.length && d.id !== "service-fax",
    issue: "Service unavailable",
  })),
  games: catalog.games.map((g) => ({
    ...g,
    found: g.slug === "fortnite",
    running: false,
    manual: g.manual || [],
    rows:
      g.files?.flatMap((f) =>
        f.settings.map((s) => ({
          id: s.key,
          name: s.label,
          values: s.values || {},
          now:
            s.key === "FrameRateLimit"
              ? "120.000000"
              : (Object.keys(s.values ?? {}).find((v) => v !== s.value) ?? "3"),
          want: s.value.replace("{refresh}", "240"),
          supported: g.slug === "fortnite",
          why: s.why,
        })),
      ) || [],
  })),
};
/** A PresentMon capture whose frames wobble a little, differently in every run. */
function captureOf(ms, run, seconds = 25) {
  const frames = Math.round((1000 * seconds) / ms);
  const rows = Array.from({ length: frames }, (_, i) => {
    const interval =
      ms * (1 + 0.004 * run * Math.sin(i * run) + (i % 90 ? 0 : 1));
    return `cs2.exe,12,A,${interval.toFixed(4)},${interval.toFixed(4)}`;
  });
  return (
    "Application,ProcessID,SwapChainAddress,MsBetweenPresents,MsBetweenDisplayChange\n" +
    rows.join("\n") +
    "\n"
  );
}
const security = require("../src/windows.json").find(
  (d) => d.category === "Windows security" && d.fields.length,
).id;
/** A window with Atrium in it. Every one starts with its own storage and the same example PC. */
async function openApp(browser, errors) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
  });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "atrium.test") return route.abort();
    return route.fulfill({
      path: path.join(
        "dist",
        url.pathname === "/" ? "index.html" : url.pathname,
      ),
    });
  });
  await page.addInitScript((fixture) => {
    window.isTauri = true;
    const start = JSON.parse(sessionStorage.start ?? "{}");
    window.failScan = start.fail;
    window.example = fixture;
    // A new PC with two mistakes people really make: 60 Hz on a 240 Hz monitor, and XMP off.
    const stick = (slot) => ({
      slot,
      sizeGb: 16,
      ratedMts: 6000,
      runningMts: 4800,
      xmp: true,
    });
    window.facts = {
      display: {
        width: 2560,
        height: 1440,
        refresh: 60,
        maxRefresh: 240,
        builtIn: false,
        name: "DELL S2721DGF",
        oneMonitor: true,
      },
      otherDisplays: [],
      memory: {
        totalGb: 32,
        modules: [stick("DIMM_A2"), stick("DIMM_B2")],
        emptySlots: 2,
        channels: { used: 2, available: 2 },
      },
      gpu: {
        name: "NVIDIA GeForce RTX 4070",
        driverVersion: "560.09",
        driverDate: new Date().toISOString().slice(0, 10),
      },
      cards: structuredClone(fixture.hw.gpus),
      power: { source: "ac", mode: "balanced" },
      security: { memoryIntegrity: null },
      hags: false,
      storage: { freeGb: 180, totalGb: 930 },
      restart: null,
    };
    /** What the inventory says instead, for example { restart: true }. */
    window.pcState = {};
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 0,
      invoke: async (cmd, args) => {
        if (cmd === "scan" && start.scan)
          await new Promise((done) => setTimeout(done, start.scan));
        if (cmd === "scan" && window.failScan) {
          window.failScan = false;
          throw Error("Test scan failed");
        }
        if (cmd === "scan") return fixture;
        if (cmd === "running") return window.running ?? [];
        if (cmd === "checkup") return structuredClone(window.facts);
        if (cmd === "open_settings") {
          window.settingsPage = args.page;
          return null;
        }
        if (cmd === "open_source") {
          window.openedSource = args.url;
          return null;
        }
        if (cmd === "inventory")
          return {
            apps: [["Sample app", "1.0", "Vendor"]],
            startup: [["Example", "PC"]],
            drivers: [["Sample GPU", "123", "Graphics", "Vendor"]],
            helpers: ["obs64.exe"],
            maxHz: 240,
            scheme: "381b4222",
            disk: [100e9, 200e9],
            restart: false,
            ...window.pcState,
          };
        if (cmd === "check_update") {
          window.updateChecks = (window.updateChecks ?? 0) + 1;
          return window.offer === undefined
            ? {
                version: "0.1.1",
                size: 12e6,
                notes: ["Faster scans.", "More games."],
              }
            : window.offer;
        }
        if (cmd === "update_games") {
          const updated = window.offer !== null;
          return { version: fixture.version, updated };
        }
        if (cmd === "install_update") {
          window.updateStarted = true;
          args.progress.onmessage(5e6);
          throw "Atrium couldn't reach GitHub. Check your internet connection, then try again.";
        }
        if (cmd === "playbook_apps") {
          window.programs ??= {
            apps: [
              "clipchamp",
              "spotify",
              "sticky-notes",
              "xbox-app-and-game-pass-app",
              "xbox-overlays-and-identity-providers",
            ],
            browsers: ["chrome"],
            winget: true,
          };
          return structuredClone(window.programs);
        }
        if (cmd === "remove_apps") {
          window.removed = args.ids;
          return args.ids.map((id) => {
            const removed = id !== "spotify";
            if (removed)
              window.programs.apps = window.programs.apps.filter(
                (other) => other !== id,
              );
            const detail = "Windows kept Spotify. Close it and try again.";
            return { id, removed, detail: removed ? null : detail };
          });
        }
        if (cmd === "install_browser") {
          window.programs.browsers.push(args.id);
          return null;
        }
        if (cmd === "session_status") return "";
        if (cmd === "capture") {
          const { refuse, csv, hold, ...setup } = window.captures.shift();
          args.progress.onmessage({ phase: "record", seconds: 30 });
          // A test can keep a recording going and end it when it likes.
          if (hold)
            await new Promise((finish, stop) => {
              window.finishCapture = finish;
              window.stopCapture = stop;
            });
          if (refuse) throw refuse;
          return {
            csv,
            width: 2560,
            height: 1440,
            refresh: 240,
            driver: "560.09",
            windows: "24H2",
            gameBuild: "123",
            gameChanged: null,
            ...setup,
          };
        }
        if (cmd === "cancel_capture") {
          window.stopCapture?.({ kind: "cancelled" });
          return null;
        }
        if (cmd === "recording_access" && window.access) return window.access;
        if (cmd === "telemetry") {
          window.reads = (window.reads ?? 0) + 1;
          await new Promise((done) => setTimeout(done, window.readTime ?? 0));
          if (window.failRead) throw "No readings.";
          return {
            cpu: 25,
            memory: 42,
            gpu: 35,
            total: 32e9,
            free: 18e9,
            source: "AC power",
            ...window.load,
          };
        }
        if (cmd === "playbook")
          return {
            present: true,
            hasReport: true,
            receipt: {
              version: "1.4.0",
              mode: "Traditional",
              schema: 1,
              options: [],
            },
            report: {
              version: "1.4.0",
              summary: { total: 10, failed: 0, warnings: 1 },
            },
          };
        if (cmd === "apply") {
          window.applied = args;
          const refused = window.refuse ?? [];
          const rows = (changes, extra) =>
            changes.map((change) => ({
              id: change.id,
              before: change.now,
              after: change.value,
              ...(refused.includes(change.id)
                ? {
                    status: "Not changed",
                    detail: "Windows kept the old value.",
                  }
                : { status: "Verified" }),
              ...extra(change),
            }));
          const game = fixture.games.find((g) => g.slug === args.slug);
          fixture.history.unshift({
            at: Date.now() / 1000,
            changes: args.windows.length
              ? args.windows.map(({ id }) => ({ id }))
              : [{ id: args.slug }],
            report: args.windows.length
              ? rows(args.windows, () => ({}))
              : rows(args.game, (change) => ({
                  id: args.slug,
                  key: change.id,
                  label: game.rows.find((r) => r.id === change.id).name,
                })),
          });
          for (const change of args.windows)
            if (!refused.includes(change.id))
              fixture.windows.find(({ id }) => id === change.id).now =
                change.value;
          return [];
        }
        if (cmd === "undo") {
          window.undone = args;
          if (args.settings)
            fixture.original = fixture.original.filter(
              (id) => !args.settings.includes(id),
            );
          else fixture.history.shift();
          return window.undoNotes ?? [];
        }
        if (cmd === "forget") {
          window.forgotten = args.id;
          const others = ({ id }) => id !== args.id;
          fixture.blocked = fixture.blocked.filter(others);
          fixture.original = fixture.original.filter((id) => id !== args.id);
          for (const session of fixture.history)
            session.changes = session.changes.filter(others);
          fixture.history = fixture.history.filter((s) => s.changes.length);
          return null;
        }
        throw Error(cmd);
      },
    };
  }, structuredClone(data));
  await page.goto("https://atrium.test/");
  return page;
}

/** Runs `tests` in turn, each in a window of its own, and fails the process when one does. */
async function run(tests) {
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    for (const [name, test] of Object.entries(tests)) {
      const errors = [];
      const page = await openApp(browser, errors);
      try {
        await test(page);
        assert.deepEqual(errors, []);
      } catch (error) {
        console.error("Failed: " + name);
        throw error;
      }
      await page.close();
      console.log("Passed: " + name);
    }
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
/** Opens Home on a PC where setup is already done. `storage` is saved first. */
async function openHome(page, storage = {}) {
  await page.evaluate((storage) => {
    localStorage.setItem("complete", "true");
    for (const [key, value] of Object.entries(storage))
      localStorage.setItem(key, value);
  }, storage);
  await page.reload();
  await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
  await page.locator(".arrival").waitFor({ state: "detached" });
}

module.exports = { captureOf, data, openApp, openHome, run, security };
