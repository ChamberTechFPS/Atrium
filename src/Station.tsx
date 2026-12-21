import { Gateway } from "./Gateway";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  LayoutDashboard,
  Gamepad2,
  ShieldCheck,
  ListChecks,
  SlidersHorizontal,
  Cpu,
  Monitor,
  HardDrive,
  Network,
  Mouse,
  Boxes,
  AppWindow,
  Cable,
  Fingerprint,
  Palette,
  FlaskConical,
  Activity,
  History,
  Layers,
  Undo2,
  Settings,
  Headset,
  Search,
  X,
  ChevronDown,
  Check,
  Circle,
  ArrowRight,
  Moon,
  Gauge,
  Clock,
  Zap,
  PanelLeft,
  type LucideIcon,
} from "lucide-react";
import type { Data } from "./main";
import { definitions, readProtections, featureRules } from "./model.mjs";

export const names = [
  "Home",
  "PC settings",
  "Games",
  "Game settings",
  "Benchmark",
  "Match Ready",
  "Protected features",
  "Applications",
  "Drivers",
  "Monitoring",
  "Trusted sessions",
  "ChamberTech",
  "CPU & power",
  "Graphics",
  "Memory & storage",
  "Network & updates",
  "Input & latency",
  "Services & startup",
  "Privacy",
  "Personalization",
  "Run history",
];
export const groups: Record<
  number,
  (r: { id: string; category?: string }) => boolean
> = {
  12: (r) =>
    [
      "power-throttling",
      "power-processor",
      "power-pcie",
      "power-usb",
      "power-standby",
      "power-display",
      "power-oled",
      "foreground-boost",
      "scheme",
      "fast-start",
      "game-priority",
      "game-mode-on",
      "auto-game-mode",
      "usb-global",
    ].includes(r.id),
  13: (r) =>
    [
      "gpu-scheduling",
      "windowed-games",
      "game-mode-on",
      "auto-game-mode",
      "power-display",
      "power-oled",
      "game-capture-off",
      "capture-policy",
      "oled-bar",
      "driver-search",
    ].includes(r.id),
  14: (r) =>
    [
      "kernel-memory",
      "ntfs",
      "power-disk",
      "service-sysmain",
      "service-wsearch",
      "boot",
      "task-microsoft-windows-diskdiagnosticdatacollector",
      "fast-start",
    ].includes(r.id),
  15: (r) => r.category === "Network & updates",
  16: (r) =>
    [
      "mouse-accel-off",
      "controller-bar",
      "power-usb",
      "usb-global",
      "access-sticky",
      "access-toggle",
      "access-filter",
      "game-priority",
      "foreground-boost",
      "service-xboxgipsvc",
      "service-tabletinputservice",
    ].includes(r.id),
  17: (r) =>
    ["Services", "Scheduled tasks", "Background apps"].includes(
      r.category || "",
    ),
  18: (r) =>
    ["Privacy & suggestions", "Windows security"].includes(r.category || ""),
  19: (r) => r.category === "Desktop & input",
};
const routes: [string, [number | string, LucideIcon, string?][]][] = [
  [
    "Overview",
    [
      [0, LayoutDashboard, "Dashboard"],
      [2, Gamepad2],
      [5, ListChecks],
    ],
  ],
  [
    "Optimization",
    [
      [1, SlidersHorizontal],
      [6, ShieldCheck],
      [12, Cpu],
      [13, Monitor],
      [14, HardDrive],
      [15, Network],
      [16, Mouse],
      [17, Boxes],
    ],
  ],
  [
    "Performance",
    [
      [4, FlaskConical],
      [9, Activity],
      [20, History],
      [10, Clock],
    ],
  ],
  [
    "Management",
    [
      [7, AppWindow],
      [8, Cable],
      [18, Fingerprint],
      [19, Palette],
    ],
  ],
  [
    "System",
    [
      ["profiles", Layers, "Profiles"],
      ["recovery", Undo2, "Recovery"],
      [11, Headset],
      ["settings", Settings, "Settings"],
    ],
  ],
];
export function Sidebar({
  page,
  brand,
  move,
  show,
  compact,
  collapse,
}: {
  page: number;
  brand: ReactNode;
  move: (i: number) => void;
  show: (key: string) => void;
  compact: boolean;
  collapse: () => void;
}) {
  const [closed, toggle] = useState<string[]>([]);
  useEffect(() => {
    const group = routes.find(([, items]) =>
      items.some(([id]) => id === (page === 3 ? 2 : page)),
    )?.[0];
    if (group)
      toggle((old) =>
        old.includes(group) ? old.filter((s) => s !== group) : old,
      );
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(".railItem[aria-current]")
        ?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [page, compact]);
  return (
    <aside className="rail">
      <div className="railBrand">
        {brand}
        <button
          title={compact ? "Expand navigation" : "Collapse navigation"}
          aria-label={compact ? "Expand navigation" : "Collapse navigation"}
          onClick={collapse}
        >
          <PanelLeft />
        </button>
      </div>
      <nav aria-label="Main navigation">
        {routes.map(([title, items]) => (
          <div className="railGroup" key={title}>
            {!compact && (
              <button
                className="railHead"
                aria-expanded={!closed.includes(title)}
                onClick={() =>
                  toggle(
                    closed.includes(title)
                      ? closed.filter((t) => t !== title)
                      : [...closed, title],
                  )
                }
              >
                {title}
                <ChevronDown />
              </button>
            )}
            {(compact || !closed.includes(title)) &&
              items.map(([id, Icon, label]) => {
                const name = label ?? names[+id];
                return (
                  <button
                    key={id}
                    className="railItem"
                    title={name}
                    aria-label={name}
                    aria-current={
                      (page === 3 ? 2 : page) === id ? "page" : undefined
                    }
                    onClick={() =>
                      typeof id === "number" ? move(id) : show(id)
                    }
                  >
                    <Icon />
                    <span>{name}</span>
                  </button>
                );
              })}
          </div>
        ))}
      </nav>
      <div className="railFooter">
        <i />
        <span>0.7</span>
        <button
          title="Open recovery"
          aria-label="Open recovery"
          onClick={() => show("recovery")}
        >
          <Undo2 />
        </button>
        <button
          title="Open settings"
          aria-label="Open settings"
          onClick={() => show("settings")}
        >
          <Settings />
        </button>
      </div>
    </aside>
  );
}

export function Finder({
  move,
  show,
  search,
  open,
  games,
}: {
  move: (id: number) => void;
  show: (id: string) => void;
  search: (s: string) => void;
  open: (i: number) => void;
  games: Data["games"];
}) {
  const [q, set] = useState(""),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.ctrlKey &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const term = q.trim().toLowerCase();
  const hits = term
    ? [
        ...routes.flatMap(([, r]) =>
          r.map(([id, , label]) => ({
            name: label ?? names[+id],
            kind: "Workspace",
            act: () => (typeof id === "number" ? move(id) : show(id)),
          })),
        ),
        ...games.map((g, i) => ({
          name: g.name,
          kind: "Game",
          act: () => open(i),
        })),
        ...Object.entries(definitions).map(([id, r]) => ({
          name: r.name as string,
          kind: r.category as string,
          act: () => search(id),
        })),
      ]
        .filter((x) => x.name.toLowerCase().includes(term))
        .slice(0, 6)
    : [];
  return (
    <div
      className="finder"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set("");
      }}
    >
      <Search />
      <input
        ref={input}
        placeholder="Search settings, games and tools"
        aria-label="Search Atrium"
        value={q}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") set("");
          if (e.key === "Enter" && term) {
            hits.length ? hits[0].act() : search(q);
            set("");
            input.current?.blur();
          }
        }}
      />
      {q ? (
        <button onClick={() => set("")} aria-label="Clear search">
          <X />
        </button>
      ) : (
        <kbd>Ctrl K</kbd>
      )}
      {term && (
        <div className="hits">
          {hits.map((x) => (
            <button
              key={x.kind + x.name}
              onClick={() => {
                x.act();
                set("");
              }}
            >
              {x.name}
              <small>{x.kind}</small>
            </button>
          ))}
          <button
            onClick={() => {
              search(q);
              set("");
            }}
          >
            Search all Windows settings <ArrowRight />
          </button>
        </div>
      )}
    </div>
  );
}
type Entry = [string, string, string, string?];
export type Info = {
  apps: Entry[];
  drivers: Entry[];
  startup: [string, string][];
  restart: boolean;
  scheme: string;
  helpers: string[];
  maxHz: number | null;
  disk: [number, number] | null;
};
export function planLabel(id?: string) {
  const known: Record<string, string> = {
    "381b4222": "Balanced",
    "8c5e7fda": "High performance",
    a1841308: "Power saver",
    e9a42b02: "Ultimate performance",
  };
  return id
    ? known[id.slice(0, 8).toLowerCase()] || "Custom · " + id
    : "Unknown";
}
export function useStation(data?: Data) {
  const [info, update] = useState<Info>(),
    [session, track] = useState(""),
    [failed, fail] = useState(false);
  useEffect(() => {
    if (!data) return;
    let live = true;
    invoke<Info>("inventory")
      .then((v) => {
        if (live) {
          update(v);
          fail(false);
        }
      })
      .catch(() => {
        if (live) {
          update(undefined);
          fail(true);
        }
      });
    return () => {
      live = false;
    };
  }, [data]);
  useEffect(() => {
    if (!data) return;
    let live = true;
    const poll = () =>
      invoke<string>("session_status")
        .then((s) => {
          if (live) track(s);
        })
        .catch(() => {});
    void poll();
    const timer = setInterval(poll, 3500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [data]);
  async function change(slug: string) {
    track(await invoke<string>("session", { slug }));
  }
  return { info, session, change, failed };
}
type Station = ReturnType<typeof useStation>;
const gb = (v: number) => (v / 1073741824).toFixed(1) + " GB";
export function HardwareNote({
  page,
  info,
  hw,
}: {
  page: number;
  info?: Info;
  hw: Data["hw"];
}) {
  const notes: Record<number, [string, string]> = {
    12: [
      hw.cpu || "Processor",
      hw.cores +
        " cores · " +
        hw.threads +
        " threads · " +
        planLabel(info?.scheme),
    ],
    13: [
      hw.gpus[0]?.name || "Graphics",
      hw.width +
        " × " +
        hw.height +
        " · " +
        hw.refresh +
        " Hz" +
        (info?.maxHz
          ? " · Windows lists up to " + info.maxHz + " Hz at this resolution"
          : ""),
    ],
    14: [
      (hw.ramGb || "Unknown") + " GB RAM",
      info?.disk
        ? gb(info.disk[0]) +
          " free of " +
          gb(info.disk[1]) +
          " on the Windows drive"
        : "Drive capacity unavailable",
    ],
    15: [
      "Network & Windows Update",
      "These settings affect Windows behavior. They cannot predict game-server ping.",
    ],
    16: [
      "Mouse, USB and controllers",
      "Check your aim and controller bindings in practice after changes. FPS does not measure input delay.",
    ],
    17: [
      "Background activity",
      (info?.startup.length ?? "Unknown") +
        " registry startup entries · Service changes can affect every account.",
    ],
    18: [
      "Privacy & security",
      "Review effects on protection, diagnostics and convenience independently of performance.",
    ],
    19: [
      "Windows desktop",
      "Choose your own shortcuts, visual effects, File Explorer and taskbar preferences.",
    ],
  };
  const n = notes[page];
  return n ? (
    <div className="workNote">
      <span>
        <strong>{n[0]}</strong>
        <p>{n[1]}</p>
      </span>
    </div>
  ) : null;
}
export function Inventory({
  info,
  drivers,
  failed,
}: {
  info?: Info;
  drivers: boolean;
  failed: boolean;
}) {
  const [filter, set] = useState(""),
    [tab, choose] = useState(drivers ? "Graphics" : "Installed");
  const categories = drivers
    ? ["Graphics", "Audio", "Network", "System"]
    : ["Installed", "Startup"];
  const rows = info
    ? drivers
      ? info.drivers.filter((r) => r[2] === tab).map(([n, v, , p]) => [n, v, p])
      : tab === "Installed"
        ? info.apps
        : info.startup
    : [];
  const visible = rows.filter((r) =>
    r.join(" ").toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <section className="station">
      <p>
        {drivers
          ? "Registered driver versions can include inactive devices. Use the hardware manufacturer's support page for updates. Change one driver at a time and retest."
          : "Read-only inventory of desktop uninstall records and registry Run entries. Store packages, startup folders and scheduled tasks may be missing. A startup entry does not prove an app is running."}
      </p>
      <div className="bar">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => {
              choose(c);
              set("");
            }}
            aria-pressed={tab === c}
          >
            {c}
          </button>
        ))}
        <input
          type="search"
          aria-label="Filter inventory"
          placeholder="Filter by name or vendor"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <h2>
        {tab} · {visible.length}
      </h2>
      <div className="panel">
        {visible.map(([n, v, p], i) => (
          <div className="line" key={i}>
            <div className="grow">
              <strong>{n}</strong>
              {p && <p>{p}</p>}
            </div>
            <small>{v || "Unknown"}</small>
          </div>
        ))}
        {!visible.length && (
          <p className="empty">
            {failed
              ? "Inventory unavailable. Rescan to retry."
              : info
                ? "No matching entries."
                : "Reading inventory…"}
          </p>
        )}
      </div>
    </section>
  );
}

export function Match({
  station,
  games,
  selectGame,
  game,
  active,
  hw,
  move,
  issues,
  open,
}: {
  station: Station;
  games: Data["games"];
  selectGame: (g: Data["games"][number]) => void;
  game?: Data["games"][number];
  active: string[];
  hw: Data["hw"];
  move: (i: number) => void;
  issues: number;
  open: () => void;
}) {
  const { info, session, change } = station;
  const [marks, tick] = useState<string[]>([]),
    [message, report] = useState(""),
    [busy, setBusy] = useState(false);
  const guards = featureRules
    .filter((f) => readProtections().includes(f.id))
    .map((f) => f.name);
  const checks = [
    "My microphone and game audio work",
    "My mouse or controller feels right",
    "Recording and overlays are set as intended",
    "I joined a practice session successfully",
  ];
  const faster = !!info?.maxHz && hw.refresh > 1 && info.maxHz > hw.refresh + 1;
  const rows: [string, string, boolean, () => void][] = [
    [
      "Windows display",
      hw.width +
        " × " +
        hw.height +
        " at " +
        hw.refresh +
        " Hz" +
        (faster
          ? ". Windows lists up to " +
            info?.maxHz +
            " Hz. Check your intended mode."
          : ""),
      faster,
      () => move(13),
    ],
    [
      game?.name || "Game",
      !game
        ? "Choose a game"
        : active.includes(game.slug)
          ? "Running · edits paused"
          : game.manual.length
            ? "Manual checklist"
            : !game.found
              ? "No installation detected"
              : game.issue || "Configuration detected",
      !game?.found || !!game?.issue,
      open,
    ],
    [
      "Windows restart",
      !info
        ? "Unknown"
        : info.restart
          ? "Restart marker found. Save work and check Windows Update."
          : "No Windows Update or servicing restart marker found",
      !info || info.restart,
      () => move(15),
    ],
    [
      "Changed back",
      issues
        ? issues + " eligible settings differ from the last verified writes"
        : "No eligible differences flagged",
      !!issues,
      () => move(0),
    ],
    [
      "Protected features",
      guards.join(" · ") ||
        "None selected. Check what you need before applying tweaks.",
      !guards.length,
      () => move(6),
    ],
    [
      "Companion apps",
      info?.helpers.join(", ") || "No known helpers observed in the last scan",
      false,
      () => move(7),
    ],
  ];
  return (
    <div className="station">
      <div className="workNote">
        <span>
          <strong>Before you queue</strong>
          <p>
            Use Rescan after a change. A clean check cannot certify anti-cheat
            access or stability.
          </p>
        </span>
        {games.some(g=>g.found||active.includes(g.slug))?
        <select aria-label="Match game" value={game?.slug||""} onChange={e=>{const choice=games.find(g=>g.slug===e.target.value); if(choice)selectGame(choice)}}>
          {!game&&<option disabled value="">Choose game</option>}
          {games.filter(g=>g.found||active.includes(g.slug)).map(g=><option key={g.slug} value={g.slug}>{g.name}</option>)}
        </select>:<button onClick={() => move(2)}>Find games</button>}
      </div>
      <div className="stationCols">
        <section>
          <h2>PC checks</h2>
          <div className="panel">
            {rows.map(([name, value, warn, act]) => (
              <button key={name} className="line" onClick={act}>
                {warn ? (
                  <Circle className="attention" />
                ) : (
                  <Check className="good" />
                )}
                <div className="grow">
                  <strong>{name}</strong>
                  <p>{value}</p>
                </div>
                <ArrowRight />
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>
            Practice · {marks.length} / {checks.length}
          </h2>
          <div className="panel">
            {checks.map((c) => (
              <label className="line" key={c}>
                <input
                  type="checkbox"
                  checked={marks.includes(c)}
                  onChange={() =>
                    tick(
                      marks.includes(c)
                        ? marks.filter((x) => x !== c)
                        : [...marks, c],
                    )
                  }
                />
                {c}
              </label>
            ))}
          </div>
          <div className="sessionCard panel">
            <div className="scope">
              <Moon />
              Temporary game session
            </div>
            <p>
              {game || session
                ? "Keep the display and PC awake while " +
                  (session || game?.name) +
                  " runs."
                : "Choose a game and launch it to keep this PC awake while playing."}{" "}
              Ends when the game or Atrium closes. Uses more power and leaves
              the power plan unchanged.
            </p>
            <button
              disabled={busy || (!session && !game)}
              onClick={async () => {
                setBusy(true);
                report("");
                try {
                  await change(session ? "" : game!.slug);
                } catch (e) {
                  report(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {session ? "End session" : "Start awake session"}
            </button>
            {message && <p role="alert">{message}</p>}
          </div>
          <Gateway />
        </section>
      </div>
    </div>
  );
}
type Sample = {
  gpu: number | null;
  cpu: number | null;
  memory: number | null;
  free: number;
  total: number;
  source: string;
};
export function MonitorPanel({ info }: { info?: Info }) {
  const [series, append] = useState<Sample[]>([]),
    [paused, pause] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    if (paused) return;
    let live = true;
    const poll = () =>
      invoke<Sample>("telemetry")
        .then((v) => {
          if (live) {
            append((s) => [...s.slice(-59), v]);
            fail(false);
          }
        })
        .catch(() => {
          if (live) fail(true);
        });
    void poll();
    const t = setInterval(poll, 1000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [paused]);
  const last = series.at(-1);
  return (
    <div className="station">
      <div className="workNote">
        <span>
          <strong>
            {error
              ? "Readings unavailable"
              : paused
                ? "Paused"
                : "System activity"}
          </strong>
          <p>
            Last 60 samples · one per second on this page ·{" "}
            {last?.source || "Checking power source"}
          </p>
        </span>
        <button onClick={() => pause(!paused)}>
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
      <div className="stationCols">
        {(["cpu", "memory", "gpu"] as const).map((k) => {
          const values = series.flatMap((s, i) =>
            s[k] == null ? [] : [[i, s[k]]],
          );
          return (
            <div key={k} className={"chart panel " + k}>
              <div className="scope">
                {k === "cpu" ? <Cpu /> : <HardDrive />}
                {k === "cpu"
                  ? "CPU load"
                  : k === "gpu"
                    ? "Busiest GPU engine"
                    : "Physical memory in use"}
              </div>
              <strong>
                {last?.[k] != null ? last[k].toFixed(0) + "%" : "—"}
              </strong>
              <svg
                viewBox="0 0 590 140"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M0 35H590 M0 70H590 M0 105H590"
                  stroke="currentColor"
                  opacity=".14"
                />
                <polyline
                  points={values
                    .map(
                      ([i, x]) =>
                        10 * (60 - series.length + i) + "," + (138 - 1.36 * x),
                    )
                    .join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <p>
                {k === "memory" && last?.total
                  ? gb(last.free) + " available of " + gb(last.total)
                  : values.length
                    ? "Peak " +
                      Math.max(...values.map((x) => x[1])).toFixed(0) +
                      "%"
                    : "Waiting for samples or unavailable"}
              </p>
            </div>
          );
        })}
      </div>
      <h2>Last scan</h2>
      <div className="panel">
        {[
          ["Power plan", planLabel(info?.scheme)],
          [
            "System drive",
            info?.disk ? gb(info.disk[0]) + " available" : "Unknown",
          ],
          ["Known helpers", info?.helpers.join(", ") || "None reported"],
        ].map(([n, v]) => (
          <div key={n} className="line">
            <strong>{n}</strong>
            <span>{v}</span>
          </div>
        ))}
      </div>
      <p>
        These are system-wide readings. Use Benchmark for per-game frame times.
        CPU or memory load alone cannot identify a bottleneck.
      </p>
    </div>
  );
}
