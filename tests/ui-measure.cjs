// Benchmark, Replay and Monitor: recordings, imports and what happens when they overlap.
const assert = require("node:assert/strict");
const { captureOf, openHome, run } = require("./ui-fixture.cjs");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const rail = (page, name) =>
  page.locator(".rail").getByRole("button", { name, exact: true }).click();
const says = (page, text) =>
  page.locator(".labRecorder").getByText(text).first().waitFor();
const gamePicker = (page) => page.locator(".labField select");
const chip = (page) => page.locator(".deskbar .recorderChip");

/** A saved run of 30 seconds, the way Benchmark stores one. */
const saved = (side, fps, more) => ({
  fps,
  low: fps * 0.7,
  count: Math.round(fps * 30),
  seconds: 30,
  basis: "screen",
  metric: "MsBetweenPresents",
  usual: 1000 / fps,
  longest: 1500 / fps,
  side,
  included: true,
  scenario: "Demo",
  note: "",
  profile: "",
  at: new Date(Date.now() - 60_000).toISOString(),
  source: "Live",
  setup: {},
  ...more,
});
const three = (side, fps, more) =>
  [0, 0.1, 0.2].map((extra) => saved(side, fps + extra, more));

const runsOf = (page, exe = "cs2.exe") =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "[]"),
    "runs7/" + exe,
  );
const speeds = async (page, exe) =>
  (await runsOf(page, exe)).map(({ fps }) => Math.round(fps));

/** Opens Benchmark with these saved runs, and these recordings to come. */
async function openBenchmark(page, { runs = {}, captures = [] } = {}) {
  await openHome(
    page,
    Object.fromEntries(
      Object.entries(runs).map(([exe, list]) => [
        "runs7/" + exe,
        JSON.stringify(list),
      ]),
    ),
  );
  await page.evaluate((list) => (window.captures = list), captures);
  await rail(page, "Benchmark");
  await page.getByLabel("Scene", { exact: true }).fill("Demo");
}
const recording = (ms, wobble, more) => ({
  csv: captureOf(ms, wobble, 30),
  ...more,
});
const csvFile = (ms, wobble) => ({
  name: `run${wobble}.csv`,
  mimeType: "text/csv",
  buffer: Buffer.from(captureOf(ms, wobble)),
});
const importRuns = (page, ...files) =>
  page.locator('input[accept=".csv"]').setInputFiles(files);
/** Makes every file take this long to read, like a large capture does. */
const slowFiles = (page, ms) =>
  page.evaluate((ms) => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise((done) => setTimeout(done, ms));
      return read.call(this);
    };
  }, ms);
const finish = (page) => page.evaluate(() => window.finishCapture());
const fillStorage = (page) =>
  page.evaluate(() => {
    for (let size = 1 << 20, i = 0; size;)
      try {
        localStorage.setItem("full" + i++, "x".repeat(size));
      } catch {
        size >>= 1;
      }
  });
const freeStorage = (page) =>
  page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("full")) localStorage.removeItem(key);
  });

run({
  "setup during a recording loses nothing": async (page) => {
    await openBenchmark(page, { captures: [recording(7, 1, { hold: true })] });
    await button(page, "Record before").click();
    await says(page, "Stay in the game until the second tone.");
    await rail(page, "Home");
    await button(page, "Personalize").first().click();
    await button(page, "Atrium home").click();
    await rail(page, "Benchmark");
    await says(page, "Stay in the game until the second tone.");
    await finish(page);
    await says(page, /^Before saved/);
    await importRuns(page, csvFile(10, 2));
    await page.locator(".labRun").nth(1).waitFor();
    assert.deepEqual(await speeds(page), [99, 141]);
  },

  "an import belongs to the game it started with": async (page) => {
    await openBenchmark(page, {
      runs: { "cod.exe": [saved("Before", 200), saved("Before", 201)] },
    });
    await slowFiles(page, 500);
    await importRuns(page, csvFile(10, 1), csvFile(10, 2));
    assert.ok(await gamePicker(page).isDisabled());
    assert.ok(await button(page, "Record before").isDisabled());
    await says(page, "Before saved: 2 runs.");
    assert.deepEqual(await speeds(page), [99, 99]);
    assert.deepEqual(await speeds(page, "cod.exe"), [200, 201]);
    await gamePicker(page).selectOption("cod.exe");
    await page.locator(".labRun input").first().uncheck();
    assert.deepEqual(await speeds(page, "cod.exe"), [200, 201]);
  },

  "a recording can’t start while an import still reads": async (page) => {
    await openBenchmark(page, { captures: [recording(7, 1)] });
    await slowFiles(page, 400);
    await importRuns(page, csvFile(10, 2));
    // Waits until the button works again.
    await button(page, "Record before").click();
    await page.locator(".labRun").nth(1).waitFor();
    assert.deepEqual(await speeds(page), [141, 99]);
  },

  "a run keeps the setup the recorder read, not the last scan’s": async (
    page,
  ) => {
    const before = { refresh: 60, driver: "560.09" };
    const after = { refresh: 0, driver: "570.10", windows: null };
    await openBenchmark(page, {
      captures: [
        ...[1, 2, 3].map((i) => recording(10, i, before)),
        ...[4, 5].map((i) => recording(7, i, { ...before, ...after })),
        recording(7, 6, { ...before, refresh: 240 }),
      ],
    });
    for (const side of ["before", "after"])
      for (let i = 1; i <= 3; i++) {
        await button(page, "Record " + side).click();
        await page
          .locator(".labRun")
          .nth(side === "before" ? i - 1 : i + 2)
          .waitFor();
      }
    await page
      .getByRole("heading", {
        name: "Can’t compare these runs: different refresh rates and different graphics drivers",
      })
      .waitFor();
    const setups = (await runsOf(page)).map(({ setup }) => setup);
    assert.deepEqual(setups[1], {
      driver: "570.10",
      game: "Steam build 123",
      resolution: "2560 × 1440",
    });
    assert.equal(setups[5].refresh, 60);
  },

  "a game asked for during a recording opens when it ends": async (page) => {
    await openBenchmark(page, {
      runs: {
        "cod.exe": [...three("After", 220), ...three("Before", 200)],
      },
      captures: [recording(7, 1, { hold: true })],
    });
    await button(page, "Record before").click();
    await rail(page, "Replay");
    await button(page, "Open in Benchmark").click();
    const game = gamePicker(page);
    assert.equal(await game.inputValue(), "cs2.exe");
    await says(page, "Call of Duty opens when this is done.");
    await finish(page);
    await page.locator(".labRun").nth(5).waitFor();
    assert.equal(await game.inputValue(), "cod.exe");
    await says(page, /^Counter-Strike 2: Before saved/);
    assert.deepEqual(await speeds(page), [141]);
    assert.equal((await speeds(page, "cod.exe")).length, 6);
    // The request is used up, so a later choice stays.
    await game.selectOption("cs2.exe");
    await rail(page, "Home");
    await rail(page, "Benchmark");
    assert.equal(await game.inputValue(), "cs2.exe");
  },

  "a run that doesn’t fit in storage is kept until it does": async (page) => {
    await openBenchmark(page, { captures: [recording(7, 1, { hold: true })] });
    await button(page, "Record before").click();
    await says(page, "Stay in the game until the second tone.");
    await fillStorage(page);
    await finish(page);
    await says(page, /Storage is full.*isn’t saved yet/);
    await button(page, "Try saving again").click();
    await says(page, /Storage is full.*isn’t saved yet/);
    // Nobody should play a scene that can't be saved.
    await freeStorage(page);
    await button(page, "Try saving again").click();
    await says(page, /^Before saved/);
    assert.deepEqual(await speeds(page), [141]);
    await fillStorage(page);
    await button(page, "Record before").click();
    await says(page, "Storage is full. Export your runs, then remove some.");
    assert.equal(await page.locator(".labProgress").count(), 0);
  },

  "a copy that fails says so": async (page) => {
    const denied = { refuse: { kind: "denied", account: "PC\\Me" } };
    await openBenchmark(page, { captures: [denied] });
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error("blocked");
      };
    });
    await button(page, "Record before").click();
    await button(page, "Copy").click();
    await page
      .locator(".labGuide")
      .getByText(/Couldn’t copy/)
      .first()
      .waitFor();
  },

  "tones let the sound device sleep, and a failure sounds different": async (
    page,
  ) => {
    await openBenchmark(page, {
      captures: [
        recording(7, 1),
        { refuse: { kind: "failed", message: "Lost some data." } },
        { refuse: { kind: "cancelled" } },
      ],
    });
    await page.evaluate(() => {
      window.tones = [];
      window.sound = "off";
      const param = () => ({
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      });
      window.AudioContext = class {
        currentTime = 0;
        resume = async () => (window.sound = "on");
        suspend = async () => (window.sound = "off");
        createGain = () => ({ gain: param(), connect: (next) => next });
        createOscillator = () => ({
          frequency: param(),
          connect: (next) => next,
          start() {
            window.tones.push(this.frequency.value);
          },
          stop() {
            setTimeout(() => this.onended?.(), 50);
          },
        });
      };
    });
    const heard = () =>
      page.evaluate(
        () =>
          new Promise((done) =>
            setTimeout(() => done([window.tones.splice(0), window.sound]), 200),
          ),
      );
    await button(page, "Record before").click();
    await says(page, /^Before saved/);
    assert.deepEqual(await heard(), [[880, 587], "off"]);
    await button(page, "Record before").click();
    await says(page, "Lost some data.");
    const [[, ...low], sound] = await heard();
    assert.equal(low.length, 2);
    assert.ok(low.every((frequency) => frequency < 300));
    assert.equal(sound, "off");
    await button(page, "Record before").click();
    await says(page, "Recording cancelled. Nothing was saved.");
    assert.deepEqual(await heard(), [[880], "off"]);
  },

  "every page shows what the recorder is doing": async (page) => {
    await openBenchmark(page, {
      captures: [
        recording(7, 1, { hold: true }),
        { hold: true, refuse: { kind: "failed", message: "Lost some data." } },
      ],
    });
    await button(page, "Record before").click();
    await rail(page, "Home");
    await chip(page).getByText("Recording Counter-Strike 2").waitFor();
    await finish(page);
    await chip(page).getByText("Before 1 of 3 saved").waitFor();
    // A page that opens later still shows it, and Benchmark takes it down.
    await rail(page, "Windows");
    await chip(page).getByRole("button").click();
    await says(page, /^Before saved/);
    await rail(page, "Home");
    assert.equal(await chip(page).getByRole("button").count(), 0);
    await rail(page, "Benchmark");
    await button(page, "Record before").click();
    await rail(page, "Home");
    await finish(page);
    await chip(page).getByText("Recording failed").click();
    await says(page, "Lost some data.");
  },

  "a series records the missing runs and keeps what it finished": async (
    page,
  ) => {
    await openBenchmark(page, {
      captures: [
        ...[1, 2, 3, 4].map((i) => recording(7, i)),
        { refuse: { kind: "failed", message: "Lost some data." } },
        recording(7, 6),
      ],
    });
    await page.clock.install();
    const pause = () => page.getByText("Reset the scene").first().waitFor();
    const skipPause = async () => {
      await pause();
      await page.clock.fastForward(20_000);
    };
    await button(page, "Record 3 runs").click();
    await pause();
    // Saved right away, not at the end of the series.
    assert.equal((await runsOf(page)).length, 1);
    await page.getByText("Run 2 of 3.", { exact: false }).waitFor();
    await skipPause();
    await page.locator(".labRun").nth(1).waitFor();
    await pause();
    await button(page, "Cancel").click();
    await says(
      page,
      "Recording cancelled. The 2 runs before it are still saved.",
    );
    await page.clock.fastForward(60_000);
    assert.equal((await runsOf(page)).length, 2);
    // One missing run needs no series. The third one completes this side.
    assert.equal(await page.getByRole("button", { name: /runs$/ }).count(), 0);
    await button(page, "Record before").click();
    await button(page, "Record 3 runs").click();
    await skipPause();
    await says(page, "Lost some data. The run before it is still saved.");
    assert.deepEqual(
      (await runsOf(page)).map(({ side }) => side),
      ["After", "Before", "Before", "Before"],
    );
    await button(page, "Record 2 more runs").waitFor();
  },

  "a kept change becomes the start of the next test": async (page) => {
    await openBenchmark(page, {
      runs: { "cs2.exe": [...three("After", 220), ...three("Before", 200)] },
      captures: [1, 2, 3].map((i) => recording(4, i)),
    });
    await button(page, "Keep this change and test another").click();
    const verdict = page.locator(".labVerdict");
    await verdict
      .getByRole("heading", { name: /3 of 3 before, 0 of 3 after$/ })
      .waitFor();
    await verdict.getByText(/after runs of an earlier test/).waitFor();
    for (let i = 1; i <= 3; i++) {
      await button(page, "Record after").click();
      await page
        .locator(".labRun")
        .nth(8 + i)
        .waitFor();
    }
    await verdict.getByRole("heading", { name: /^Faster/ }).waitFor();
    await button(page, "See it in Replay").click();
    await page
      .locator(".replayDetail")
      .getByText(/after runs of an earlier test/)
      .first()
      .waitFor();
    // The finished test is still there with its own six runs.
    await page.locator(".replayTimeline button").nth(1).click();
    await page.getByRole("heading", { name: "3 runs after" }).waitFor();
    assert.equal(
      await page
        .locator(".replayDetail")
        .getByText(/earlier test/)
        .count(),
      0,
    );
  },

  "a changed PC is named before the next recording": async (page) => {
    const setup = { refresh: 60, driver: "560.09" };
    const newDriver = { refresh: 60, driver: "570.10" };
    await openBenchmark(page, {
      runs: { "cs2.exe": three("Before", 200, { setup }) },
      captures: [recording(7, 1, newDriver)],
    });
    // The PC the scan found: 240 Hz.
    await page.evaluate(() => {
      window.facts.display.refresh = 240;
      window.facts.cards[0].driver = "565.01";
      window.dispatchEvent(new Event("focus"));
    });
    const line = page.locator(".labChanged");
    await line.getByText(/drivers \(560\.09 before, 565\.01 now\)/).waitFor();
    assert.doesNotMatch(await line.innerText(), /refresh/);
    // What the recorder read is newer than the last scan.
    await button(page, "Record after").click();
    await line.getByText(/drivers \(560\.09 before, 570\.10 now\)/).waitFor();
    assert.doesNotMatch(await line.innerText(), /refresh/);
    await button(page, "New comparison").click();
    assert.equal(await line.count(), 0);
  },

  "missing permission shows its guide before a recording, a doubt doesn’t":
    async (page) => {
      await openBenchmark(page);
      const guide = page.getByRole("alert");
      for (const access of [undefined, null, {}, { allowed: true }]) {
        await page.evaluate((access) => (window.access = access), access);
        await rail(page, "Home");
        await rail(page, "Benchmark");
        await page.waitForTimeout(100);
        assert.equal(await guide.count(), 0);
      }
      await page.evaluate(
        () => (window.access = { allowed: false, account: "PC\\Me" }),
      );
      await rail(page, "Home");
      await rail(page, "Benchmark");
      await guide
        .getByText("Windows doesn’t let your account record yet")
        .waitFor();
      await guide.getByText(/-Member 'PC\\Me'/).waitFor();
      assert.ok(await button(page, "Record before").isEnabled());
    },

  "a disabled main button doesn’t light up": async (page) => {
    await openBenchmark(page);
    const primary = button(page, "Record before");
    /** The background once it has stopped changing. The room's light fades in with the page. */
    const color = () =>
      primary.evaluate(async (el) => {
        const read = () => getComputedStyle(el).backgroundColor;
        for (let seen; seen !== read();) {
          seen = read();
          await new Promise((done) => setTimeout(done, 250));
        }
        return read();
      });
    await primary.evaluate((el) => (el.disabled = true));
    const idle = await color();
    await primary.hover({ force: true });
    assert.equal(await color(), idle);
  },

  "Monitor only reports readings that failed": async (page) => {
    await openHome(page);
    await rail(page, "Monitor");
    const title = page.locator(".workNote strong");
    const seen = (text) => page.locator(".chart").getByText(text).first();
    await seen("25%").waitFor();
    await page.evaluate(() => {
      window.readTime = 300;
      window.titles = [];
      new MutationObserver(() =>
        window.titles.push(
          document.querySelector(".workNote strong").textContent,
        ),
      ).observe(document.querySelector("main"), {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await button(page, "Pause").click();
    await button(page, "Resume").click();
    const reads = await page.evaluate(() => window.reads);
    await page.waitForFunction((reads) => window.reads > reads + 1, reads);
    const titles = await page.evaluate(() => window.titles);
    assert.ok(titles.includes("Paused"));
    assert.ok(!titles.includes("Readings unavailable"));
    await page.evaluate(() => (window.failRead = true));
    await title.getByText("Readings unavailable").waitFor();
    await seen("—").waitFor();
  },
});
