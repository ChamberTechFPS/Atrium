import catalog from "./windows.json" with { type: "json" };
const labels = {
  "game-mode-on": { 0: "Off", 1: "On" },
  "menu-delay-off": { 0: "No delay" },
  "min-animate": { 0: "Reduced", 1: "Standard" },
};
export const definitions = Object.fromEntries(
  catalog.map((row) => [row.id, { ...row, values: labels[row.id] ?? {} }]),
);
// Older profiles did not consent to settings introduced after 0.2.
export function setRule(rules, key, mode) {
  const next = { ...rules, [key]: mode };
  if (mode === "auto") {
    if (key === "windows/power-oled") next["windows/power-display"] = "protect";
    if (key === "windows/power-display") next["windows/power-oled"] = "protect";
  }
  return next;
}
const isSecurity = (key) =>
  key.startsWith("windows/") &&
  definitions[key.slice(8)]?.category === "Windows security";
// A shared profile can ask to switch a Windows protection. Only the person importing it can agree,
// so those rules arrive protected and `security` lists their ids for the import dialog.
export function parseProfile(obj) {
  if (
    obj?.format !== 1 ||
    typeof obj.name !== "string" ||
    !obj.name.trim() ||
    !Array.isArray(obj.rules) ||
    obj.rules.length > 500
  )
    throw Error("Choose an Atrium profile file.");
  /** @type {Record<string, string>} */
  const rules = {};
  /** @type {string[]} */
  const security = [];
  for (const [key, value] of obj.rules) {
    if (
      typeof key !== "string" ||
      !key.includes("/") ||
      typeof value !== "string" ||
      key.length > 220 ||
      value.length > 128
    )
      throw Error("Invalid profile rule.");
    const held = isSecurity(key) && value !== "protect";
    rules[key] = held ? "protect" : value;
    if (held) security.push(key.slice(8));
  }
  if (
    rules["windows/power-display"] === "auto" &&
    rules["windows/power-oled"] === "auto"
  )
    throw Error("This profile contains conflicting display timeouts.");
  return { name: obj.name.slice(0, 50), rules, security };
}
/** Adds the security settings the person agreed to in the import dialog. */
export function acceptSecurity(rules, ids) {
  const accepted = ids
    .map((id) => "windows/" + id)
    .filter(isSecurity)
    .map((key) => [key, "auto"]);
  return { ...rules, ...Object.fromEntries(accepted) };
}
// Local preferences always take precedence over portable profile choices.
export const featureRules = [
  {
    id: "xbox",
    name: "Xbox & Game Pass",
    detail: "Keep sign-in, cloud saves, multiplayer, Game Bar and Store games.",
    settings: [
      "service-xblauthmanager",
      "service-xblgamesave",
      "service-xboxnetapisvc",
      "service-xboxgipsvc",
      "service-gamingservices",
      "controller-bar",
      "game-capture-off",
      "capture-policy",
      "background",
    ],
  },
  {
    id: "stream",
    name: "Recording & voice chat",
    detail:
      "Keep Game Bar recording and avoid shifting CPU priority away from OBS, Discord and other background tools.",
    settings: [
      "game-capture-off",
      "capture-policy",
      "foreground-boost",
      "game-priority",
      "background",
      "service-xboxnetapisvc",
    ],
  },
  {
    id: "access",
    name: "Accessibility & touch",
    detail:
      "Keep keyboard shortcuts, visual cues, touch input and your pointer acceleration.",
    settings: [
      "access-sticky",
      "access-toggle",
      "access-filter",
      "visual-effects",
      "service-tabletinputservice",
      "mouse-accel-off",
    ],
  },
  {
    id: "controllers",
    name: "Controllers",
    detail:
      "Preserve controller configuration, the Game Bar shortcut and USB power preferences.",
    settings: [
      "controller-bar",
      "service-xboxgipsvc",
      "usb-global",
      "power-usb",
    ],
  },
  {
    id: "work",
    name: "Work & school",
    detail:
      "Protect search, managed devices, multitasking and normal app shutdown times.",
    settings: [
      "service-wsearch",
      "cloud-search",
      "search-priority",
      "background",
      "service-dmwappushservice",
      "service-remoteregistry",
      "service-tapisrv",
      "foreground-boost",
      "game-priority",
      "hung-app",
      "app-timeout",
      "service-timeout",
      "end-tasks",
      "task-dmclient",
      "task-dmclientonscenariodownload",
    ],
  },
];
export function readProtections() {
  if (typeof window === "undefined") return [];
  try {
    const ids = JSON.parse(
      window.localStorage.getItem("protectedFeatures") ?? "[]",
    );
    if (
      Array.isArray(ids) &&
      ids.every((id) => featureRules.some((f) => f.id === id))
    )
      return ids;
  } catch {}
  return featureRules.map((f) => f.id);
}
/** Returns false when storage is full, and the earlier protections still apply. */
export function saveProtections(ids) {
  try {
    localStorage.setItem("protectedFeatures", JSON.stringify(ids));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event("atrium-protection"));
  return true;
}
export function protectedBy(id, protections = readProtections()) {
  return featureRules
    .filter((f) => protections.includes(f.id) && f.settings.includes(id))
    .map((f) => f.name);
}
export function filteredRules(rules, protections = readProtections()) {
  const copy = { ...rules };
  for (const feature of featureRules)
    if (protections.includes(feature.id))
      for (const id of feature.settings) copy["windows/" + id] = "protect";
  return copy;
}
export function plan(rows, rules, group, protections = readProtections()) {
  return rows.map((r) => {
    const key = group + "/" + r.id,
      mode =
        rules[key] ??
        (group === "windows" && !Object.hasOwn(labels, r.id)
          ? "protect"
          : "auto");
    const isCustom = mode !== "auto" && mode !== "protect";
    const valid =
      group === "windows"
        ? !!definitions[r.id]?.fields.length &&
          (!isCustom || (Object.hasOwn(r.values, mode) && mode === r.want))
        : !isCustom ||
          (Object.hasOwn(r.values, mode) &&
            (!definitions[r.id] || mode === r.want));
    const value = isCustom ? mode : r.want;
    const same =
      r.now === value ||
      (group !== "windows" &&
        r.now != null &&
        r.now !== "" &&
        Number(r.now) === Number(value));
    const reason =
      mode === "protect"
        ? "Protected"
        : group === "windows" && protectedBy(r.id, protections).length
          ? "Feature protected"
          : !valid
            ? "Incompatible choice"
            : !r.supported
              ? "Unavailable"
              : same
                ? "Already set"
                : "Ready";
    return { ...r, key, mode, value, reason, ready: reason === "Ready" };
  });
}
export function picks(rows) {
  return rows
    .filter((r) => r.ready)
    .map(({ id, now, value }) => ({ id, now, value }));
}
