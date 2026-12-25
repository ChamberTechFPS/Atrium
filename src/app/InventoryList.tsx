import { useState } from "react";
import type { Inventory } from "./types";

type Kind = "applications" | "drivers";
type Entry = { name: string; version?: string; origin: string };

const sections = {
  applications: ["Installed", "Startup"],
  drivers: ["Graphics", "Audio", "Network", "System"],
};
const explanations = {
  applications:
    "Desktop apps registered with Windows and the startup entries in the registry. Store apps, startup folders and scheduled tasks aren’t listed. A startup entry doesn’t mean the app is running.",
  drivers:
    "Every driver Windows has registered, including ones for devices that aren’t connected. Get updates from the hardware maker’s support page. Change one driver at a time, then test.",
};

function entriesIn(inventory: Inventory, kind: Kind, section: string): Entry[] {
  if (kind === "drivers")
    return inventory.drivers
      .filter(([, , category]) => category === section)
      .map(([name, version, , origin]) => ({ name, version, origin }));
  if (section === "Installed")
    return inventory.apps.map(([name, version, origin]) => ({
      name,
      version,
      origin,
    }));
  return inventory.startup.map(([name, scope]) => ({
    name,
    origin: scope === "PC" ? "Every account" : "This account",
  }));
}

export function InventoryList({
  kind,
  inventory,
  failed,
}: {
  kind: Kind;
  inventory?: Inventory;
  failed: boolean;
}) {
  const [section, setSection] = useState(sections[kind][0]);
  const [filter, setFilter] = useState("");
  const wanted = filter.trim().toLowerCase();
  const entries = (inventory ? entriesIn(inventory, kind, section) : [])
    .filter(({ name, version, origin }) =>
      [name, version, origin].join(" ").toLowerCase().includes(wanted),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="station">
      <p>{explanations[kind]}</p>
      <div className="bar">
        {sections[kind].map((name) => (
          <button
            key={name}
            aria-pressed={section === name}
            onClick={() => {
              setSection(name);
              setFilter("");
            }}
          >
            {name}
          </button>
        ))}
        <input
          type="search"
          aria-label={"Filter " + kind}
          placeholder="Filter by name or vendor"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <h2>
        {section} · {entries.length}
      </h2>
      <div className="panel">
        {entries.map(({ name, version, origin }, i) => (
          <div className="line" key={i}>
            <div className="grow">
              <strong>{name}</strong>
              {origin && <p>{origin}</p>}
            </div>
            {version !== undefined && <small>{version || "No version"}</small>}
          </div>
        ))}
        {!entries.length && (
          <p className="empty">
            {failed
              ? "Atrium couldn’t read this list. Rescan to try again."
              : !inventory
                ? "Reading the list…"
                : wanted
                  ? "Nothing matches that filter."
                  : "Nothing to list here."}
          </p>
        )}
      </div>
    </section>
  );
}
