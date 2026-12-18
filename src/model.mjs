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
export function parseProfile(obj) {
  if (
    obj?.format !== 1 ||
    typeof obj.name !== "string" ||
    !obj.name.trim() ||
    !Array.isArray(obj.rules) ||
    obj.rules.length > 500
  )
    throw Error("Choose an Atrium profile file.");
  const rules = {};
  for (const [key, value] of obj.rules) {
    if (
      typeof key !== "string" ||
      !key.includes("/") ||
      typeof value !== "string" ||
      key.length > 220 ||
      value.length > 128
    )
      throw Error("Invalid profile rule.");
    rules[key] = value;
  }
  if (
    rules["windows/power-display"] === "auto" &&
    rules["windows/power-oled"] === "auto"
  )
    throw Error("This profile contains conflicting display timeouts.");
  return { name: obj.name.slice(0, 50), rules };
}
export function plan(rows, rules, group) {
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
