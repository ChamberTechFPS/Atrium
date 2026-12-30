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

run({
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
