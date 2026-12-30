// History: changes that can't be undone, and originals that can come back from any session.
const assert = require("node:assert/strict");
const { openHome, run } = require("./ui-fixture.cjs");

const row = (id, before, after) => ({ id, before, after, status: "Verified" });
/** Opens History on a PC with these sessions, newest first. */
async function openHistory(page, { history, original, blocked = [] }) {
  await openHome(page);
  await page.evaluate((saved) => Object.assign(window.example, saved), {
    history,
    original,
    blocked,
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Rescan");
  await page.getByText("Scan complete.").waitFor();
  await click("History");
  await page.getByRole("heading", { name: "History", exact: true }).waitFor();
}
const windows = (at, ...ids) => ({
  at,
  changes: ids.map((id) => ({ id, before: "0", after: "1" })),
  report: ids.map((id) => row(id, "Off", "On")),
});

run({
  "a blocked change can be forgotten and shows what it held": async (page) => {
    await openHistory(page, {
      history: [windows(2, "power-display"), windows(1, "game-mode-on")],
      original: ["game-mode-on", "power-display"],
      blocked: [
        {
          id: "power-display",
          why: "This belongs to another power plan. Switch back to that plan and undo again, or forget this change in History.",
          saved: ["900 sec"],
        },
      ],
    });
    const section = page.getByRole("region", {
      name: "Can’t be undone right now",
    });
    await section.getByText(/belongs to another power plan/).waitFor();
    await page.screenshot({ path: ".tools/blocked.png", fullPage: true });
    const forget = section.getByRole("button", {
      name: "Forget this change: Keep the screen awake",
    });
    await forget.click();
    const dialog = page.getByRole("dialog", {
      name: "Forget the change to Keep the screen awake?",
    });
    await dialog.getByText("900 sec").waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: ".tools/forget.png" });
    // Nothing happens until it is confirmed, and the button keeps the focus.
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.forgotten), undefined);
    assert.ok(await forget.evaluate((b) => b === document.activeElement));
    await forget.click();
    await dialog.getByRole("button", { name: "Forget this change" }).click();
    await page.getByText(/Atrium forgot its change to/).waitFor();
    assert.equal(await page.evaluate(() => window.forgotten), "power-display");
    assert.equal(await section.count(), 0);
    // The older session is the newest one now.
    assert.equal(await page.locator("details.record").count(), 1);
    await page.getByRole("button", { name: "Undo this change" }).waitFor();
  },

  "one setting or game goes back to its original from an older session": async (
    page,
  ) => {
    const shadows = "sg.ShadowQuality";
    const game = (at) => ({
      at,
      changes: [{ id: "fortnite" }],
      report: [
        { ...row("fortnite", "Epic", "Off"), key: shadows, label: "Shadows" },
        { ...row("fortnite", "On", "Off"), key: "bUseVSync", label: "V-Sync" },
      ],
    });
    await openHistory(page, {
      history: [
        windows(3, "game-mode-on"),
        windows(2, "menu-delay-off", "min-animate"),
        game(1),
      ],
      // One of the older settings has no original left.
      original: ["fortnite", "game-mode-on", "menu-delay-off"],
    });
    const records = page.locator("details.record");
    const restore = page.getByRole("button", { name: /^Restore original: / });
    assert.equal(await restore.count(), 0, "older sessions start closed");
    await records.nth(1).locator("summary").first().click();
    await records.nth(2).locator("summary").first().click();
    // One for the setting, and one for the game instead of one per value.
    assert.equal(await restore.count(), 2);
    assert.equal(await records.nth(0).getByText("Restore original").count(), 0);
    await page.screenshot({ path: ".tools/restore.png", fullPage: true });

    const confirm = async (button, title, settings) => {
      await button.click();
      const dialog = page.getByRole("dialog", { name: title });
      await dialog.getByText(/before Atrium’s first change/).waitFor();
      await dialog.getByRole("button", { name: "Restore" }).click();
      await page.locator(".results").waitFor();
      assert.deepEqual(await page.evaluate(() => window.undone), {
        original: false,
        only: null,
        settings,
      });
    };
    const fortnite = page.getByRole("button", {
      name: "Restore original: Fortnite",
    });
    await confirm(fortnite, "Restore Fortnite settings?", ["fortnite"]);
    assert.equal(await restore.count(), 1);
    const [setting] = await restore.all();
    await confirm(setting, /^Restore /, ["menu-delay-off"]);
    assert.equal(await restore.count(), 0);
  },
});
