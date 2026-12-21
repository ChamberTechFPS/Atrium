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
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 820 },
    });
    page.setDefaultTimeout(4000);
    const errors = [];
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
      window.example = fixture;
      window.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args) => {
          if (cmd === "scan" && window.failScan) {
            window.failScan = false;
            throw Error("Test scan failed");
          }
          if (cmd === "scan") return fixture;
          if (cmd === "running") return [];
          if (cmd === "inventory") return {apps:[["Sample app","1.0","Vendor"]],startup:[["Example","PC"]],drivers:[["Sample GPU","123","Graphics","Vendor"]],helpers:["obs64.exe"],maxHz:240,scheme:"381b4222",disk:[100e9,200e9],restart:false};
          if (cmd === "session_status") return "";
          if (cmd === "telemetry") return {cpu:25,memory:42,gpu:35,total:32e9,free:18e9,source:"AC power"};
          if (cmd === "playbook") return {present:true,hasReport:true,receipt:{version:"1.4.0",mode:"Traditional",schema:1,options:[]},report:{version:"1.4.0",summary:{total:10,failed:0,warnings:1}}};
          if (cmd === "apply") {
            window.applied = args;
            if (args.windows.length) {
              const [change] = args.windows;
              fixture.history.unshift({
                at: Date.now() / 1000,
                changes: [{ id: change.id }],
                report: [
                  {
                    id: change.id,
                    before: change.now,
                    after: change.value,
                    status: "Verified",
                  },
                ],
              });
              fixture.windows[0].now = change.value;
            }
            return [];
          }
          throw Error(cmd);
        },
      };
    }, data);
    await page.goto("https://atrium.test/");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const answer = (question, option) =>
      page
        .getByRole("group", { name: question, exact: true })
        .getByRole("button", { name: option, exact: true })
        .click();
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(175);
      await page.screenshot({ path: ".tools/" + name + ".png" });
    };
    await click("Explore dashboard");
    await page.getByRole("heading",{name:"Home",exact:true}).waitFor();
    await page.reload();
    await click("Scan my PC");
    await page.getByText("Your desktop").waitFor();
    await shot("wiz1");
    await answer("Do you use an OLED screen?", "No");
    await click("Continue");
    await answer("Xbox or PC Game Pass", "Yes");
    await answer("Recording or streaming", "Yes");
    await answer("Work or school", "No");
    await answer("A controller", "Yes");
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
    const home = async () =>
      page.getByRole("heading", { name: "Home", exact: true }).waitFor();
    await home();
    await page.evaluate(() => document.fonts.ready);
    await shot("home5");
    assert.equal(await page.locator("aside.rail").count(),1);
    assert.equal(await page.getByText("Offline by design").count(),0);
    assert.equal(await page.locator(".railItem").count(),23);
    const rail = label => page.locator(".rail").getByRole("button",{name:label,exact:true}).click();
    await rail("Protected features");
    const protect = page.getByRole("switch").first();
    await protect.click();
    assert.equal(await protect.getAttribute("aria-checked"),"true");
    await shot("protect7");
    await protect.click();
    await rail("Match Ready");
    await page.getByLabel("Match game").waitFor();
    await shot("match7");
    await rail("Applications");
    await page.getByText("Sample app",{exact:true}).waitFor();
    await rail("Drivers");
    await page.getByText("Sample GPU",{exact:true}).waitFor();
    await rail("Monitoring");
    await page.getByText("35%",{exact:true}).waitFor();
    await rail("ChamberTech");
    await page.getByText("Review the verification report").waitFor();
    await shot("chamber7");
    await rail("Trusted sessions");
    await click("Save trusted session");
    await page.getByText("Trusted session saved locally.").waitFor();
    await page.evaluate(()=>window.example.hw.refresh=120);
    await click("Rescan now");
    await page.getByText("120 Hz",{exact:true}).waitFor();
    await shot("trusted7");
    await page.evaluate(()=>window.example.hw.refresh=240);
    await click("Rescan now");
    await page.getByLabel("Search Atrium").fill("Windows Game Mode");
    await page.getByLabel("Search Atrium").press("Enter");
    await page.locator(".pcCard").first().waitFor();
    for(const topic of ["CPU & power","Graphics","Memory & storage","Network & updates","Input & latency","Services & startup","Privacy","Personalization"]){
      await rail(topic);
      await page.locator(".pcCard").first().waitFor();
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    }
    await click("Benchmark");
    for (const ms of [10,8]) {
      await page.locator('input[accept=".csv"]').setInputFiles({
        name: "sample.csv", mimeType: "text/csv",
        buffer: Buffer.from("Application,ProcessID,SwapChainAddress,MsBetweenPresents\n" +
          ("cs2.exe,12,A,"+ms+"\n").repeat(1000))
      });
      await page.getByText(ms===10?/Before saved/:/After saved/).waitFor();
    }
    assert.equal(await page.getByText("+25.0%").count(),2);
    await shot("benchmark6");
    await click("Games");
    await page.locator(".game").last().click();
    await click("Pin to Home");
    await click("Unpin from Home");
    await click("Atrium home");
    assert.equal(await page.locator(".hardwareStrip").getByText("240 Hz").count(),1);
    await page.getByRole("button",{name:/Review \d+ PC changes/}).click();
    assert.equal(await page.locator("dialog .reviewGroup").count()>0,true);
    assert.equal(await page.locator("dialog").getByText("Shadows").count(),0);
    await page.keyboard.press("Escape");await home();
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
    await click("PC settings");
    await page.getByRole("button", { name: /Review \d+ changes/ }).click();
    assert.ok(
      await page.getByRole("button", { name: "Apply and verify" }).isDisabled(),
    );
    assert.equal(await page.locator("dialog .reviewGroup").count(), 8);
    await shot("wizEsportsReview");
    await click("Close");
    await page.locator(".pcGroup>summary").filter({hasText:"Gaming & input"}).click();
    await click("Windows Game Mode");
    assert.equal(
      await page.locator(".profileSelect option:checked").textContent(),
      "Esports copy",
    );
    await chooseProfile("Esports");
    assert.equal(
      await page
        .getByRole("button", { name: "Windows Game Mode" })
        .getAttribute("aria-pressed"),
      "true",
    );
    await click("Atrium home");
    await chooseProfile("Personalized");
    assert.equal(await page.evaluate(() => window.applied), undefined);
    await click("Manage profiles");
    await shot("profiles5");
    await click("New profile");
    await page.getByPlaceholder("Profile name").fill("Tournament");
    await click("Create profile");
    await page.getByLabel("Active profile").selectOption("0");
    await click("PC settings");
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
    assert.equal(await page.locator(".pcCard").count(), 13);
    assert.equal(await page.locator(".pcCard button").count(), 0);
    await filter.selectOption("blocked");
    assert.equal(await page.locator(".pcCard").count(), 1);
    assert.equal(await page.locator(".pcCard button").count(), 0);
    await click("Clear filters");
    await page.locator(".pcGroup>summary").filter({hasText:"Power & performance"}).click();
    await click("Keep the screen awake");
    await click("Five-minute OLED timeout");
    assert.equal(
      await choose("Keep the screen awake").getAttribute("aria-pressed"),
      "false",
    );
    await click("Five-minute OLED timeout");
    await filter.selectOption("pending");
    assert.equal(await page.locator(".pcCard").count(), 1);
    await click("Review 1 change");
    assert.equal(await page.locator("dialog").getByText("Shadows").count(), 0);
    await click("Apply and verify");
    await home();
    const first = await page.evaluate(() => window.applied);
    assert.deepEqual(first.game, []);
    assert.equal(first.slug, "");
    assert.equal(first.windows.length, 1);
    await click("Undo last session");
    await page.getByRole("heading",{name:"Restore last session?"}).waitFor();
    await click("Close");
    await page.locator(".record summary").click();
    await page.locator(".record").getByText("Off → On").waitFor();
    await page.locator(".record").getByText("Verified").waitFor();
    await chooseProfile("Tournament");
    await click("Games");
    await shot("games5");
    await page.locator(".game").first().click();
    assert.equal(await page.locator(".railItem[aria-current]").innerText(),"Games");
    await page.getByLabel("Shadows", { exact: true }).selectOption("protect");
    await page.screenshot({ path: ".tools/game2.png" });
    await page.getByRole("button", { name: /Review \d+ changes/ }).click();
    assert.equal(
      await page.locator("dialog").getByText("Windows Game Mode").count(),
      0,
    );
    await click("Apply and verify");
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
      const rules = JSON.parse(localStorage.profiles)[+localStorage.profileIndex].rules;
      const defaults = ["game-mode-on", "menu-delay-off", "min-animate"];
      const win = fixture.windows.find(
        (r) =>
          r.supported &&
          r.now !== r.want &&
          (rules["windows/" + r.id] ?? (defaults.includes(r.id) ? "auto" : "protect")) === "auto",
      );
      const fortnite = fixture.games.find((g) => g.slug === "fortnite");
      const row = fortnite.rows.find(
        (r) => r.supported && r.now !== r.want && rules["fortnite/" + r.id] !== "protect",
      );
      win.reset = true;
      row.reset = true;
      const pending = fortnite.rows.filter(
        (r) => r.supported && r.now !== r.want && rules["fortnite/" + r.id] !== "protect",
      ).length;
      return { win: win.id, game: row.id, name: row.name, pending };
    });
    assert.ok(reset.pending > 1, "fixture needs other pending game settings");
    await click("Rescan");
    await page.getByText("Scan complete.").click();
    const panel = page.locator(".changedBack");
    await panel.getByText("Windows · 1 setting").waitFor();
    await panel.getByText("Fortnite · 1 setting").waitFor();
    await page.locator(".featuredGame").getByText("1 setting changed back").waitFor();
    await shot("changedBack");
    await panel.locator("button").filter({ hasText: "Windows" }).click();
    await page.getByRole("heading", { name: "Re-apply 1 change to Windows?" }).waitFor();
    await shot("changedBackReview");
    if (await page.locator(".pcConsent input").count())
      await page.locator(".pcConsent input").check();
    await click("Apply and verify");
    await home();
    const rewin = await page.evaluate(() => window.applied);
    assert.deepEqual(rewin.windows.map((x) => x.id), [reset.win]);
    assert.deepEqual(rewin.game, []);
    await panel.locator("button").filter({ hasText: "Fortnite" }).click();
    await page.getByRole("heading", { name: "Re-apply 1 change to Fortnite?" }).waitFor();
    assert.equal(await page.locator("dialog").getByText(reset.name, { exact: true }).count(), 1);
    await click("Close");
    // Closing the dialog leaves reset-only mode: the full review is back.
    await page.locator(".setting").filter({ hasText: reset.name }).getByText("Changed back").waitFor();
    await page.getByRole("button", { name: "Review " + reset.pending + " changes" }).click();
    await page.getByRole("heading", { name: "Apply " + reset.pending + " changes to Fortnite?" }).waitFor();
    await click("Close");
    await click("Atrium home");
    await home();
    await panel.locator("button").filter({ hasText: "Fortnite" }).click();
    await click("Apply and verify");
    await home();
    const regame = await page.evaluate(() => window.applied);
    assert.equal(regame.slug, "fortnite");
    assert.deepEqual(regame.game.map((x) => x.id), [reset.game]);
    await page.evaluate(() => {
      window.example.windows.forEach((r) => delete r.reset);
      window.example.games.forEach((g) => g.rows.forEach((r) => delete r.reset));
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
    await click("Manage profiles");await click("Close");
    await click("PC settings");await click("Games");await click("Recovery");
    await shot("recovery5");await page.keyboard.press("Escape");
    await page.getByRole("heading",{name:"Games",exact:true}).waitFor();
    await click("Settings");await shot("settings5");await click("Close");
    await click("Atrium home");await home();
    await click("PC settings");await shot("narrowpc");
    const summaries=await page.locator(".pcGroup>summary").all();
    assert.equal(summaries.length,9);
    for (const button of summaries) {
      await button.click();
      const note=page.locator(".pcGroup[open] .pcCard details").first().locator("summary");
      if(button===summaries[0]){await shot("pcOpen5");await click("Settings");await click("Close");await note.waitFor()}
      await note.click();
      await button.click();
      assert.equal(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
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
    await page.getByText(/Test scan failed/).waitFor();
    await click("Retry scan");
    await answer("Device type", "Laptop");
    await answer("Do you use an OLED screen?", "Yes");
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
    await click("PC settings");
    await page.locator(".pcGroup>summary").filter({hasText:"Power & performance"}).click();
    assert.equal(
      await choose("Five-minute OLED timeout").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await choose("Keep the screen awake").getAttribute("aria-pressed"),
      "false",
    );
    await click("Atrium home");
    await page.evaluate(()=>{
      const fixture=window.example;
      fixture.games.forEach(g=>g.found=false);
      fixture.windows.forEach(r=>{r.now=r.want;r.supported=!!r.want});
      fixture.hw.cpu="A very long processor name with many additional words";
      fixture.hw.gpus[0].name="A long graphics card name with a lot of characters";
      fixture.hw.refresh=540;
      fixture.hw.width=3840;fixture.hw.height=2160;
    });
    await click("Rescan");await page.getByText("Scan complete.").click();
    await page.locator(".homeEmpty").getByText("Find your game").waitFor();
    await page.getByRole("button",{name:"View PC settings",exact:true}).waitFor();
    await rail("Match Ready");
    await page.getByRole("button",{name:"Find games",exact:true}).waitFor();
    assert.ok(await page.getByRole("button",{name:"Start awake session"}).isDisabled());
    await rail("Dashboard");
    await click("Manage profiles");await click("New profile");
    await page.getByPlaceholder("Profile name").fill("W".repeat(50));await click("Create profile");await home();
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await shot("wideNames5");
    await page.locator(".homeEmpty").click();
    await page.getByRole("heading",{name:"Games",exact:true}).waitFor();
    await click("Atrium home");await home();
    await page.evaluate(()=>{
       window.example.games.forEach(g=>g.found=true);
       window.example.games[1].running=true;
    });
    await click("Rescan");await page.getByText("Scan complete.").click();
    await page.locator(".featuredGame").getByText("Running").waitFor();
    await page.locator(".featuredGame").click();
    await page.getByText(/Close .* and rescan to edit settings/).waitFor();
    await click("Atrium home");await home();
    await click("Personalize");await click("Atrium home");await home();
    assert.equal(await page.evaluate(()=>window.applied),undefined);
    assert.deepEqual(errors, []);
    console.log("Passed offline fixture UI flow");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
