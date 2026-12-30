// @ts-check
// The Playbook as questions. Answers become a profile, which goes through the same review, backup
// and undo as every other change. The model never writes anything itself.
import apps from "./apps.json" with { type: "json" };
import { definitions, featureRules, protectedBy } from "./model.mjs";
import {
  esportsRules,
  needsGameBar,
  playbook,
  presetPolicy,
} from "./recommend.mjs";

/** @typedef {import("./app/types").Hardware} Hardware */
/**
 * @typedef {object} Answers
 * @property {"keep" | "app" | "all"} xbox What to remove: nothing, the Xbox app, or everything Xbox.
 * @property {boolean} gamebar Turn off Game Bar and its recording.
 * @property {boolean} mouse Turn off mouse acceleration.
 * @property {boolean} keys Turn off the accessibility shortcuts.
 * @property {boolean} oled Protect an OLED screen.
 * @property {"none" | "chrome" | "brave"} browser
 * @property {string[]} apps Ids from the cleanup list.
 * @property {boolean} updates Install Windows updates yourself.
 * @property {boolean} vbs
 * @property {boolean} sac
 * @property {boolean} bitlocker
 * @property {"full" | "tested"} depth How much of the rest to include.
 */

export const steps = [
  { id: "use", name: "This PC" },
  { id: "gaming", name: "Gaming" },
  { id: "input", name: "Display & input" },
  { id: "apps", name: "Apps" },
  { id: "security", name: "Security" },
  { id: "review", name: "Review" },
];

/** The settings each question decides on its own, however much of the rest is included. */
export const decides = {
  gamebar: ["game-capture-off", "capture-policy", "controller-bar"],
  mouse: ["mouse-accel-off"],
  keys: ["access-sticky", "access-toggle", "access-filter"],
  updates: ["updates"],
  xbox: [
    "service-xblauthmanager",
    "service-xblgamesave",
    "service-xboxnetapisvc",
    "service-xboxgipsvc",
    "service-gamingservices",
  ],
};
const xboxApps = [
  "xbox-app-and-game-pass-app",
  "xbox-overlays-and-identity-providers",
];
/** The preinstalled apps someone can choose from. The Xbox ones have their own question. */
export const cleanup = apps.filter(({ id }) => !xboxApps.includes(id));
export const appNames = Object.fromEntries(
  apps.map(({ id, name }) => [id, name]),
);

/** Steps Atrium explains and leaves to the person, because they lower the PC's protection. */
export const guided = /** @type {const} */ ([
  {
    key: "vbs",
    title: "Turn off Memory Integrity",
    page: "security",
    does: "Can raise FPS in games that are limited by the processor.",
    costs:
      "Valorant and FACEIT may refuse to start. WSL2, Windows Sandbox and Docker can stop working.",
    how: "In Windows Security, open Device security → Core isolation details and switch off Memory integrity. Restart afterwards.",
  },
  {
    key: "sac",
    title: "Turn off Smart App Control",
    page: "security",
    does: "Stops Windows from blocking unsigned game installers, mod tools and overclocking utilities.",
    costs:
      "Unknown apps run without that check. Older versions of Windows can’t turn it back on without a reset.",
    how: "In Windows Security, open App & browser control → Smart App Control settings and choose Off.",
  },
  {
    key: "bitlocker",
    title: "Turn off drive encryption",
    page: "encryption",
    does: "No recovery key prompt after a BIOS update or a TPM reset.",
    costs: "Anyone who takes the drive can read your files.",
    how: "Switch off Device encryption, or choose Turn off BitLocker. Keep the PC on until Windows has finished.",
  },
]);

/** Parts of the Playbook that Atrium only explains. */
export const leftOut = [
  "scheme",
  "boot",
  "ntfs",
  "hosts",
  "block-programs",
  "onedrive",
].map((id) => definitions[id]);

/** @param {Partial<Hardware>} [hw] @param {string} [oled] @returns {Answers} */
export function defaultAnswers(hw = {}, oled = "unknown") {
  return {
    xbox: "keep",
    // Two-chiplet X3D processors need Game Bar to pick the cores a game runs on.
    gamebar: !needsGameBar(hw),
    mouse: true,
    keys: true,
    oled: oled === "yes",
    browser: "none",
    apps: [],
    updates: false,
    vbs: false,
    sac: false,
    bitlocker: false,
    depth: "full",
  };
}

const choices = /** @type {Record<string, readonly string[]>} */ ({
  xbox: ["keep", "app", "all"],
  browser: ["none", "chrome", "brave"],
  depth: ["full", "tested"],
});
/**
 * Saved answers over the defaults. Anything this version doesn't know is dropped.
 * @param {unknown} raw @param {Answers} defaults @returns {Answers}
 */
export function parseAnswers(raw, defaults) {
  const saved = /** @type {Record<string, unknown>} */ (
    typeof raw === "object" && raw !== null ? raw : {}
  );
  const entries = Object.entries(defaults).map(([key, fallback]) => {
    const value = saved[key];
    if (key === "apps")
      return [
        key,
        Array.isArray(value)
          ? cleanup.map(({ id }) => id).filter((id) => value.includes(id))
          : fallback,
      ];
    const valid = choices[key]
      ? choices[key].includes(/** @type {string} */ (value))
      : typeof value === "boolean";
    return [key, valid ? value : fallback];
  });
  return Object.fromEntries(entries);
}

const everything = {
  evidence: ["proven", "situational", "preference", "unproven"],
  caution: true,
  leaveToYou: [],
};

const decided = new Set([
  ...Object.values(decides).flat(),
  "power-oled",
  "power-display",
  "oled-bar",
]);

/**
 * The profile the answers describe. Choices made by hand on the Windows page win, except that only
 * an answer can add what a question decides.
 * @param {Answers} answers @param {Partial<Hardware>} [hw] @param {Record<string, string>} [edits]
 * @returns {Record<string, string>}
 */
export function playbookRules(answers, hw = {}, edits = {}) {
  const full = answers.depth === "full";
  const rules = esportsRules(
    answers.oled ? "yes" : "no",
    hw,
    full ? everything : presetPolicy,
  );

  const asked = {
    ...answers,
    xbox: answers.xbox === "all",
  };
  for (const [question, ids] of Object.entries(decides))
    for (const id of ids)
      rules["windows/" + id] = asked[/** @type {"mouse"} */ (question)]
        ? "auto"
        : "protect";
  for (const [key, mode] of Object.entries(edits))
    if (key in rules && (mode === "protect" || !decided.has(key.slice(8))))
      rules[key] = mode;
  return rules;
}

/**
 * Settings Atrium changed earlier that the answers now leave out. A "no" never restores anything, so
 * the review offers that separately. Windows protections are not part of it.
 * @param {Record<string, string>} rules @param {string[]} original @param {string[]} protections
 */
export function stillApplied(rules, original, protections) {
  return playbook
    .map(({ id }) => id)
    .filter(
      (id) =>
        original.includes(id) &&
        (rules["windows/" + id] !== "auto" ||
          protectedBy(id, protections).length > 0),
    );
}

/** The protections that need Game Bar, by name. @param {string[]} protections */
export const needGameBarApp = (protections) =>
  featureRules
    .filter(
      ({ id }) =>
        ["stream", "controllers"].includes(id) && protections.includes(id),
    )
    .map(({ name }) => name)
    .join(" and ");

/**
 * How much of Xbox may go. Protected features win over the saved answer.
 * @param {Answers["xbox"]} answer @param {string[]} protections @returns {Answers["xbox"]}
 */
export function xboxAnswer(answer, protections) {
  if (protections.includes("xbox")) return "keep";
  return answer === "all" && needGameBarApp(protections) ? "app" : answer;
}

/**
 * Why a question can't be answered with yes: the protections that keep all of its settings.
 * @param {keyof typeof decides} question @param {string[]} protections
 * @returns {string | undefined}
 */
export function keptBy(question, protections) {
  const names = decides[question].map((id) => protectedBy(id, protections));
  if (!names.every((list) => list.length)) return;
  return [...new Set(names.flat())].join(", ");
}

/**
 * The apps the answers remove that are really on this PC.
 * @param {Answers} answers @param {string[]} installed @param {string[]} protections
 */
export function appsToRemove({ apps, xbox }, installed, protections) {
  const wanted = [...apps];
  const answer = xboxAnswer(xbox, protections);
  if (answer !== "keep") wanted.push(xboxApps[0]);
  if (answer === "all") wanted.push(xboxApps[1]);
  return wanted.filter((id) => installed.includes(id));
}
