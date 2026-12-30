const { chromium } = require("playwright");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const path = require("node:path");
const catalog = JSON.parse(fs.readFileSync("catalog.json"));
const data = {
  version: catalog.version,
  history: [],
  original: [],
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
      },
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
      power: { source: "ac", mode: "balanced" },
      security: { memoryIntegrity: null },
      hags: false,
      storage: { freeGb: 180, totalGb: 930 },
    };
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
        if (cmd === "checkup") return window.facts;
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
          const { refuse, csv } = window.captures.shift();
          args.progress.onmessage({ phase: "record", seconds: 30 });
          if (refuse) throw refuse;
          return {
            csv,
            width: 2560,
            height: 1440,
            gameBuild: "123",
            gameChanged: null,
          };
        }
        if (cmd === "telemetry") {
          window.reads = (window.reads ?? 0) + 1;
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
        throw Error(cmd);
      },
    };
  }, structuredClone(data));
  await page.goto("https://atrium.test/");
  return page;
}
/** The Playbook questions, the updates and the games that are still to come, on a fresh PC. */
async function playbookFlow(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const toggle = (name) => page.getByRole("switch", { name });
  const rail = (name) =>
    page.locator(".rail").getByRole("button", { name, exact: true }).click();
  const heading = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    await page.screenshot({ path: ".tools/" + name + ".png", fullPage: true });
  };
  const total = (label) =>
    page
      .locator(".soFar dl > div")
      .filter({ hasText: label })
      .locator("dd")
      .innerText();

  await page.evaluate(() => localStorage.setItem("complete", "true"));
  await page.reload();
  await heading("Home");
  await button("Atrium 0.1.1 is ready").waitFor();
  assert.equal(await page.evaluate(() => window.updateChecks), 1);
  await rail("Playbook");
  await heading("What do you use on this PC?");
  const iso = page.locator(".isoCard");
  assert.ok(await iso.getByRole("button", { name: "Create ISO" }).isDisabled());
  await iso.getByText("Coming soon").waitFor();
  const everything = await total("Windows settings");
  await toggle(/^Accessibility & touch/).click();
  assert.equal(
    await page.evaluate(() => localStorage.protectedFeatures),
    '["access"]',
  );
  assert.notEqual(await total("Windows settings"), everything);
  await shot("playbook1");

  await click("Continue");
  await heading("Xbox and Game Bar");
  assert.equal(
    await toggle(/^Turn off Game Bar/).getAttribute("aria-checked"),
    "true",
  );
  const xbox = page.getByRole("group", { name: "Remove Xbox" });
  await xbox.getByRole("button", { name: "Everything" }).click();
  await shot("playbook2");
  assert.equal(await total("Apps to remove"), "2");
  await xbox.getByRole("button", { name: "Keep" }).click();
  await click("Continue");
  assert.ok(await toggle(/^Turn off mouse acceleration/).isDisabled());
  await page.getByText("Kept, because you use Accessibility & touch.").first();
  await shot("playbook3");
  await click("Continue");

  await heading("Browser and preinstalled apps");
  assert.equal(await page.locator(".playApps label").count(), 3);
  assert.equal(await page.locator(".playApps input:checked").count(), 0);
  await click("Select all");
  await page.getByLabel(/^Sticky Notes/).uncheck();
  await click("Brave");
  await shot("playbook4");
  await click("Continue");
  for (const name of [/^Install Windows updates/, /^Turn off Memory Integrity/])
    assert.equal(await toggle(name).getAttribute("aria-checked"), "false");
  await toggle(/^Turn off Memory Integrity/).click();
  await shot("playbook5");
  await click("Continue");

  await heading("Your Playbook");
  const complete = await total("Windows settings");
  await page.getByRole("button", { name: /^Evidence only/ }).click();
  assert.ok(parseInt(await total("Windows settings")) < parseInt(complete));
  await page.getByRole("button", { name: /^Complete/ }).click();
  await page.locator(".playLeftOut summary").click();
  await shot("playbook6");
  await click("Turn off Memory Integrity in Windows");
  assert.equal(await page.evaluate(() => window.settingsPage), "security");

  await click("Remove 2 apps");
  await heading("Remove 2 apps?");
  assert.equal(await page.evaluate(() => window.removed), undefined);
  await shot("playbookRemove");
  await page
    .locator("dialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await page.getByText("Removed Clipchamp.").waitFor();
  await page.getByText("Windows kept Spotify.", { exact: false }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.removed), [
    "clipchamp",
    "spotify",
  ]);
  // The page stays where it was, and what is left is counted again.
  await button("Remove 1 app").waitFor();
  await click("Install");
  await page.getByText("Brave is installed.").waitFor();
  await page.locator(".playTask").getByText("Done").waitFor();

  await click("Review " + (await total("Windows settings")));
  const apply = button("Apply and verify");
  assert.ok(await apply.isDisabled());
  await page.locator(".pcConsent input").check();
  await apply.click();
  await page
    .locator(".results")
    .getByText(/changes verified/)
    .waitFor();
  const sent = await page.evaluate(() => window.applied.windows);
  const ids = sent.map(({ id }) => id);
  assert.equal(ids.length, parseInt(complete));
  for (const id of ["access-sticky", "mouse-accel-off", "updates", "vbs-on"])
    assert.ok(!ids.includes(id), id);
  assert.ok(ids.includes("game-capture-off") && ids.includes("power-display"));
  assert.equal(await total("Windows settings"), "All set");
  await shot("playbookDone");

  // Changing an answer offers to restore what it changed.
  await page.evaluate(
    () => (window.example.original = ["power-display", "tips"]),
  );
  await click("Rescan");
  await click("3 Display & input");
  await toggle(/^Protect an OLED screen/).click();
  await click("6 Review");
  await page.getByText("The new screen timeout waits for this.").waitFor();
  await shot("playbookRestore");
  await click("Restore 1 setting");
  await click("Restore");
  await button("Restore 1 setting").waitFor({ state: "detached" });
  // Leaving a timeout out is not the same as waiting for the other one.
  await page.evaluate(() => (window.example.original = ["power-oled"]));
  await click("Rescan");
  await page.getByRole("button", { name: /^Evidence only/ }).click();
  await click("3 Display & input");
  await toggle(/^Protect an OLED screen/).click();
  await click("6 Review");
  await button("Restore 2 settings").or(button("Restore 1 setting")).waitFor();
  assert.equal(await page.getByText(/screen timeout/).count(), 0);
  await page.getByRole("button", { name: /^Complete/ }).click();
  await page.getByText("The new screen timeout waits for this.").waitFor();
  await page.evaluate(() => (window.example.original = []));
  await click("Rescan");
  await button("Restore 1 setting").waitFor({ state: "detached" });
  await click("3 Display & input");
  await toggle(/^Protect an OLED screen/).click();
  await click("6 Review");
  assert.deepEqual(await page.evaluate(() => window.undone.settings), [
    "power-display",
  ]);
  await click("3 Display & input");
  await toggle(/^Protect an OLED screen/).click();

  // Game Bar stays for a protected feature, whatever was answered before.
  await click("2 Gaming");
  await xbox.getByRole("button", { name: "Everything" }).click();
  await click("1 This PC");
  await toggle(/^Recording & voice chat/).click();
  assert.equal(await total("Apps to remove"), "2");
  await click("2 Gaming");
  assert.ok(
    await xbox.getByRole("button", { name: "Everything" }).isDisabled(),
  );
  await xbox.getByRole("button", { name: "Keep" }).click();
  await click("1 This PC");
  await toggle(/^Recording & voice chat/).click();
  // The answers and the profile they made are still there after a restart.
  await page.reload();
  await heading("Home");
  assert.equal(
    await page.locator(".profileSelect option:checked").textContent(),
    "Playbook",
  );
  await rail("Playbook");
  await click("5 Security");
  assert.equal(
    await toggle(/^Turn off Memory Integrity/).getAttribute("aria-checked"),
    "true",
  );

  await rail("Games");
  const coming = page.getByRole("list", { name: "Coming soon" });
  assert.equal(await coming.getByRole("listitem").count(), 14);
  assert.equal(await coming.getByRole("button").count(), 0);
  assert.equal(await page.locator(".line.game").count(), 5);
  await shot("gamesSoon");

  await rail("Settings");
  await page.getByText("Faster scans.").waitFor();
  await shot("settingsUpdate");
  await click("Check for updates");
  await page.getByText("Your game settings were updated.").waitFor();
  await click("Install update");
  await page.getByText(/couldn.t reach GitHub/).waitFor();
  assert.ok(await page.evaluate(() => window.updateStarted));
  await page.evaluate(() => (window.offer = null));
  await click("Check for updates");
  await page.getByText(/You have the newest Atrium/).waitFor();
  assert.equal(await page.locator(".updateChip").count(), 0);
  await toggle(/^Look for a new version/).click();
  await page.reload();
  await heading("Home");
  assert.equal(await page.evaluate(() => window.updateChecks), undefined);

  await page.setViewportSize({ width: 960, height: 680 });
  await rail("Playbook");
  for (let step = 1; step <= 6; step++) {
    await page
      .locator(".playSteps button")
      .nth(step - 1)
      .click();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
  }
  await shot("playbookNarrow");
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const errors = [];
    const fresh = await openApp(browser, errors);
    await playbookFlow(fresh);
    await fresh.close();
    const page = await openApp(browser, errors);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const answer = (question, option) =>
      page
        .getByRole("group", { name: question, exact: true })
        .getByRole("button", { name: option, exact: true })
        .click();
    /** The first group with something to review starts open. */
    const openGroup = async (name) => {
      const group = page.locator(".pcGroup").filter({ hasText: name });
      if (!(await group.evaluate((el) => el.open)))
        await group.locator("summary").first().click();
    };
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(175);
      await page.screenshot({ path: ".tools/" + name + ".png" });
    };
    await click("Explore dashboard");
    await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
    await page.reload();
    await click("Scan my PC");
    await page.getByText("Your desktop").waitFor();
    await shot("wiz1");
    await answer("Do you use an OLED screen?", "No");
    await click("Continue");
    await answer("Xbox or PC Game Pass", "Yes");
    await answer("Recording or streaming", "Yes");
    await answer("Microsoft Edge", "No");
    await answer("Animations and transparency", "No");
    await answer("Mouse acceleration", "No");
    await shot("wiz2");
    await click("See my profile");
    await shot("wiz3");
    await page.getByRole("button", { name: /Esports/ }).click();
    await shot("wiz4");
    await page.getByRole("button", { name: /Personalized/ }).click();
    await click("Save & review");
    await page.getByRole("dialog").waitFor();
    await shot("wizReview");
    assert.equal(
      await page
        .locator("dialog .reviewPC strong")
        .getByText("Disable Game Bar recording")
        .count(),
      0,
    );
    assert.ok((await page.locator("dialog .reviewGroup").count()) > 0);
    assert.equal(await page.evaluate(() => window.applied), undefined);
    await click("Close");
    await click("Atrium home");
    const results = (title) =>
      page.locator(".results").getByRole("heading", { name: title }).waitFor();
    const home = async () =>
      page.getByRole("heading", { name: "Home", exact: true }).waitFor();
    await home();
    await page.evaluate(() => document.fonts.ready);
    await shot("home5");
    const checkup = page.locator(".checkup");
    await checkup.getByText("2 things to fix").waitFor();
    await checkup
      .getByText("Your monitor runs at 60 Hz but supports 240 Hz")
      .waitFor();
    await checkup
      .getByText("Your memory runs at 4800 MT/s but is rated for 6000 MT/s")
      .waitFor();
    await click("Open display settings");
    assert.equal(await page.evaluate(() => window.settingsPage), "display");
    // Back from Windows Settings with the rate fixed. Atrium notices without being asked.
    await page.evaluate(() => {
      window.facts.display.refresh = 240;
      dispatchEvent(new Event("focus"));
    });
    await checkup.getByText("1 thing to fix").waitFor();
    await checkup.getByText("Your monitor runs at 240 Hz").waitFor();
    await checkup.getByText("GPU scheduling is off").click();
    await click("Show the setting");
    await page.getByRole("heading", { name: "Windows", exact: true }).waitFor();
    assert.equal(await page.locator(".pcCard").count(), 1);
    await click("Atrium home");
    await home();
    assert.equal(await page.locator("aside.rail").count(), 1);
    assert.equal(await page.getByText("Offline by design").count(), 0);
    assert.equal(await page.locator(".railItem").count(), 11);
    const rail = (label) =>
      page
        .locator(".rail")
        .getByRole("button", { name: label, exact: true })
        .click();
    const view = (label) =>
      page
        .locator(".routeTabs")
        .getByRole("button", { name: label, exact: true })
        .click();
    await rail("Windows");
    await view("Protected features");
    const protect = page.getByRole("switch").first();
    await protect.click();
    assert.equal(await protect.getAttribute("aria-checked"), "true");
    await shot("protect7");
    await protect.click();
    await rail("Match Ready");
    await page.getByLabel("Match game").waitFor();
    await shot("match7");
    await rail("Monitor");
    await view("Applications");
    await page.getByText("Sample app", { exact: true }).waitFor();
    await view("Drivers");
    await page.getByText("Sample GPU", { exact: true }).waitFor();
    await view("Live readings");
    await page.getByText("35%", { exact: true }).waitFor();
    // Numbers count to a new reading in front and jump to it behind another window.
    await page.evaluate(() => {
      const cpu = document.querySelector(".chart strong > span");
      window.texts = [];
      new MutationObserver(() => window.texts.push(cpu.textContent)).observe(
        cpu,
        { childList: true, characterData: true, subtree: true },
      );
    });
    const cpuReads = async (cpu) => {
      const from = await page.evaluate((cpu) => {
        window.texts.length = 0;
        window.load = { cpu };
        return window.reads;
      }, cpu);
      // The third reading has begun, so the count to the first one is long over.
      await page.waitForFunction((n) => window.reads >= n, from + 3);
      return page.evaluate(() => [...window.texts]);
    };
    const counted = await cpuReads(80.6);
    assert.equal(counted.at(-1), "81%");
    assert.ok(counted.length > 2, "counts up in front");
    assert.equal(new Set(counted).size, counted.length);
    assert.deepEqual(await cpuReads(81.2), [], "same number, no writes");
    assert.deepEqual(await cpuReads(null), ["—"]);
    assert.deepEqual(await cpuReads(20), ["20%"], "nothing to count from");
    await page.evaluate(() => (document.body.dataset.motion = "off"));
    assert.deepEqual(await cpuReads(60), ["60%"]);
    await page.evaluate(() => {
      document.body.dataset.motion = "on";
      document.hasFocus = () => false;
    });
    assert.deepEqual(await cpuReads(30.5), ["31%"], "jumps behind");
    assert.deepEqual(await cpuReads(null), ["—"]);
    assert.deepEqual(await cpuReads(70), ["70%"]);
    await page.evaluate(() => delete document.hasFocus);
    assert.ok((await cpuReads(25)).length > 2, "counts again in front");
    await rail("Support");
    await page.getByText("Review the verification report").waitFor();
    await shot("chamber7");
    await rail("History");
    await view("Trusted sessions");
    await click("Save trusted session");
    await page.getByText("Trusted session saved locally.").waitFor();
    await page.evaluate(() => (window.example.hw.refresh = 120));
    await click("Rescan now");
    await page.getByText("120 Hz", { exact: true }).waitFor();
    await shot("trusted7");
    await page.evaluate(() => (window.example.hw.refresh = 240));
    await click("Rescan now");
    await page.getByLabel("Search Atrium").fill("Windows Game Mode");
    await page.getByLabel("Search Atrium").press("Enter");
    await page.locator(".pcCard").first().waitFor();
    const search = page.getByLabel("Search Atrium");
    for (const [old, heading] of [
      ["Monitoring", "Monitor"],
      ["PC settings", "Windows"],
      ["ChamberTech", "Support"],
      ["Last good match", "History"],
      ["Feature protection", "Windows"],
    ]) {
      await page.keyboard.press("Control+k");
      await page.keyboard.type(old);
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    }
    await search.fill("restore originals");
    await search.press("ArrowDown");
    await search.press("ArrowUp");
    await search.press("Enter");
    await page.getByRole("heading", { name: "History", exact: true }).waitFor();
    await rail("Windows");
    for (const topic of [
      "CPU & power",
      "Graphics",
      "Memory & storage",
      "Network & updates",
      "Input & latency",
      "Services & startup",
      "Privacy",
      "Personalization",
    ]) {
      await view(topic);
      await page.locator(".pcCard").first().waitFor();
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    }
    await click("Benchmark");
    const verdict = (text) =>
      page
        .locator(".labVerdict")
        .getByRole("heading", { name: text })
        .waitFor();
    const capture = (ms, run) => ({
      name: `run${run}.csv`,
      mimeType: "text/csv",
      buffer: Buffer.from(captureOf(ms, run)),
    });
    const importRuns = (...files) =>
      page.locator('input[accept=".csv"]').setInputFiles(files);
    await importRuns(capture(10, 1));
    await page.getByText(/^Before saved: 2,500 frames/).waitFor();
    await verdict("Not enough runs yet: 1 of 3 before, 0 of 3 after");
    // The same file again would look like a perfectly repeatable run.
    await importRuns(capture(10, 1));
    await page.getByText(/already in the run history/).waitFor();
    // Two runs without a scene note can't be compared, and the fix is one press away.
    await importRuns(capture(10, 2));
    await verdict("Can’t compare these runs: no scene note");
    await page
      .getByLabel("Scene", { exact: true })
      .fill("Dust2 demo, tick 4000");
    await click("Add my scene note to these runs");
    await verdict("Not enough runs yet: 2 of 3 before, 0 of 3 after");
    await importRuns(capture(10, 3));
    await verdict("Not enough runs yet: 3 of 3 before, 0 of 3 after");
    await importRuns(capture(8, 4), capture(8, 5), capture(8, 6));
    await verdict(/^Faster and smoother: average up 25% /);
    assert.equal(
      await page.locator(".labVerdict").getAttribute("data-tone"),
      "good",
    );
    await page.locator(".labFrames").getByText("Run 3").first().waitFor();
    await shot("benchmark6");
    // The same test, opened in Replay while it is still the current comparison.
    await click("See it in Replay");
    await page
      .getByRole("heading", { name: "Faster and smoother", exact: true })
      .waitFor();
    assert.equal(
      await page.locator(".railItem[aria-current]").innerText(),
      "Replay",
    );
    await shot("replay9");
    await rail("Benchmark");
    await click("New comparison");
    await verdict("Not enough runs yet: 0 of 3 before, 0 of 3 after");
    await page.evaluate(
      (csv) =>
        (window.captures = [
          { refuse: { kind: "denied", account: "DESKTOP\\O'Brien" } },
          { refuse: { kind: "cancelled" } },
          { csv },
        ]),
      captureOf(7, 7, 30),
    );
    await click("Record before");
    await page
      .getByRole("alert")
      .getByText(
        "Add-LocalGroupMember -SID S-1-5-32-559 -Member 'DESKTOP\\O''Brien'",
        {
          exact: false,
        },
      )
      .waitFor();
    await shot("benchmarkDenied8");
    await click("Record before");
    await page.getByText("Recording cancelled. Nothing was saved.").waitFor();
    await click("Record before");
    await page.getByText(/^Before saved: 4,286 frames in 30 seconds/).waitFor();
    await verdict("Not enough runs yet: 1 of 3 before, 0 of 3 after");
    await page
      .locator(".labRun")
      .first()
      .getByText(/recorded here · 30 seconds/)
      .waitFor();
    await click("Games");
    await page.locator(".game").last().click();
    await click("Pin to Home");
    await click("Unpin from Home");
    await click("Atrium home");
    assert.equal(
      await page.locator(".hardwareStrip").getByText("240 Hz").count(),
      1,
    );
    await page
      .getByRole("button", { name: /Review \d+ Windows changes/ })
      .click();
    assert.equal((await page.locator("dialog .reviewGroup").count()) > 0, true);
    assert.equal(await page.locator("dialog").getByText("Shadows").count(), 0);
    await page.keyboard.press("Escape");
    await home();
    await click("View system details");
    await shot("hardware5");
    await click("Close");
    await home();
    const chooseProfile = (label) =>
      page.getByLabel("Active profile").selectOption({ label });
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Personalized",
    );
    await chooseProfile("Esports");
    await click("Windows");
    await page.getByRole("button", { name: /Review \d+ changes/ }).click();
    // Presets never pick an unproven or risky setting, so there is nothing to consent to.
    assert.equal(await page.locator("dialog .pcConsent").count(), 0);
    assert.equal(
      await page.locator("dialog .evidenceIcon.unproven").count(),
      0,
    );
    assert.ok(
      await page.getByRole("button", { name: "Apply and verify" }).isEnabled(),
    );
    assert.equal(await page.locator("dialog .reviewGroup").count(), 8);
    await shot("wizEsportsReview");
    await click("Close");
    await openGroup("Gaming & input");
    await click("Windows Game Mode");
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Esports copy",
    );
    await chooseProfile("Esports");
    assert.equal(
      await page
        .getByRole("button", { name: "Windows Game Mode", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await click("Atrium home");
    await chooseProfile("Personalized");
    assert.equal(await page.evaluate(() => window.applied), undefined);
    // A shared profile can't switch a Windows protection unless the person importing it agrees.
    const shared = {
      name: "shared.atrium.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          format: 1,
          name: "From a friend",
          rules: [
            ["windows/game-mode-on", "auto"],
            ["windows/" + security, "auto"],
          ],
        }),
      ),
    };
    const importShared = async (allow) => {
      await click("Manage profiles");
      await page
        .locator('dialog input[type="file"][accept=".json"]')
        .setInputFiles(shared);
      const box = page.getByRole("group", {
        name: "This profile also asks to change Windows security",
      });
      await box.waitFor();
      if (allow) await box.getByRole("checkbox").check();
      else await shot("importSecurity8");
      await click("Import profile");
      return page.evaluate(
        (id) => JSON.parse(localStorage.profiles).at(-1).rules["windows/" + id],
        security,
      );
    };
    assert.equal(await importShared(false), "protect");
    assert.equal(await importShared(true), "auto");
    for (const name of ["From a friend 2", "From a friend"]) {
      await click("Manage profiles");
      await click("Remove " + name);
      await click("Remove profile");
      await click("Close");
    }
    await chooseProfile("Personalized");
    await click("Manage profiles");
    await shot("profiles5");
    await click("New profile");
    await page.getByPlaceholder("Profile name").fill("Tournament");
    await click("Create profile");
    await page.getByLabel("Active profile").selectOption("0");
    await click("Windows");
    await page.waitForTimeout(200);
    await page.screenshot({ path: ".tools/pc2.png" });
    const find = page.getByLabel("Search all PC settings");
    const filter = page.getByLabel("Filter PC settings");
    const choose = (name) => page.getByRole("button", { name, exact: true });
    await find.fill("Xbox game saves");
    assert.equal(await page.locator(".pcCard").count(), 1);
    await click("Disable Xbox game saves");
    await click("Review 2 changes");
    await page.getByText("Windows will ask", { exact: false }).waitFor();
    assert.ok(await choose("Apply and verify").isDisabled());
    await page.locator(".pcConsent input").check();
    assert.ok(await choose("Apply and verify").isEnabled());
    await page.screenshot({ path: ".tools/review3.png" });
    await click("Close");
    await click("Review 2 changes");
    assert.ok(await choose("Apply and verify").isDisabled());
    await click("Close");
    await click("Disable Xbox game saves");
    await find.fill("");
    await filter.selectOption("guide");
    assert.equal(await page.locator(".pcCard").count(), 12);
    assert.equal(await page.locator(".pcCard .choosePC").count(), 0);
    await filter.selectOption("blocked");
    assert.equal(await page.locator(".pcCard").count(), 1);
    assert.equal(await page.locator(".pcCard .choosePC").count(), 0);
    await click("Clear filters");
    await openGroup("Power & performance");
    await click("Keep the screen awake");
    await click("Five-minute OLED timeout");
    assert.equal(
      await choose("Keep the screen awake").getAttribute("aria-pressed"),
      "false",
    );
    await click("Five-minute OLED timeout");
    await filter.selectOption("pending");
    assert.equal(await page.locator(".pcCard").count(), 1);
    // Taking it out of the profile leaves it listed and inspected, so a second press undoes it.
    const about = page.locator(".inspector h2").first();
    const inspecting = await about.innerText();
    await click("Remove from profile");
    assert.equal(await about.innerText(), inspecting);
    assert.ok(
      await page.evaluate(() => document.activeElement !== document.body),
    );
    await page.locator(".inspector .profileToggle").click();
    await click("Review 1 change");
    assert.equal(await page.locator("dialog").getByText("Shadows").count(), 0);
    await click("Apply and verify");
    await results("1 change verified");
    await page.getByRole("heading", { name: "Windows", exact: true }).waitFor();
    await shot("results8");
    await click("Dismiss results");
    assert.equal(await page.locator(".results").count(), 0);
    await click("Atrium home");
    await home();
    const first = await page.evaluate(() => window.applied);
    assert.deepEqual(first.game, []);
    assert.equal(first.slug, "");
    assert.equal(first.windows.length, 1);
    await click("Undo last session");
    await page
      .getByRole("heading", { name: "Restore last session?" })
      .waitFor();
    await click("Close");
    await page.locator(".record summary").click();
    await page.locator(".record").getByText("Off → On").waitFor();
    await page.locator(".record").getByText("Verified").waitFor();
    await chooseProfile("Tournament");
    await click("Games");
    await shot("games5");
    await page.locator(".game").first().click();
    assert.equal(
      await page.locator(".railItem[aria-current]").innerText(),
      "Games",
    );
    await page
      .locator(".pcCard .rowPick")
      .filter({ hasText: /^Shadows/ })
      .click();
    await page.getByLabel("Shadows", { exact: true }).selectOption("protect");
    await page.screenshot({ path: ".tools/game2.png" });
    await page.getByRole("button", { name: /Review \d+ changes/ }).click();
    assert.equal(
      await page.locator("dialog").getByText("Windows Game Mode").count(),
      0,
    );
    await click("Apply and verify");
    await results(/^All \d+ changes verified$/);
    await page
      .getByRole("heading", { name: "Fortnite", exact: true })
      .waitFor();
    await click("Atrium home");
    await home();
    const result = await page.evaluate(() => window.applied);
    assert.equal(result.slug, "fortnite");
    assert.equal(result.game.length > 0, true);
    assert.deepEqual(result.windows, []);
    assert.equal(
      result.game.some((x) => x.id === "sg.ShadowQuality"),
      false,
    );
    // One pending Windows choice and one pending Fortnite setting were changed back after an
    // apply. Re-apply must send just those, not every other pending change in the profile.
    const reset = await page.evaluate(() => {
      const fixture = window.example;
      const rules = JSON.parse(localStorage.profiles)[
        +localStorage.profileIndex
      ].rules;
      const defaults = ["game-mode-on", "menu-delay-off", "min-animate"];
      const win = fixture.windows.find(
        (r) =>
          r.supported &&
          r.now !== r.want &&
          (rules["windows/" + r.id] ??
            (defaults.includes(r.id) ? "auto" : "protect")) === "auto",
      );
      const fortnite = fixture.games.find((g) => g.slug === "fortnite");
      const row = fortnite.rows.find(
        (r) =>
          r.supported &&
          r.now !== r.want &&
          rules["fortnite/" + r.id] !== "protect",
      );
      win.reset = true;
      row.reset = true;
      const pending = fortnite.rows.filter(
        (r) =>
          r.supported &&
          r.now !== r.want &&
          rules["fortnite/" + r.id] !== "protect",
      ).length;
      return { win: win.id, game: row.id, name: row.name, pending };
    });
    assert.ok(reset.pending > 1, "fixture needs other pending game settings");
    await click("Rescan");
    await page.getByText("Scan complete.").click();
    const panel = page.locator(".changedBack");
    await panel.getByText("Windows · 1 setting").waitFor();
    await panel.getByText("Fortnite · 1 setting").waitFor();
    await page
      .locator(".lounge .line.game")
      .getByText("1 setting changed back")
      .waitFor();
    await shot("changedBack");
    await panel.locator("button").filter({ hasText: "Windows" }).click();
    await page
      .getByRole("heading", { name: "Re-apply 1 change to Windows?" })
      .waitFor();
    await shot("changedBackReview");
    if (await page.locator(".pcConsent input").count())
      await page.locator(".pcConsent input").check();
    await click("Apply and verify");
    await results("1 change verified");
    const rewin = await page.evaluate(() => window.applied);
    assert.deepEqual(
      rewin.windows.map((x) => x.id),
      [reset.win],
    );
    assert.deepEqual(rewin.game, []);
    await panel.locator("button").filter({ hasText: "Fortnite" }).click();
    await page
      .getByRole("heading", { name: "Re-apply 1 change to Fortnite?" })
      .waitFor();
    assert.equal(
      await page
        .locator("dialog")
        .getByText(reset.name, { exact: true })
        .count(),
      1,
    );
    await click("Close");
    await home();
    await page.locator(".lounge .line.game").first().click();
    // Closing the dialog leaves reset-only mode: the full review is back.
    await page
      .locator(".pcCard")
      .filter({ hasText: reset.name })
      .getByText("Changed back")
      .waitFor();
    await page
      .getByRole("button", { name: "Review " + reset.pending + " changes" })
      .click();
    await page
      .getByRole("heading", {
        name: "Apply " + reset.pending + " changes to Fortnite?",
      })
      .waitFor();
    await click("Close");
    await click("Atrium home");
    await home();
    await panel.locator("button").filter({ hasText: "Fortnite" }).click();
    await page.evaluate((id) => (window.refuse = [id]), reset.game);
    await click("Apply and verify");
    await results("The change wasn’t verified");
    await page
      .locator(".results")
      .getByText("Windows kept the old value.")
      .waitFor();
    await shot("resultsRefused8");
    await page.evaluate(() => {
      window.refuse = [];
      window.undoNotes = [
        "Shadows changed after Atrium set it, so it was kept.",
      ];
    });
    await click("Undo these changes");
    await click("Restore");
    await results("Undo finished, with exceptions");
    await page
      .locator(".results")
      .getByText(/Shadows changed after/)
      .waitFor();
    assert.deepEqual(await page.evaluate(() => window.undone), {
      original: false,
      only: null,
      settings: null,
    });
    await click("Dismiss results");
    const regame = await page.evaluate(() => window.applied);
    assert.equal(regame.slug, "fortnite");
    assert.deepEqual(
      regame.game.map((x) => x.id),
      [reset.game],
    );
    await page.evaluate(() => {
      window.example.windows.forEach((r) => delete r.reset);
      window.example.games.forEach((g) =>
        g.rows.forEach((r) => delete r.reset),
      );
    });
    await page.setViewportSize({ width: 960, height: 680 });
    await chooseProfile("Tournament");
    await page.reload();
    await home();
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Tournament",
    );
    await click("Personalize");
    await click("Scan my PC");
    await shot("narrowWiz1");
    await click("Continue");
    await shot("narrowWiz2");
    await click("See my profile");
    await shot("narrowWiz3");
    await click("Cancel setup");
    await home();
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Tournament",
    );
    assert.equal(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      true,
    );
    await page.screenshot({ path: ".tools/narrow.png" });
    await click("Manage profiles");
    await click("Close");
    await click("Windows");
    await click("Games");
    await click("History");
    await page.getByRole("heading", { name: "History", exact: true }).waitFor();
    await shot("recovery5");
    await click("Settings");
    await page
      .getByRole("heading", { name: "Settings", exact: true })
      .waitFor();
    await shot("settings5");
    await page.getByRole("button", { name: /^Evidence library/ }).click();
    const library = page.locator("dialog.sources");
    await library.waitFor();
    await shot("sources9");
    const link = library.locator(".sourceLink").first();
    if (!(await link.isVisible()))
      await library.locator("summary").first().click();
    await link.click();
    assert.match(await page.evaluate(() => window.openedSource), /^https:\/\//);
    await click("Close");
    await click("Atrium home");
    await home();
    await click("Windows");
    await shot("narrowpc");
    const summaries = await page.locator(".pcGroup>summary").all();
    assert.equal(summaries.length, 9);
    for (const [index, summary] of summaries.entries()) {
      const isOpen = () => summary.evaluate((el) => el.parentElement.open);
      if (!(await isOpen())) await summary.click();
      await summary.locator("xpath=..").locator(".rowPick").first().click();
      if (!index) {
        await shot("pcOpen5");
        await click("System details");
        await click("Close");
      }
      await page.locator(".inspector .pcDetails summary").click();
      await summary.click();
      assert.equal(await isOpen(), false);
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    }
    // Simulate an existing 0.3 install. Use only this isolated page's storage.
    const old = {
      name: "Existing",
      rules: {
        "windows/game-mode-on": "protect",
        "fortnite/sg.ShadowQuality": "protect",
      },
    };
    await page.evaluate((p) => {
      localStorage.setItem("profiles", JSON.stringify([p]));
      localStorage.setItem("profileIndex", "0");
      localStorage.removeItem("oled");
    }, old);
    await page.reload();
    await home();
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Existing",
    );
    assert.equal(await page.locator(".profileSelect option").count(), 2);
    await click("Settings");
    await page.getByRole("button", { name: /Run setup again/ }).click();
    await page.evaluate(() => {
      window.failScan = true;
    });
    await click("Scan my PC");
    await page.getByText(/couldn’t finish the scan/).waitFor();
    await click("Retry scan");
    await answer("Do you use an OLED screen?", "Yes");
    await page.getByRole("button", { name: /A USB device cuts out/ }).click();
    await page
      .getByRole("switch", { name: /Automatic game detection/ })
      .click();
    await click("Continue");
    await click("See my profile");
    await page.getByRole("button", { name: /Esports/ }).click();
    await click("Save for later");
    await home();
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Esports",
    );
    await page.reload();
    await home();
    const state = await page.evaluate(() => ({
      profiles: JSON.parse(localStorage.profiles),
      detect: localStorage.detect,
      oled: JSON.parse(localStorage.oled),
      applied: window.applied,
    }));
    assert.equal(state.detect, "false");
    assert.equal(state.oled, "yes");
    assert.equal(state.applied, undefined);
    assert.deepEqual(state.profiles[0], old);
    assert.equal(
      state.profiles.filter((p) => p.preset === "esports").length,
      1,
    );
    const personal = state.profiles.find((p) => p.preset === "personal");
    assert.equal(personal.rules["fortnite/sg.ShadowQuality"], "protect");
    assert.equal(personal.rules["windows/power-processor"], "protect");
    assert.equal(personal.rules["windows/power-oled"], "auto");
    assert.equal(personal.rules["windows/power-usb"], "auto");
    assert.equal(personal.rules["windows/power-pcie"], "protect");
    await click("Windows");
    await openGroup("Power & performance");
    assert.equal(
      await choose("Five-minute OLED timeout").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await choose("Keep the screen awake").getAttribute("aria-pressed"),
      "false",
    );
    await click("Atrium home");
    await page.evaluate(() => {
      const fixture = window.example;
      fixture.games.forEach((g) => (g.found = false));
      fixture.windows.forEach((r) => {
        r.now = r.want;
        r.supported = !!r.want;
      });
      fixture.hw.cpu = "A very long processor name with many additional words";
      fixture.hw.gpus[0].name =
        "A long graphics card name with a lot of characters";
      fixture.hw.refresh = 540;
      fixture.hw.width = 3840;
      fixture.hw.height = 2160;
    });
    await click("Rescan");
    await page.getByText("Scan complete.").click();
    // The last test would still name a game, so this PC has none.
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (/^runs\d*\//.test(key)) localStorage.removeItem(key);
    });
    await page.reload();
    await home();
    await page.evaluate(() => {
      const fixture = window.example;
      fixture.games.forEach((g) => (g.found = false));
      fixture.windows.forEach((r) => {
        r.now = r.want;
        r.supported = !!r.want;
      });
    });
    await click("Rescan");
    await page.getByText("Scan complete.").click();
    await page.getByRole("heading", { name: "Find your game" }).waitFor();
    await rail("Replay");
    await page
      .getByRole("heading", { name: "Your first test starts here" })
      .waitFor();
    await shot("replayEmpty9");
    await rail("Home");
    await page
      .getByRole("button", { name: "View Windows settings", exact: true })
      .waitFor();
    await rail("Match Ready");
    await page
      .getByRole("button", { name: "Find games", exact: true })
      .waitFor();
    assert.ok(
      await page
        .getByRole("button", { name: "Start awake session" })
        .isDisabled(),
    );
    await rail("Home");
    await click("Manage profiles");
    await click("New profile");
    await page.getByPlaceholder("Profile name").fill("W".repeat(50));
    await click("Create profile");
    await home();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await shot("wideNames5");
    await click("Browse games");
    await page.getByRole("heading", { name: "Games", exact: true }).waitFor();
    await click("Atrium home");
    await home();
    await page.evaluate(() => {
      window.example.games.forEach((g) => (g.found = true));
      window.example.games[1].running = true;
      window.running = [window.example.games[1].slug];
    });
    await click("Rescan");
    await page.getByText("Scan complete.").click();
    await page.locator(".loungeHero").getByText("Running now").waitFor();
    await click("Game settings");
    await page.getByText(/Close .* and rescan to edit settings/).waitFor();
    await click("Atrium home");
    await home();
    await click("Personalize");
    await click("Atrium home");
    await home();
    assert.equal(await page.evaluate(() => window.applied), undefined);
    // How the startup animation ends, watched from before the first render.
    await page.addInitScript(() => {
      const seen = (window.arrival = {});
      new MutationObserver(() => {
        const cover = document.querySelector(".arrival");
        if (cover) seen.on ??= performance.now();
        if (cover?.classList.contains("leaving") && !seen.early)
          seen.early = {
            // Too soon for the fade to have finished: it must start from full.
            opacity: Number(getComputedStyle(cover).opacity),
            clickable: !cover.contains(document.elementFromPoint(640, 410)),
            home: !!document.querySelector(".loungeHero"),
            at: performance.now() - seen.on,
          };
        if (!cover && seen.on) seen.off ??= performance.now() - seen.on;
      }).observe(document, {
        subtree: true,
        childList: true,
        attributeFilter: ["class"],
      });
    });
    const start = async (options, ready) => {
      await page.evaluate((options) => {
        sessionStorage.start = JSON.stringify(options);
      }, options);
      await page.reload();
      await ready();
      await page.locator(".arrival").waitFor({ state: "detached" });
      return page.evaluate(() => window.arrival);
    };
    const paused = () =>
      page.getByRole("heading", { name: "Scan paused" }).waitFor();
    const normal = await start({}, home);
    assert.ok(normal.early, "Home was ready but the animation played in full");
    assert.ok(normal.early.opacity > 0.5, "The animation went without a fade");
    assert.ok(
      !normal.early.clickable,
      "A skip click reached Home during the fade",
    );
    assert.ok(normal.early.home && normal.early.at >= 280);
    // Home arrives while the full fade is running, which must not start over.
    const late = await start({ scan: 900 }, home);
    assert.ok(late.off && !late.early);
    const failed = await start({ fail: true }, paused);
    assert.ok(failed.off > 1000 && !failed.early);
    const slow = await start({ scan: 1800 }, home);
    assert.ok(slow.off < 1700 && !slow.early);
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.deepEqual(await start({}, home), {});
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // The first run plays in full in front of setup.
    await page.evaluate(() => localStorage.removeItem("complete"));
    const firstLaunch = await start({}, () =>
      page.getByRole("button", { name: "Scan my PC", exact: true }).waitFor(),
    );
    assert.ok(firstLaunch.off > 1000 && !firstLaunch.early);
    assert.deepEqual(errors, []);
    console.log("Passed offline fixture UI flow");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
