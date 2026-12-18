import { definitions, plan } from "./model.mjs";

const controls = Object.values(definitions).filter((d) => d.fields.length);
export const playbook = controls.filter((d) => d.source.includes("Playbook"));
const key = (id) => "windows/" + id;
const rulesFor = (chosen) =>
  Object.fromEntries(
    controls.map((d) => [key(d.id), chosen.has(d.id) ? "auto" : "protect"]),
  );

// Derive the built-in template from the same allowlist as the native engine.
// Keep both timeout branches out until the display type is confirmed.
export function esportsRules(oled) {
  const chosen = new Set(playbook.map((d) => d.id));
  if (oled !== "yes") {
    chosen.delete("power-oled");
    chosen.delete("oled-bar");
  }
  if (oled !== "no") chosen.delete("power-display");
  return rulesFor(chosen);
}
export function uniqueName(profiles, preferred) {
  const taken = new Set(profiles.map((p) => p.name.trim().toLowerCase()));
  if (!taken.has(preferred.toLowerCase())) return preferred;
  let i = 2;
  while (taken.has((preferred + " " + i).toLowerCase())) i++;
  return preferred + " " + i;
}
export function withEsports(profiles) {
  if (profiles.some((p) => p.preset === "esports")) return profiles;
  return [
    ...profiles,
    {
      name: profiles.some((p) => p.name.trim().toLowerCase() === "esports")
        ? uniqueName(profiles, "Esports · Playbook")
        : "Esports",
      preset: "esports",
      rules: {},
    },
  ];
}

export function recommend(hw, answers, rows) {
  const selected = new Set();
  /** @type {string[]} */
  const reasons = [];
  const desktop =
    answers.device === "desktop" ||
    (!answers.device && hw.device === "desktop");
  const competitive = answers.goal !== "efficient";
  const x3d = /x3d/i.test(hw.cpu ?? "") && hw.cores > 8;
  const focused = answers.capture === "no" && answers.work === "no";
  const ok = new Set(rows.filter((r) => r.supported).map((r) => r.id));
  const include = (...ids) => {
    for (const id of ids) {
      const d = definitions[id];
      if (!d?.fields.length || d.impact === "Caution")
        throw Error("Invalid recommendation " + id);
      if (ok.has(id)) selected.add(id);
    }
  };
  include("game-mode-on", "auto-game-mode", "tips", "suggested-apps", "ads-id");
  const graphics = hw.gpus?.find((g) => g.name && g.driver);
  if (/^Windows 11\b/i.test(hw.os ?? "") && graphics) include("windowed-games");
  if (
    competitive &&
    /^Windows 11\b/i.test(hw.os ?? "") &&
    graphics &&
    hw.gpus.some((g) => g.driver && /\bRTX\s*\d{4}\b/i.test(g.name)) &&
    answers.capture === "no"
  )
    include("gpu-scheduling");
  if (selected.has("game-mode-on"))
    reasons.push(
      "Game Mode asks Windows to prioritize play." +
        (selected.has("tips") ? " Fewer tips can cut distractions." : ""),
    );
  if (selected.has("gpu-scheduling"))
    reasons.push(
      "Your RTX graphics card can take on scheduling. Check for stutter after restarting.",
    );
  else if (selected.has("windowed-games"))
    reasons.push(
      "On Windows 11, windowed optimizations can reduce delay in supported games.",
    );
  if (competitive && focused && hw.cpu && hw.cores >= 4) {
    include("game-priority", "foreground-boost");
  }
  if (competitive && desktop) {
    include("power-usb", "power-pcie");
    if (focused && hw.cpu && hw.cores >= 6 && !x3d && hw.ramGb >= 8)
      include("power-processor");
  }
  if (selected.has("power-processor"))
    reasons.push(
      "On this desktop, the CPU can stay at full performance on AC. Expect more heat and fan noise.",
    );
  else if (x3d)
    reasons.push(
      "This X3D processor has more than eight cores. Windows keeps control of core parking.",
    );
  else if (!desktop || !competitive)
    reasons.push("Your power plan keeps its CPU and device power savings.");
  else if (selected.has("power-usb") || selected.has("power-pcie"))
    reasons.push(
      "On AC power, devices can stay awake between inputs. This uses more power.",
    );
  if (answers.oled === "yes") {
    include("power-oled", "oled-bar");
    if (selected.has("power-oled"))
      reasons.push(
        "A five-minute screen timeout limits static images on your OLED display.",
      );
    else if (selected.has("oled-bar"))
      reasons.push(
        "Auto-hiding the taskbar reduces static content on your OLED display.",
      );
  }
  if (answers.capture === "no" && answers.xbox === "no")
    include("game-capture-off");
  if (
    answers.controller === "no" &&
    answers.xbox === "no" &&
    answers.capture === "no"
  )
    include("controller-bar");
  if (answers.mouse === "no") include("mouse-accel-off");
  if (answers.work === "no") {
    include("menu-delay-off", "min-animate", "transparency", "edge-start");
    if (competitive && focused && hw.ramGb > 0 && hw.ramGb <= 16)
      include("search-priority");
  }
  if (selected.has("game-capture-off"))
    reasons.push(
      "You don’t use Game Bar clips, so background recording can be turned off.",
    );
  else if (answers.xbox !== "no" || answers.capture !== "no")
    reasons.push("Your Xbox and Game Bar recording settings stay as they are.");
  if (answers.capture !== "no" || answers.work !== "no")
    reasons.push(
      "Background apps keep their CPU priority for recording, calls and multitasking.",
    );
  if (answers.controller !== "no" && answers.mouse !== "no")
    reasons.push(
      "Controller shortcuts and mouse acceleration stay as they are.",
    );
  else if (selected.has("mouse-accel-off"))
    reasons.push(
      "Turning off acceleration makes Windows pointer movement more predictable.",
    );
  else if (answers.controller !== "no")
    reasons.push("The controller’s Game Bar shortcut stays as it is.");
  if (selected.has("search-priority"))
    reasons.push(
      "On this dedicated gaming PC with up to 16 GB of RAM, search indexing gets lower priority.",
    );
  return { rules: rulesFor(selected), reasons };
}

export function summarize(rows, rules) {
  const selected = plan(
    rows.map((row) => ({ ...row, ...definitions[row.id] })),
    rules,
    "windows",
  ).filter((r) => r.mode === "auto" && r.fields?.length);
  const ready = selected.filter((r) => r.ready);
  const skipped = selected.filter((r) => !r.supported);
  const matched = selected.filter((r) => r.reason === "Already set");
  return {
    selected,
    ready,
    matched,
    skipped,
    admin: ready.some((r) => r.admin),
    cautions: ready.filter((r) => r.impact === "Caution").length,
  };
}
