// @ts-check
// Everything Atrium remembers between launches lives in localStorage. A missing or damaged
// value falls back to its default, and a write that fails says so instead of throwing.

/** @typedef {import("./types").Profile} Profile */
/** @typedef {import("./types").TrustedSession} TrustedSession */

/** @type {Profile} */
export const starterProfile = {
  name: "Competitive",
  rules: {
    "windows/menu-delay-off": "protect",
    "windows/min-animate": "protect",
  },
};

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** @param {unknown} value @returns {value is Profile} */
const isProfile = (value) =>
  isRecord(value) &&
  typeof value.name === "string" &&
  isRecord(value.rules) &&
  Object.values(value.rules).every((mode) => typeof mode === "string") &&
  (value.preset === undefined || typeof value.preset === "string") &&
  (value.edits === undefined ||
    (isRecord(value.edits) &&
      Object.values(value.edits).every((mode) => typeof mode === "string")));

/** Keeps the readable profiles. @param {unknown} raw */
export function parseProfiles(raw) {
  const profiles = Array.isArray(raw) ? raw.filter(isProfile) : [];
  return profiles.length ? profiles : [starterProfile];
}

/** @param {unknown} value @returns {value is TrustedSession} */
const isTrustedSession = (value) =>
  isRecord(value) &&
  Number.isFinite(value.at) &&
  typeof value.note === "string" &&
  Array.isArray(value.fields);

/** @param {unknown} raw */
const trustedSessions = (raw) =>
  Array.isArray(raw) ? raw.filter(isTrustedSession) : [];
/** @param {boolean} fallback @returns {(raw: unknown) => boolean} */
const flag = (fallback) => (raw) => (typeof raw === "boolean" ? raw : fallback);
/** @param {string} fallback @returns {(raw: unknown) => string} */
const text = (fallback) => (raw) => (typeof raw === "string" ? raw : fallback);
/** @param {unknown} raw @returns {string[]} */
const textList = (raw) =>
  Array.isArray(raw) ? raw.filter((item) => typeof item === "string") : [];
/** @param {unknown} raw */
const index = (raw) =>
  typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : 0;

/**
 * @template T
 * @param {string} key
 * @param {(raw: unknown) => T} parse
 */
function entry(key, parse) {
  return {
    /** @returns {T} */
    read() {
      try {
        return parse(JSON.parse(localStorage.getItem(key) ?? "null"));
      } catch {
        return parse(null);
      }
    },
    /** Returns false when storage is full or unavailable. @param {T} value */
    write(value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
  };
}

// The keys are what earlier versions wrote. Renaming one would lose people's choices.
export const stored = {
  setupComplete: entry("complete", flag(false)),
  /** Undone or forgotten changes that still need a restart. */
  restartLeft: entry("atrium.restart.1", (raw) =>
    Array.isArray(raw)
      ? raw.filter(
          (row) => typeof row?.id === "string" && Number.isFinite(row.at),
        )
      : [],
  ),
  /** What setup was answered with. Setup checks every value. */
  setupAnswers: entry("atrium.setup.1", (raw) => (isRecord(raw) ? raw : {})),
  profiles: entry("profiles", parseProfiles),
  activeProfile: entry("profileIndex", index),
  selectedGame: entry("slug", text("")),
  pinnedGames: entry("pinnedGames", textList),
  detectGames: entry("detect", flag(true)),
  oled: entry("oled", text("unknown")),
  compactSidebar: entry("compactSidebar", flag(false)),
  trustedSessions: entry("atrium.trusted.1", trustedSessions),
  /** What the Playbook questions were answered with. Its page checks every value. */
  playbook: entry("atrium.playbook.1", (raw) => (isRecord(raw) ? raw : null)),
  /** Whether the line on Home that says where to start is done with. */
  startTipDone: entry("atrium.start.1", flag(false)),
  checkUpdates: entry("atrium.updates", flag(true)),
};
