import { definitions, plan } from "./model.mjs";
import { countEvidence } from "./evidence.mjs";

const controls = Object.values(definitions).filter((d) => d.fields.length);
export const playbook = controls.filter((d) => d.source.includes("Playbook"));

// The one place that decides what the presets may pick. To make Esports select every Playbook
// control again, as it did before 0.8, add "unproven" to evidence, set caution to true and empty
// leaveToYou.
export const presetPolicy = {
  evidence: ["proven", "situational", "preference"],
  caution: false,
  // These depend on the graphics card, fix problems Atrium cannot see or keep the PC from resting.
  leaveToYou: [
    "gpu-scheduling",
    "power-usb",
    "power-pcie",
    "power-disk",
    "fast-start",
    "power-standby",
    "power-display",
  ],
};
const allowed = (definition, policy) =>
  policy.evidence.includes(definition.evidence) &&
  (policy.caution || definition.impact !== "Caution");

// Setup asks about these. Answering "no" switches the listed settings; any other answer leaves
// them alone.
export const features = [
  {
    key: "xbox",
    title: "Xbox or PC Game Pass",
    hint: "No stops the controller’s Xbox button from opening Game Bar.",
    settings: ["controller-bar"],
  },
  {
    key: "capture",
    title: "Recording or streaming",
    hint: "No turns off Game Bar recording.",
    settings: ["game-capture-off"],
  },
  {
    key: "edge",
    title: "Microsoft Edge",
    hint: "No stops Edge from running in the background.",
    settings: ["edge-start", "edge-run"],
  },
  {
    key: "tips",
    title: "Tips and app suggestions",
    hint: "No hides promotions in Windows and turns off your advertising ID.",
    settings: [
      "tips",
      "suggested-apps",
      "start-suggest",
      "spotlight",
      "ads-id",
    ],
  },
  {
    key: "effects",
    title: "Animations and transparency",
    hint: "No makes menus and windows appear at once.",
    settings: ["menu-delay-off", "min-animate", "transparency"],
  },
  {
    key: "mouse",
    title: "Mouse acceleration",
    hint: "No turns off Enhance pointer precision in Windows.",
    settings: ["mouse-accel-off"],
  },
];
// Problems a scan cannot see, each with the setting that can fix it.
export const symptoms = [
  {
    key: "usb",
    title: "A USB device cuts out",
    hint: "Keeps USB devices awake on AC power.",
    settings: ["power-usb"],
  },
  {
    key: "audio",
    title: "Audio crackles",
    hint: "Keeps PCI Express links awake on AC power.",
    settings: ["power-pcie"],
  },
  {
    key: "drive",
    title: "Games pause while a hard drive wakes up",
    hint: "Keeps hard drives spinning on AC power.",
    settings: ["power-disk"],
  },
  {
    key: "restart",
    title: "Only a restart fixes some problems",
    hint: "Turns off Fast Startup, so Shut down clears them too.",
    settings: ["fast-start"],
  },
];

/**
 * Setup answers saved earlier. Questions and values this version doesn't know are dropped.
 * @param {Record<string, unknown>} saved @returns {Record<string, string>}
 */
export const readAnswers = (saved) =>
  Object.fromEntries(
    [...features, ...symptoms].flatMap(({ key }) => {
      const answer = saved[key];
      return answer === "yes" || answer === "no" || answer === "unknown"
        ? [[key, answer]]
        : [];
    }),
  );

const key = (id) => "windows/" + id;
const rulesFor = (chosen) =>
  Object.fromEntries(
    controls.map((d) => [key(d.id), chosen.has(d.id) ? "auto" : "protect"]),
  );
// RTX 4050 to 5090. The older Quadro RTX 4000 and 5000 do not match.
const makesFrames = (hw) =>
  !!hw.gpus?.some(
    (gpu) => gpu.driver && /\bRTX\s*[45]0[5-9]0(?!\d)/i.test(gpu.name),
  );
// Only one of the two chiplets has the extra cache, and Windows uses Game Bar to pick it.
export const needsGameBar = (hw) => /x3d/i.test(hw.cpu ?? "") && hw.cores > 8;

/** What the Esports preset does, in one sentence. */
export const esportsSummary = (hw = {}) =>
  `Turns off ${needsGameBar(hw) ? "" : "Game Bar recording, "}Windows promotions, background reports and most desktop effects.`;

export function esportsRules(oled, hw = {}, policy = presetPolicy) {
  const chosen = new Set(
    playbook
      .filter((d) => allowed(d, policy) && !policy.leaveToYou.includes(d.id))
      .map((d) => d.id),
  );
  if (makesFrames(hw)) chosen.add("gpu-scheduling");
  if (needsGameBar(hw)) chosen.delete("game-capture-off");
  // The two screen timeouts exclude each other, so both stay out until the display type is known.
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
  const supported = new Set(
    rows.filter((row) => row.supported).map((row) => row.id),
  );
  const selected = new Set();
  const include = (...ids) => {
    for (const id of ids) {
      const definition = definitions[id];
      if (!definition?.fields.length || !allowed(definition, presetPolicy))
        throw Error("Invalid recommendation " + id);
      if (supported.has(id)) selected.add(id);
    }
  };
  include("game-mode-on");
  if (
    /^Windows 11\b/i.test(hw.os ?? "") &&
    hw.gpus?.some((gpu) => gpu.name && gpu.driver)
  )
    include("windowed-games");
  for (const { key, settings } of features)
    if (answers[key] === "no") include(...settings);
  for (const { key, settings } of symptoms)
    if (answers[key] === "yes") include(...settings);
  if (answers.oled === "yes") include("power-oled", "oled-bar");
  // Recording tools can misbehave with GPU scheduling, so only suggest it when none are used.
  if (makesFrames(hw) && answers.capture === "no") include("gpu-scheduling");
  if (needsGameBar(hw)) selected.delete("game-capture-off");

  /** @type {string[]} */
  const notes = [];
  if (selected.has("gpu-scheduling"))
    notes.push(
      "Your graphics card supports DLSS Frame Generation, which needs GPU scheduling.",
    );
  if (needsGameBar(hw))
    notes.push(
      "Your processor needs Game Mode and Game Bar to pick the right cores, so Game Bar recording stays as it is.",
    );
  return { rules: rulesFor(selected), notes };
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
    evidence: countEvidence(ready),
  };
}
