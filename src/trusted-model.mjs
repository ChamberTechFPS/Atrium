import { definitions } from "./model.mjs";

// Only keep values observed during the scan. Paths and the recovery journal
// are deliberately excluded from this record.
export function observe(data, scheme) {
  const h = data.hw;
  const fields = [];
  function add(id, group, label, value, display = value) {
    fields.push({
      id,
      group,
      label,
      raw: value == null ? null : String(value),
      display: value == null ? "Unavailable" : String(display),
    });
  }
  const pc = (id, name, val) => add("pc/" + id, "System", name, val || null);
  pc("cpu", "Processor", h.cpu);
  pc("board", "Motherboard", h.board);
  pc("memory", "Memory", h.ramGb ? h.ramGb + " GB" : null);
  pc("os", "Windows", [h.os, h.osVersion].filter(Boolean).join(" · "));
  pc(
    "display",
    "Resolution",
    h.width && h.height ? h.width + " × " + h.height : null,
  );
  pc("refresh", "Refresh rate", h.refresh ? h.refresh + " Hz" : null);
  pc("power", "Power plan", scheme);
  pc("catalog", "Game catalog", data.version);
  const adapters = [...h.gpus].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      String(a.driver).localeCompare(String(b.driver)),
  );
  pc("gpu", "Graphics", adapters.map((g) => g.name).join(" · "));
  const counts = new Map();
  for (const g of adapters) {
    const n = (counts.get(g.name) || 0) + 1;
    counts.set(g.name, n);
    pc(
      "driver/" + g.name + "/" + n,
      g.name + " driver" + (n > 1 ? " " + n : ""),
      g.driver,
    );
  }
  for (const r of data.windows) {
    const d = definitions[r.id];
    if (d?.impact === "Guide") continue;
    add(
      "windows/" + r.id,
      "Windows",
      d?.name ?? r.name ?? r.id,
      r.supported ? JSON.stringify(r.now) : null,
      r.current ?? r.now ?? "Windows default",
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
    for (const r of game.rows) {
      const label = r.values?.[r.now] ?? r.now;
      add(
        "settings/" + game.slug + "/" + r.id,
        game.name,
        r.name,
        r.now,
        label === r.now ? r.now : label + " (" + r.now + ")",
      );
    }
  }
  return fields;
}

export function compareFields(saved, current) {
  const before = new Map(saved.map((f) => [f.id, f])),
    after = new Map(current.map((f) => [f.id, f]));
  return [...new Set([...after.keys(), ...before.keys()])].map((id) => {
    const a = before.get(id),
      b = after.get(id);
    const status =
      a?.raw == null || b?.raw == null
        ? "Unknown"
        : a.raw === b.raw
          ? "Same"
          : "Different";
    const detail = status === "Different" && a.display === b.display;
    function show(item) {
      if (!item) return "Not scanned";
      return detail ? item.display + " · " + item.raw : item.display;
    }
    return {
      id,
      label: (b ?? a).label,
      group: (b ?? a).group,
      status,
      previous: show(a),
      current: show(b),
    };
  });
}
