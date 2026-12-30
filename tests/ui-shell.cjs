// First steps, setup, Home, the Playbook page and search, each against the example PC.
const assert = require("node:assert/strict");
const { data, openHome, run } = require("./ui-fixture.cjs");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) =>
  page.getByRole("heading", { name, exact: true });
const rail = (page, name) =>
  page.locator(".rail").getByRole("button", { name, exact: true }).click();
const read = (page, key) =>
  page.evaluate((key) => JSON.parse(localStorage[key] ?? "null"), key);
/** Starts the app again with a slow or failing scan. */
async function restart(page, options) {
  await page.evaluate((options) => {
    sessionStorage.start = JSON.stringify(options);
  }, options);
  await page.reload();
  await page.locator(".arrival").waitFor({ state: "detached" });
}
const file = (text, name = "profile.json") => ({
  name,
  mimeType: "application/json",
  buffer: Buffer.from(text),
});
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const tests = {
  async "a scan that fails after setup was left can be tried again"(page) {
    await restart(page, { scan: 1200, fail: true });
    await button(page, "Scan my PC").click();
    await button(page, "Atrium home").click();
    await heading(page, "Reading your PC…").waitFor();
    await heading(page, "Scan paused").waitFor();
    await button(page, "Retry scan").click();
    await heading(page, "Home").waitFor();
  },

  async "a repeated setup scan that fails after leaving says so on Home"(page) {
    await openHome(page);
    await button(page, "Personalize").click();
    await page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
        if (cmd !== "scan") return invoke(cmd, args);
        await new Promise((done) => setTimeout(done, 500));
        throw Error("Test scan failed");
      };
    });
    await button(page, "Scan my PC").click();
    await button(page, "Atrium home").click();
    await page
      .locator(".notice")
      .getByText(/couldn’t finish the scan/)
      .waitFor();
  },

  async "a bad profile file is explained inside the dialog"(page) {
    await openHome(page);
    await button(page, "Manage profiles").click();
    const dialog = page.getByRole("dialog");
    const picker = dialog.locator('input[type="file"]');
    await picker.setInputFiles(file("{}"));
    await dialog
      .getByRole("status")
      .getByText("Choose an Atrium profile file.")
      .waitFor();
    assert.equal(await page.locator("main .notice").count(), 0);
  },

  async "files can be imported during a scan, or the button says they can't"(
    page,
  ) {
    await restart(page, { scan: 1500 });
    await openHome(page);
    await rail(page, "Settings");
    await button(page, "Rescan").click();
    assert.ok(await page.locator('main input[type="file"]').isDisabled());
    await page.getByRole("button", { name: /^Profiles/ }).click();
    const valid = { format: 1, name: "Shared", rules: [] };
    await page
      .getByRole("dialog")
      .locator('input[type="file"]')
      .setInputFiles(file(JSON.stringify(valid)));
    await heading(page, "Import Shared?").waitFor();
    await page.getByText("Scan complete.").waitFor();
    assert.ok(await page.locator('main input[type="file"]').isEnabled());
  },

  async "running setup again starts from the earlier answers"(page) {
    const usb = page.getByRole("button", { name: /A USB device cuts out/ });
    const edge = page
      .getByRole("group", { name: "Microsoft Edge" })
      .getByRole("button", { name: "No", exact: true });
    await button(page, "Scan my PC").click();
    await usb.click();
    await button(page, "Continue").click();
    await edge.click();
    await button(page, "See my profile").click();
    await button(page, "Save for later").click();
    await heading(page, "Home").waitFor();
    await page.reload();
    await button(page, "Personalize").click();
    await button(page, "Scan my PC").click();
    assert.equal(await usb.getAttribute("aria-pressed"), "true");
    await button(page, "Continue").click();
    assert.equal(await edge.getAttribute("aria-pressed"), "true");
    await button(page, "See my profile").click();
    await button(page, "Save for later").click();
    await heading(page, "Home").waitFor();
    const names = (await read(page, "profiles")).map(({ name }) => name);
    assert.ok(names.includes("Personalized"));
    assert.ok(!names.includes("Personalized 2"), String(names));
  },

  async "setup stays away once the Playbook is reviewed"(page) {
    await button(page, "Explore dashboard").click();
    await rail(page, "Playbook");
    await button(page, "6 Review").click();
    await page.getByRole("button", { name: /^Review \d+ changes$/ }).click();
    await button(page, "Close").click();
    await page.reload();
    await heading(page, "Home").waitFor();
  },

  async "setup stays away once something was applied"(page) {
    await button(page, "Explore dashboard").click();
    await page
      .getByRole("button", { name: /^Review \d+ Windows changes?$/ })
      .click();
    await button(page, "Apply and verify").click();
    await page.locator(".results").waitFor();
    await page.reload();
    await heading(page, "Home").waitFor();
  },

  async "going back in setup keeps the Esports choice"(page) {
    const esports = page.getByRole("button", { name: /^Esports/ });
    await button(page, "Scan my PC").click();
    await button(page, "Continue").click();
    await button(page, "See my profile").click();
    await esports.click();
    await button(page, "Back").click();
    await button(page, "See my profile").click();
    assert.equal(await esports.getAttribute("aria-pressed"), "true");
  },

  async "an unverified change has the same warning colour on Home and History"(
    page,
  ) {
    await openHome(page);
    await page.evaluate(() => (window.refuse = ["game-mode-on"]));
    await page.getByRole("button", { name: /^Review \d+ Windows/ }).click();
    await button(page, "Apply and verify").click();
    await page.locator(".results").waitFor();
    const colour = () =>
      page
        .locator(".record .attention")
        .first()
        .evaluate((el) => getComputedStyle(el).color);
    await rail(page, "Home");
    await page.locator(".record summary").first().click();
    const home = await colour();
    await rail(page, "History");
    assert.equal(home, await colour());
  },

  async "setup and long game names fit when Atrium is zoomed in"(page) {
    await page.setViewportSize({ width: 480, height: 341 });
    await button(page, "Scan my PC").click();
    for (const next of ["Continue", "See my profile", "Save for later"]) {
      await button(page, next).waitFor();
      assert.ok(await fits(page), "sideways scrolling before " + next);
      const width = await page
        .locator(".questions")
        .evaluate((el) => el.clientWidth);
      assert.ok(width > 380, `questions are ${width}px wide`);
      await button(page, next).click();
    }
    await heading(page, "Home").waitFor();
    assert.equal(
      await page
        .locator(".loungeHero h2")
        .evaluate((el) => getComputedStyle(el).whiteSpace),
      "normal",
    );
  },
};

module.exports = tests;
if (require.main === module) run(tests);
