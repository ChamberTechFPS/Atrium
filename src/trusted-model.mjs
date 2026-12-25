// @ts-check
// A trusted session records what a scan observed, so a later scan can show what changed.
import { definitions } from "./model.mjs";

/**
 * One observed value. `raw` is compared and `display` is shown. A null `raw` means the scan had
 * no reading.
 * @typedef {{ id: string, group: string, label: string, raw: string | null, display: string }} Field
 */
/** @typedef {"Same" | "Different" | "Unknown"} Status */

/**
 * Only keeps values observed during the scan. Paths and the recovery journal stay out of it.
 * @param {import("./app/types").Data} data
 * @param {string} [powerPlan]
 * @returns {Field[]}
 */
export function observe(data, powerPlan) {
  const { hw } = data;
  /** @type {Field[]} */
  const fields = [];
  /**
   * @param {string} id @param {string} group @param {string} label
   * @param {string | null | undefined} value @param {string | null} [display]
   */
  function add(id, group, label, value, display = value) {
    fields.push({
      id,
      group,
      label,
      raw: value ?? null,
      display: value == null ? "Unavailable" : String(display),
    });
  }
  /** @param {string} id @param {string} label @param {unknown} value */
  const system = (id, label, value) =>
    add("pc/" + id, "System", label, value ? String(value) : null);

  system("cpu", "Processor", hw.cpu);
  system("board", "Motherboard", hw.board);
  system("memory", "Memory", hw.ramGb && hw.ramGb + " GB");
  system("os", "Windows", [hw.os, hw.osVersion].filter(Boolean).join(" · "));
  system(
    "display",
    "Resolution",
    hw.width && hw.height && hw.width + " × " + hw.height,
  );
  system("refresh", "Refresh rate", hw.refresh && hw.refresh + " Hz");
  system("power", "Power plan", powerPlan);
  system("catalog", "Game catalog", data.version);
  const adapters = [...hw.gpus].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      String(a.driver).localeCompare(String(b.driver)),
  );
  system("gpu", "Graphics", adapters.map((gpu) => gpu.name).join(" · "));
  /** @type {Map<string, number>} */
  const seen = new Map();
  for (const { name, driver } of adapters) {
    const number = (seen.get(name) ?? 0) + 1;
    seen.set(name, number);
    system(
      `driver/${name}/${number}`,
      name + " driver" + (number > 1 ? " " + number : ""),
      driver,
    );
  }
  for (const row of data.windows) {
    const setting = definitions[row.id];
    if (setting?.impact === "Guide") continue;
    add(
      "windows/" + row.id,
      "Windows",
      setting?.name ?? row.name ?? row.id,
      row.supported ? JSON.stringify(row.now) : null,
      row.current ?? row.now ?? "Windows default",
    );
  }
  for (const game of data.games) {
    add(
      "games/" + game.slug,
      "Games",
      game.name,
      game.found ? "Detected" : "Not detected",
    );
    if (!game.found) continue;
    for (const row of game.rows) {
      const name = row.values?.[row.now ?? ""];
      add(
        `settings/${game.slug}/${row.id}`,
        game.name,
        row.name,
        row.now,
        name ? `${name} (${row.now})` : row.now,
      );
    }
  }
  return fields;
}

/** Before 0.8 a power plan that hadn't loaded yet was saved as "Unknown". @param {Field} [field] */
const reading = (field) =>
  field?.id === "pc/power" && field.raw === "Unknown" ? null : field?.raw;

/** @param {Field[]} saved @param {Field[]} current */
export function compareFields(saved, current) {
  const before = new Map(saved.map((field) => [field.id, field]));
  const after = new Map(current.map((field) => [field.id, field]));
  return [...new Set([...after.keys(), ...before.keys()])].map((id) => {
    const old = before.get(id);
    const now = after.get(id);
    /** @type {Status} */
    const status =
      reading(old) == null || reading(now) == null
        ? "Unknown"
        : old?.raw === now?.raw
          ? "Same"
          : "Different";
    // Two raw values can share one label. Then only the raw text shows what changed.
    const showRaw = status === "Different" && old?.display === now?.display;
    /** @param {Field} [field] */
    function show(field) {
      if (!field) return "Not scanned";
      return showRaw ? field.display + " · " + field.raw : field.display;
    }
    const { label, group } = /** @type {Field} */ (now ?? old);
    return {
      id,
      label,
      group,
      status,
      previous: show(old),
      current: show(now),
    };
  });
}
