// What Atrium says about the screen, the graphics card and a pending restart.
const assert = require("node:assert/strict");
const { openHome, run } = require("./ui-fixture.cjs");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const rail = (page, name) => button(page.locator(".rail"), name).click();
const readyRow = (page, name) =>
  page.locator(".readyCols button.line").filter({ hasText: name });
/** Opens Match Ready on a PC whose screen, and what Windows lists for it, are as given. */
async function matchReady(page, { refresh, maxRefresh, restart = false }) {
  await openHome(page);
  await page.evaluate(
    (changes) => {
      const { refresh, maxRefresh, restart } = changes;
      window.example.hw.refresh = refresh ?? 0;
      Object.assign(window.facts.display, { refresh, maxRefresh });
      Object.assign(window.pcState, { maxHz: maxRefresh, restart });
    },
    { refresh, maxRefresh, restart },
  );
  await button(page, "Rescan").click();
  await page.getByText("Scan complete.").waitFor();
  await rail(page, "Match Ready");
}

/** Comes back from Windows Settings. */
const returnTo = (page) =>
  page.evaluate(() => dispatchEvent(new Event("focus")));

run({
  "Coming back from Windows Settings updates every page": async (page) => {
    await matchReady(page, { refresh: 60, maxRefresh: 240, restart: true });
    const display = readyRow(page, "Windows display");
    await display.getByText("at 60 Hz").waitFor();
    await page.evaluate(() => {
      window.facts.display.refresh = 240;
      window.facts.cards[0].driver = "591.59";
      window.facts.restart = false;
      // A second full read would hide that the light one was enough.
      window.pcState = { restart: true, maxHz: 999 };
    });
    await returnTo(page);
    await display.getByText("2560 × 1440 at 240 Hz").waitFor();
    await display.getByLabel("Good").waitFor();
    await readyRow(page, "Windows restart").getByLabel("Good").waitFor();
    assert.doesNotMatch(await display.innerText(), /Windows lists/);
    await rail(page, "Home");
    await page.locator(".hardwareStrip").getByText("240 Hz").waitFor();
    await button(page, "View system details").click();
    await page.getByText("Driver 591.59").first().waitFor();
  },
  "Nothing is read while a scan runs, and the first read after it counts":
    async (page) => {
      await matchReady(page, { refresh: 60, maxRefresh: 240 });
      const display = readyRow(page, "Windows display");
      await display.getByText("at 60 Hz").waitFor();
      await page.evaluate(() => {
        const { invoke } = window.__TAURI_INTERNALS__;
        window.order = [];
        window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
          if (cmd === "scan") {
            window.order.push("scan starts");
            await new Promise((done) => (window.finishScan = done));
            window.order.push("scan ends");
          }
          if (cmd === "checkup") window.order.push("read");
          return invoke(cmd, args);
        };
      });
      await button(page, "Rescan").click();
      await page.waitForFunction(() => window.finishScan);
      await returnTo(page);
      await page.evaluate(() => {
        window.facts.display.refresh = 240;
        window.finishScan();
      });
      await display.getByText("at 240 Hz").waitFor();
      assert.deepEqual(await page.evaluate(() => window.order), [
        "scan starts",
        "scan ends",
        "read",
      ]);
    },
  "The check-up mentions other monitors calmly": async (page) => {
    await openHome(page);
    const checkup = page.locator(".checkup");
    await checkup.getByText("2 things to fix").waitFor();
    await page.evaluate(() => {
      const main = window.facts.display;
      Object.assign(main, { refresh: 60, maxRefresh: 60 });
      window.facts.otherDisplays = [
        { ...main, name: "LG ULTRAGEAR", maxRefresh: 240 },
      ];
    });
    await returnTo(page);
    await checkup
      .getByText("Your LG ULTRAGEAR runs at 60 Hz but supports 240 Hz")
      .waitFor();
    await checkup.getByText("1 thing to fix").waitFor();
    await checkup.getByText("Your fastest screen isn’t the main one").click();
    await button(checkup, "Open display settings").click();
    assert.equal(await page.evaluate(() => window.settingsPage), "monitors");
  },
  "A setting that needs your monitor says so on another screen": async (
    page,
  ) => {
    await openHome(page);
    await page.evaluate(() => {
      const fortnite = window.example.games.find((g) => g.slug === "fortnite");
      const limit = fortnite.rows.find(({ id }) => id === "FrameRateLimit");
      const issue = "Make your own monitor the main screen, then scan again.";
      Object.assign(limit, { want: "", supported: false, issue });
    });
    await button(page, "Rescan").click();
    await page.getByText("Scan complete.").waitFor();
    await button(page, "Game settings").click();
    await page.getByRole("button", { name: /^Frame rate limit/i }).click();
    await page.getByText("Make your own monitor the main screen").waitFor();
    assert.equal(await page.getByText("Atrium recommends").count(), 0);
  },
  "Match Ready opens the Windows page that can fix a finding": async (page) => {
    await matchReady(page, { refresh: 60, maxRefresh: 240, restart: true });
    const display = readyRow(page, "Windows display");
    await display.getByText("Windows lists up to 240 Hz").waitFor();
    await display.click();
    assert.equal(await page.evaluate(() => window.settingsPage), "display");
    const restart = readyRow(page, "Windows restart");
    await restart.getByText("waiting for a restart").waitFor();
    await restart.click();
    assert.equal(await page.evaluate(() => window.settingsPage), "update");
    await page.getByRole("heading", { name: "Match Ready" }).waitFor();
  },
  "Match Ready never calls an unknown refresh rate good": async (page) => {
    await matchReady(page, { refresh: null, maxRefresh: null });
    const display = readyRow(page, "Windows display");
    await display.getByText("Windows didn’t report the refresh rate").waitFor();
    assert.doesNotMatch(await display.innerText(), /\b0 Hz/);
    assert.equal(await display.getByLabel("Good").count(), 0);
    await display.getByLabel("For information").waitFor();
  },
});
