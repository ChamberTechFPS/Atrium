import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Activity, Pin, ChevronDown,
  Monitor,
  Gamepad2,
  Layers,
  History,
  Settings,
  Cpu,
  MemoryStick,
  Gpu,
  ArrowRight,
  ArrowUpRight,
  RefreshCw,
  ShieldCheck,
  ChevronRight,
  Check,
  X,
  Upload,
  Download,
  Sparkles,
  Trophy,
  FolderClock,
  Plus,
  ArrowLeft,
  RotateCcw,
} from "lucide-react";
import { plan, definitions, picks, parseProfile, setRule } from "./model.mjs";
import "./style.css";
import "./dashboard.css";
import { PCSettings, PCDetails, PCReview, type PCInfo } from "./PCSettings";
import { HardwareArt } from "./HardwareArt";
import { Setup, type SetupResult } from "./Setup";
import { esportsRules, withEsports, uniqueName } from "./recommend.mjs";
import {Benchmark} from "./Benchmark";
import "./portal.css";
import {Protection} from "./Protection";
import {protectedBy,readProtections} from "./model.mjs";
import {Discovery} from "./Discovery";
import {Chamber} from "./Chamber";
import {Trusted,lastTrusted} from "./Trusted";
import {Sidebar,Finder,names,groups,useStation,Match,MonitorPanel,HardwareNote,Inventory,planLabel} from "./Station";
import { Clock, ListChecks } from "lucide-react";
import "./station.css";
type Profile = { name: string; rules: Record<string, string>; preset?: string };
type Row = Partial<PCInfo> & {
  id: string;
  name: string;
  now: string | null;
  want: string;
  values: Record<string, string>;
  supported: boolean;
  why: string;
  source?: string;
  /** Atrium applied this value and something has since changed it back. */
  reset?: boolean;
};
type Item = Row & {
  key: string;
  mode: string;
  value: string;
  ready: boolean;
  reason: string;
};
type Game = {
  slug: string;
  name: string;
  running: boolean;
  found: boolean;
  manual: { label: string; why: string; value: string }[];
  issue?: string;
  rows: Row[];
};
type Hardware = {
  device?: string;
  cpu: string;
  gpus: { name: string; vramGb: number; driver: string }[];
  cores: number;
  threads: number;
  width: number;
  height: number;
  refresh: number;
  board: string;
  os: string;
  ramGb: number;
  osVersion: string;
};
export type Data = {
  hw: Hardware;
  windows: Row[];
  version: number;
  games: Game[];
  history: {
    at: number;
    report?: {
      id: string;
      label?: string;
      before: string | null;
      after: string;
      status?: string;
    }[];
    changes: { id: string; before?: string | null; after?: string }[];
  }[];
  original: string[];
};

const tiles: Record<string, string> = {
  "call-of-duty": "CoD",
  cs2: "CS2",
  fortnite: "FN",
  "rocket-league": "RL",
  valorant: "V",
};
const winDefs = definitions as Record<string, Partial<Row>>;
const native = isTauri();
function saved<T>(key: string, def: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? def;
  } catch {
    return def;
  }
}
const base: Profile = {
  name: "Competitive",
  rules: {
    "windows/menu-delay-off": "protect",
    "windows/min-animate": "protect",
  },
};
function pretty(r: Row, v: string | null) {
  if (v && r.id === "FrameRateLimit" && Number.isFinite(Number(v)))
    return Number(v) === 0 ? "Unlimited" : Number(v) + " FPS";
  if (r.id === "menu-delay-off" && v && v !== "0") return v + " ms";
  return v == null ? "Not set" : (r.values[v] ?? v);
}
function explanation(r: Item) {
  if (!r.supported)
    return "Atrium couldn’t verify this setting on your PC. It will stay untouched.";
  if (r.mode !== "auto" && r.mode !== "protect" && r.value !== r.want)
    return (
      "You chose a custom value. The automatic recommendation is " +
      pretty(r, r.want) +
      "."
    );
  if (r.reason === "Incompatible choice")
    return "Your saved choice is unavailable on this PC. Choose Automatic or keep the current value.";
  return (
    (
      {
        PreferredFeatureLevel:
          "Performance mode simplifies graphics to reduce the work your GPU does each frame.",
        PreferredRHI:
          "Fortnite’s recommended Performance mode uses DirectX 12. Changing this may require restarting the game.",
        FrameRateLimit:
          "Match the frame limit to your display’s refresh rate. This can smooth frame delivery but limits peak FPS.",
        bUseVSync:
          "Turning off V-Sync can shorten input delay. You may see horizontal tearing during fast turns.",
        LatencyTweak2:
          "NVIDIA Reflex can reduce input delay. Boost may increase power use.",
      } as Record<string, string>
    )[r.id] ?? r.why
  );
}
function buttonClass(on: boolean) {
  return on ? "on" : "";
}
function Privacy() {
  return (
    <>
      <h2>Privacy policy</h2>
      <p>
        Atrium runs offline without accounts, analytics or telemetry. It reads
        hardware and driver information, game locations, supported settings and
        running game names on this PC. It uses them to prepare your plan and
        avoid changing open games.
      </p>
      <p>
        The setup scan includes your device type. Inventory reads installed desktop software, Run entries, driver versions and selected companion process names. Saved benchmarks and trusted sessions can include hardware details, game settings and notes. Atrium saves your profile choices, display
        preference and game detection setting locally. Recovery records in{" "}
        <code>{String.raw`%LOCALAPPDATA%\app.atrium.desktop`}</code> can include
        local paths and complete copies of modified game files. Atrium retains
        original backups and the last ten optimization records. Removing these
        files can prevent recovery. Machine-wide changes also save earlier
        Windows values in{" "}
        <code>{String.raw`HKLM\SOFTWARE\Atrium\Recovery`}</code>. These local
        copies remain after undo so earlier backups can still be verified.
      </p>
      <p>
        Atrium exports profiles, benchmarks, snapshots and support reports to local files on request. Review these before sharing. Signed catalogs and recommendations are imported from disk.
      </p>
    </>
  );
}
function App() {
  const [data, setData] = useState<Data>(),
    [page, go] = useState(0),
    [busy, setBusy] = useState(false),
    [msg, notify] = useState(""),
    [error, fail] = useState(""),
    [modal, show] = useState(""),
    [setup, step] = useState<"first" | "again" | null>(
      saved("complete", false) ? null : "first",
    );
  const station=useStation(data)
 const [compact,collapse]=useState(()=>saved("compactSidebar",false))
 const [lookup,find]=useState("")
 const [snooze,later]=useState(false)
 const [,redraw]=useState(0)
 useEffect(()=>{
 const changed=()=>redraw(n=>n+1)
 window.addEventListener("atrium-protection",changed)
 window.addEventListener("atrium-trusted",changed)
 return ()=>{window.removeEventListener("atrium-protection",changed);window.removeEventListener("atrium-trusted",changed)}
 },[])
 const [oled, screenType] = useState<string>(saved("oled", "unknown"));
  const [profiles, save] = useState<Profile[]>(() =>
      withEsports(saved<Profile[]>("profiles", [base])),
    ),
    [index, choose] = useState<number>(saved("profileIndex", 0));
  const [slug, select] = useState(saved("slug", "")),
    [detect, watch] = useState(saved("detect", true));
  const [pins,pin]=useState<string[]>(()=>saved("pinnedGames",[]));
  const [active, track] = useState<string[]>([]);
  const [scanned, markScan]=useState("");
  const [label, name] = useState(""),
    [preview, stage] = useState<Profile>();
  const dialog = useRef<HTMLDialogElement>(null);
  const stored = profiles[index] ?? base;
  const esports = stored.preset === "esports";
  const profile: Profile = esports
    ? { ...stored, rules: esportsRules(oled) }
    : stored;
  const games = data?.games ?? [],
    game =
      games.find((g) => g.slug === slug) ??
      games.find((g) => g.found) ??
      games[0];
  const pc = data?.hw;
  const windows: Item[] = plan(
    data?.windows.map((r) => ({ ...r, ...winDefs[r.id] })) ?? [],
    profile.rules,
    "windows",
  );
  const settings: Item[] = plan(
    game?.rows ?? [],
    profile.rules,
    game?.slug ?? "",
  );
  const playing = (g: Game) => active.includes(g.slug);
  const editable = (g: Game) => !playing(g) && !g.issue && !g.manual.length;
  const controls=page===1||!!groups[page];const pcScope = page === 0 || controls;
  // Re-apply reviews only the settings that were changed back, not everything pending.
  const [resetOnly, onlyResets] = useState(false);
  const resetsOnly = resetOnly && modal === "review";
  const review = (
    pcScope ? windows : game && editable(game) ? settings : []
  ).filter((r) => r.ready && (!resetsOnly || r.reset));
  const pcPending = picks(windows).length;
  const pcMatched = windows.filter(r=>r.reason==="Already set").length;
  const pcUnavailable = windows.filter(r=>r.reason==="Unavailable"||r.reason==="Incompatible choice").length;
  const scopeName = pcScope ? "Windows" : game?.name;
  const count = review.length;
  const [filter, setFilter] = useState(false);
  const labelCount = (n: number) => (n === 1 ? "1 change" : n + " changes");
  const available = (g: Game) =>
    picks(plan(g.rows, profile.rules, g.slug)).length;
  const changedBack = (items: Item[]) =>
    items.filter((r) => r.ready && r.reset).length;
  const gameResets = (g: Game) =>
    changedBack(plan(g.rows, profile.rules, g.slug));
  const settingCount = (n: number) => (n === 1 ? "1 setting" : n + " settings");
  const gameStatus = (g: Game) =>
    !g.found || playing(g) || g.manual.length || g.issue
      ? title(g)
      : gameResets(g)
        ? settingCount(gameResets(g)) + " changed back"
        : available(g)
          ? labelCount(available(g)) + " to review"
          : "No pending changes";
  const applied = data?.history.length ?? 0;
  const found = games.filter((g) => g.found);
  const pcResets = changedBack(windows);
  const resetGames = found
    .filter(editable)
    .map((g) => ({ g, n: gameResets(g) }))
    .filter(({ n }) => n > 0);
  const title = (g: Game) =>
    playing(g)
      ? "Running"
      : !g.found
        ? "Not detected"
        : g.manual.length
          ? "Manual guide"
          : g.issue
            ? "Review needed"
            : "Detected";
  function navigate(i: number) {
    find("");
    notify("");
    setFilter(false);
    go(i);
    window.scrollTo(0, 0);
  }
  function selectGame(g: Game) {
    select(g.slug);
    localStorage.setItem("slug", JSON.stringify(g.slug));
  }
  async function refresh() {
    if (!native)
      throw Error(
        "Open Atrium.exe to scan your PC. This browser has no access to Windows settings.",
      );
    const result = await invoke<Data>("scan");
    setData(result);later(false);
    markScan(new Date().toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}));
    track(result.games.filter((g) => g.running).map((g) => g.slug));
    fail("");
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    notify("");
    try {
      await fn();
    } catch (e) {
      if (data) notify(String(e));
      else fail(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!setup && !data) void run(refresh);
  }, [setup]);
  useEffect(() => {
    if (setup || !data || !detect || !native) return;
    let live = true;
    const timer = setInterval(
      () =>
        invoke<string[]>("running")
          .then((ids) => {
            if (live) track(ids);
          })
          .catch(() => {}),
      7000,
    );
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [detect, data, setup]);
  useEffect(() => {
    localStorage.setItem("profiles", JSON.stringify(profiles));
    localStorage.setItem("profileIndex", String(index));
  }, [profiles, index]);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
    if (modal !== "review") onlyResets(false);
  }, [modal]);
  function update(rules: Profile["rules"]) {
    if (esports) {
      const name = uniqueName(profiles, "Esports copy");
      save([...profiles, { name, rules }]);
      choose(profiles.length);
      notify(
        "Saved your changes to " +
          name +
          ". The Esports preset stays available.",
      );
      return;
    }
    save(profiles.map((p, i) => (i === index ? { name: p.name, rules } : p)));
  }
  function setMode(k: string, m: string) {
    update(setRule(profile.rules, k, m));
  }
  function add(p: Profile) {
    save([...profiles, { ...p, name: uniqueName(profiles, p.name) }]);
    choose(profiles.length);
    name("");
    show("");
    navigate(0);
  }
  function toggleDetection() {
    localStorage.setItem("detect", String(!detect));
    watch(!detect);
  }
  function startSetup() {
    if (busy) return;
    window.scrollTo(0, 0);
    show("");step("again");
  }
  function finish(result: SetupResult) {
    const gameRules = Object.fromEntries(
      Object.entries(profile.rules).filter(
        ([id]) => !id.startsWith("windows/"),
      ),
    );
    const rules = { ...gameRules, ...result.rules };
    const same = profiles.findIndex(
      (p) =>
        p.preset === "personal" &&
        JSON.stringify(p.rules) === JSON.stringify(rules),
    );
    if (same === -1)
      save([
        ...profiles,
        {
          name: uniqueName(profiles, "Personalized"),
          rules,
          preset: "personal",
        },
      ]);
    choose(
      result.esports
        ? profiles.findIndex((p) => p.preset === "esports")
        : same < 0
          ? profiles.length
          : same,
    );
    localStorage.setItem("oled", JSON.stringify(result.oled));
    screenType(result.oled);
    localStorage.setItem("detect", String(result.detect));
    watch(result.detect);
    localStorage.setItem("complete", "true");
    step(null);
    navigate(result.review ? 1 : 0);
    if (result.review) {
      acknowledge(false);
      show("review");
    }
  }
  function apply() {
    if(!count||busy||(needsConsent&&!acknowledged))return;
    if(pcScope&&review.some(r=>protectedBy(r.id).length)){show("");notify("A protected feature changed. Review the updated plan.");return}
    show("");
    void run(async () => {
      const warnings = await invoke<string[]>("apply", {
        slug: pcScope ? "" : game.slug,
        windows: pcScope ? picks(review) : [],
        game: pcScope ? [] : picks(review),
        version: data?.version,
      });
      await refresh();
      navigate(0);
      notify(
        warnings.length
          ? warnings.join(" · ")
          : labelCount(count) +
              " verified for " +
              scopeName +
              ". See recent changes below.",
      );
    });
  }
  function undo(original: boolean) {
    show("");
    void run(async () => {
      await invoke("undo", { original, only: modal.startsWith("undo/")?modal.slice(5):null });
      await refresh();
      notify("Previous settings restored.");
    });
  }
  function download() {
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              format: 1,
              name: profile.name,
              rules: Object.entries(profile.rules),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.href = url;
    a.download = profile.name + ".atrium.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  async function importFile(file: File) {
    if (file.size > 100000) throw Error("Profile too large.");
    const p = parseProfile(JSON.parse(await file.text())) as Profile;
    stage(p);
    show("import");
  }
  async function catalog(files: File[]) {
    const content = files.find((f) => f.name.endsWith(".json")),
      signature = files.find((f) => f.name.endsWith(".sig"));
    if (
      !content ||
      !signature ||
      content.size > 1900000 ||
      signature.size !== 512
    )
      throw Error(
        "Select catalog.json and its matching 512-byte .sig file together.",
      );
    const bytes = async (f: File) =>
      Array.from(new Uint8Array(await f.arrayBuffer()));
    const result = await invoke<string>("install", {
      content: await bytes(content),
      signature: await bytes(signature),
    });
    await refresh();
    notify(result);
  }
  const hardware = [
    {
      icon: Cpu,
      label: "Processor",
      value: pc?.cpu,
      detail: pc?.cores ? pc.cores + " cores · " + pc.threads + " threads" : "",
    },
    {
      icon: Gpu,
      label: "Graphics",
      value: pc?.gpus[0]?.name,
      detail: pc?.gpus[0]?.driver?"Driver "+pc.gpus[0].driver:"Driver unavailable",
    },
    {
      icon: MemoryStick,
      label: "Memory",
      value: pc?.ramGb ? pc.ramGb + " GB" : null,
      detail: "Installed memory",
    },
    {
      icon: Monitor,
      label: "Display",
      value: pc?.width ? pc.width + " × " + pc.height : null,
      detail: pc?.refresh ? pc.refresh + " Hz" : "",
    },
  ];
  const stats = (
    <div className="stats">
      {hardware.map(({ icon: I, label, value, detail }) => (
        <article key={label}>
          <small>
            <I />
            {label}
          </small>
          <strong title={value ?? ""}>{value || "Unavailable"}</strong>
          {detail&&<p>{detail}</p>}
        </article>
      ))}
    </div>
  );
  function openGame(g:Game){selectGame(g);navigate(3)}
  function list(g: Game) {
    return (
      <button
        className={"line game " + buttonClass(g === game)}
        key={g.slug}
        onClick={()=>openGame(g)}
      >
        <i className={g.slug}>{tiles[g.slug] ?? g.name.slice(0, 2)}</i>
        <strong>{g.name}</strong>
        <small className={g.found ? "good" : ""}>{gameStatus(g)}</small>
        <ChevronRight />
      </button>
    );
  }
  const detection = (
    <button className="line" onClick={toggleDetection}>
      <div>
        <strong>Automatic game detection</strong>
        <p>
          Check for supported games every seven seconds while Atrium is open.
        </p>
      </div>
      <span className={"switch " + buttonClass(detect)}>
        {detect ? "On" : "Off"}
      </span>
    </button>
  );
  const picker = (
    <select
      aria-label="Game"
      value={game?.slug ?? ""}
      onChange={(e) =>
        selectGame(games.find((g) => g.slug === e.target.value)!)
      }
    >
      {games.map((g) => (
        <option key={g.slug} value={g.slug}>
          {g.name}
        </option>
      ))}
    </select>
  );
  function option(r: Item) {
    const values = Object.entries(r.values).filter(
      ([v]) => !r.source || v === r.want,
    );
    return (
      <div className="line setting" key={r.key}>
        <div>
          <strong>{r.name}</strong>
          <p>{explanation(r)}</p>
          <small>
            Current · {pretty(r, r.now)}
            {r.ready && <span className="accent">→ {pretty(r, r.value)}</span>}
          </small>
        </div>
        <span className={r.ready ? "accent" : ""}>
          {r.ready ? (r.reset ? "Changed back" : "Will change") : r.reason}
        </span>
        <select
          aria-label={r.name}
          value={r.mode}
          onChange={(e) => setMode(r.key, e.target.value)}
        >
          <option value="auto">Automatic</option>
          <option value="protect">Keep current</option>
          {values.map(([k, v]) => (
            <option key={k} value={k}>
              Custom · {v}
            </option>
          ))}
          {r.mode !== "auto" &&
            r.mode !== "protect" &&
            !values.some(([k]) => k === r.mode) && (
              <option value={r.mode}>Unavailable</option>
            )}
        </select>
      </div>
    );
  }
  const [acknowledged, acknowledge] = useState(false);
  const needsConsent = pcScope && review.some((r) => r.impact === "Caution");
  const needsAdmin = pcScope && review.some((r) => r.admin);
  const profileSelect = (
    <select
      className="profileSelect"
      title={profile.name}
      aria-label="Active profile"
      value={index}
      onChange={(e) => choose(Number(e.target.value))}
    >
      {profiles.map((p, i) => (
        <option value={i} key={i}>
          {p.name}
        </option>
      ))}
    </select>
  );
  const tuning = (items: Item[]) => {
    const untouched = items.filter((r) => !r.ready).length;
    return (
      <>
        <div className="toolbar">
          <div>
            <strong>
              {count ? labelCount(count) + " to review" : "No pending changes"}
            </strong>
            <p>
              {pcScope
                ? "Only Windows settings will change. Your game files stay untouched."
                : "Only " +
                  game.name +
                  " settings will change. Windows and other games stay untouched."}
            </p>
          </div>
          <button
            className="primary"
            disabled={!count || busy}
            onClick={() => show("review")}
          >
            Review {labelCount(count)}
            <ArrowRight />
          </button>
        </div>
        <div className="heading">
          <div className="scope">
            <Layers /> {profileSelect}
          </div>
          {(untouched > 0 || filter) && (
            <button
              className="text"
              aria-pressed={filter}
              onClick={() => setFilter(!filter)}
            >
              {filter ? "Show all settings" : "Show pending only"}
            </button>
          )}
        </div>
        <details className="explain">
          <summary>How do these choices work?</summary>
          <p>
            Automatic follows your profile’s recommendation. Choose a custom
            value to keep it across compatible updates, or Keep current to leave
            a setting alone. Your choices save to this profile. Nothing changes
            on your PC until you confirm.
          </p>
        </details>
        <div className="panel">
          {items.filter((r) => !filter || r.ready).map(option)}
          {filter && !items.some((r) => r.ready) && (
            <p className="empty">
              Nothing pending. Show all settings to see protected and skipped
              items.
            </p>
          )}
        </div>
      </>
    );
  };
  const historyList = (limit: number) => (
    <div className="panel">
      {!applied && (
        <div className="line noHistory">
          {limit===2?<HardwareArt pc/>:<FolderClock/>}
          <div className="grow">
            <strong>No changes yet</strong>
            <p>
              {limit===2?"After you apply settings, compare changes here or undo them in Recovery.":"Backups will appear here after your first change."}
            </p>
          </div>
        </div>
      )}
      {data?.history.slice(0, limit).map((entry, i) => {
        const rows = entry.report ?? [];
        const names = [
          ...new Set(
            entry.changes.map((c) =>
              winDefs[c.id]
                ? "Windows"
                : (games.find((g) => g.slug === c.id)?.name ?? c.id),
            ),
          ),
        ];
        return (
          <details
            className="record"
            key={entry.at + "-" + i}
            open={limit===10 && i===0}
          >
            <summary>
              {names.join(" + ")} ·{" "}
              {rows.length ? labelCount(rows.length) : "Earlier session"}{" "}
              <small>{new Date(entry.at * 1000).toLocaleString()}</small>
            </summary>
            {rows.length ? (
              rows.map((r, j) => {
                const def = winDefs[r.id];
                const savedState = entry.changes.find((c) => c.id === r.id);
                const showValue = (v: string | null) =>
                  def && !r.label
                    ? pretty({ ...def, id: r.id } as Row, v)
                    : (v ?? "Not set");
                return (
                  <div key={j} className="line">
                    <strong>{r.label ?? def?.name ?? r.id}</strong>
                    <span>
                      {showValue(r.before)} → {showValue(r.after)}
                    </span>
                    <small className={r.status === "Verified" ? "good" : ""}>
                      {r.status ?? "Unverified"}
                    </small>
                    {limit===10&&i===0&&def&&entry.changes.every(c=>!!winDefs[c.id])&&<button disabled={busy} onClick={()=>show("undo/"+r.id)}>Undo this change</button>}
                    {def && savedState?.after !== undefined && (
                      <PCDetails
                        r={{
                          ...(def as PCInfo),
                          now: savedState.before ?? null,
                          want: savedState.after,
                          supported: true,
                        }}
                      />
                    )}
                  </div>
                );
              })
            ) : (
              <p>This older backup has no per-setting report.</p>
            )}
          </details>
        );
      })}
    </div>
  );
  const utilities: Record<string,string>={profiles:"Profiles",settings:"Settings",recovery:"Recovery",hardware:"Your PC"};
  const utility=utilities[modal];
  const dialogBox = (
    <dialog ref={dialog} className={utility?"utility "+modal:""} aria-label={utility} onCancel={() => show("")}>
      <button aria-label="Close" className="close" onClick={() => show("")}>
        <X />
      </button>
      {utility ? <>
        <h2 className="utilityHeading">{utility}</h2>
        {msg&&<button className="notice" onClick={()=>notify("")}>{msg}<X/></button>}
        {modal==="profiles"&&<>
            <p>
              Profiles combine approved Windows and game options. Importing a
              profile never applies changes automatically.
            </p>
            <div className="bar">
              <button className="primary" onClick={startSetup} disabled={busy}>
                <Sparkles />
                Personalize
              </button>
              <button onClick={() => show("new")}>
                <Plus />
                New profile
              </button>
              <button onClick={download}>
                <Download />
                Export
              </button>
              <label>
                <Upload />
                Import
                <input
                  type="file"
                  accept=".json"
                  className="visuallyHidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void run(() => importFile(f));
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <div className="panel">
              {profiles.map((p, i) => (
                <button
                  className="line"
                  key={i}
                  onClick={() => {
                    choose(i);
                    show("");
                  }}
                >
                  <div className="grow">
                    <strong>{p.name}</strong>
                    {p.preset === "esports" ? (
                      <p>
                        Ignores setup answers. Can disable Xbox, Game Pass, recording and accessibility shortcuts.
                      </p>
                    ) : p.preset === "personal" ? (
                      <p>Built from your hardware and setup answers.</p>
                    ) : <p>{p.name==="Competitive"?"Lightweight starter with a small set of Windows choices.":"Custom settings you control."}</p>}
                  </div>
                  <small>{i === index ? "Active" : "Select"}</small>
                  <ChevronRight />
                </button>
              ))}
            </div></>}
        {modal==="settings"&&<>
            <div className="panel">
              <button className="line" disabled={busy} onClick={startSetup}>
                <div>
                  <strong>Run setup again</strong>
                  <p>
                    Rescan your hardware and build a personalized profile. Your
                    existing profiles are kept.
                  </p>
                </div>
                <ChevronRight />
              </button>
              {detection}
              <div className="line">
                <div>
                  <strong>Signed game catalog · {data?.version}</strong>
                  <p>Select the JSON catalog and its signature together.</p>
                </div>
                <label>
                  Import update
                  <input
                    className="visuallyHidden"
                    type="file"
                    accept=".json,.sig"
                    multiple
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length) void run(() => catalog(files));
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
            <details className="privacyText"><summary>Privacy policy</summary><Privacy /></details>
            <h2>About</h2>
            <p>
              Atrium 0.7.0 · Preview
              <br />
              Created by ChamberTech
            </p></>}
        {modal==="recovery"&&<>
            <p>
              Keep your original settings and your last 10 optimization
              sessions. Close any affected games before restoring.
            </p>
            <div className="bar">
              <button disabled={!applied||busy} onClick={() => show("undo")}>
                <History />
                Undo last session
              </button>
              <button
                disabled={busy || !data?.original.length}
                onClick={() => show("undo-all")}
              >
                Restore originals
              </button>
            </div>
            {historyList(10)}</>}
        {modal==="hardware"&&<> <p>Last checked {scanned}. Rescan to check for changes.</p>
            {stats}
            <h2>System details</h2>
            <div className="panel">
              {[
                ["Windows", pc?.os],
                [
                  "Device type",
                  pc?.device === "laptop"
                    ? "Laptop"
                    : pc?.device === "desktop"
                      ? "Desktop"
                      : "Unknown",
                ],
                ["Build", pc?.osVersion],
                ["Motherboard", pc?.board],
                ...(pc?.gpus ?? []).slice(1).map((g) => [
                  g.name,
                  g.driver ? "Driver " + g.driver : "Unknown driver",
                ]),

              ].map(([k, v], i) => (
                <div className="line" key={i}>
                  <strong>{k}</strong>
                  {v || "Unknown"}
                </div>
              ))}
            </div>
            <p>
              Detected values reflect your current configuration. Display
              resolution and refresh rate are the active Windows settings.
            </p>
</>}
      </>:modal === "privacy" ? (
        <Privacy />
      ) : modal === "review" ? (
        <>
          <small>
            {scopeName} · {profile.name}
          </small>
          <h2>
            {resetsOnly ? "Re-apply" : "Apply"} {labelCount(count)} to{" "}
            {scopeName}?
          </h2>
          {resetsOnly && (
            <p>
              {count === 1 ? "This setting was" : "These settings were"}{" "}
              changed back after Atrium applied{" "}
              {count === 1 ? "it" : "them"}, usually by a Windows or game
              update, another app or an in-game menu. To stop these reminders
              for a setting, remove it from your profile.
            </p>
          )}
          <p>
            {pcScope
              ? "Game files stay untouched."
              : "Windows stays untouched. Game visuals may change."}{" "}
            Atrium backs up your settings first. You can undo changes in
            Recovery. Performance gains vary.{" "}
            {pcScope &&
              "Verification checks the saved values. A Windows policy or a driver can still override them."}
          </p>
          {needsAdmin && (
            <p className="adminNote">
              <ShieldCheck />
              Windows will ask for administrator access. Machine-wide choices
              affect all users.
            </p>
          )}
          {pcScope ? (
            <PCReview rows={review as (Item & PCInfo)[]} />
          ) : (
            review.map((r) => (
              <div className="line" key={r.key}>
                <div>
                  <strong>{r.name}</strong>
                  <p>{explanation(r)}</p>
                </div>
                <small>
                  {pretty(r, r.now)} → {pretty(r, r.value)}
                </small>
              </div>
            ))
          )}
          {resetsOnly&&<details className="explain"><summary>Keep a current value instead</summary><p>This excludes the setting from future applies of this profile. Editing Esports creates a copy.</p>{review.map(r=><button key={r.key} className="line" onClick={()=>{setMode(r.key,"protect");show("")}}>Keep current · {r.name}</button>)}</details>}
          {needsConsent && (
            <label className="pcConsent">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => acknowledge(e.target.checked)}
              />
              I’ve reviewed the cautions and understand what might stop working.
            </label>
          )}
          <button
            className="primary"
            disabled={!count || busy || (needsConsent && !acknowledged)}
            onClick={apply}
          >
            Apply and verify <Check />
          </button>
        </>
      ) : modal === "import" && preview ? (
        <>
          <h2>Import {preview.name}?</h2>
          <p>
            Automatic settings adapt to this PC. Protected settings stay
            untouched. Unknown settings are ignored. Review changes before
            applying them.
          </p>
          <button className="primary" onClick={() => add(preview)}>
            Import profile
          </button>
        </>
      ) : modal === "new" ? (
        <>
          <h2>New profile</h2>
          <p>
            Start with a copy of {profile.name}. Customize Windows and each game
            separately.
          </p>
          <input
            autoFocus
            maxLength={50}
            placeholder="Profile name"
            aria-label="Profile name"
            value={label}
            onChange={(e) => name(e.target.value)}
          />
          <button
            className="primary"
            disabled={!label.trim()}
            onClick={() =>
              add({ name: label.trim(), rules: { ...profile.rules } })
            }
          >
            Create profile
          </button>
        </>
      ) : modal.startsWith("undo") ? (
        <>
          <h2>
            Restore{" "}
            {modal === "undo-all" ? "original settings" : modal.startsWith("undo/")?winDefs[modal.slice(5)]?.name:"last session"}?
          </h2>
          <p>
            Close your games first. Atrium checks for newer edits and stops if
            it finds a conflict. Earlier items may already have been restored.
          </p>
          <button
            className="primary"
            onClick={() => undo(modal === "undo-all")}
          >
            Restore
          </button>
        </>
      ) : null}
    </dialog>
  );
  function home(){
    if(setup)step(null);
    navigate(0);
  }
  const brand = <button type="button" className="brand" aria-current={page===0&&!setup?"page":undefined} aria-label="Atrium home" title={setup?"Go to Home without saving setup":"Home"} onClick={home}><img alt="" src="/portal.svg"/>Atrium<span>.</span></button>;
  const openReview=()=>{onlyResets(false);acknowledge(false);show("review")};
  function reviewResets(g?: Game) {
    if (g) openGame(g);
    onlyResets(true);
    acknowledge(false);
    show("review");
  }
  const resetCount=pcResets+resetGames.reduce((s,x)=>s+x.n,0)
 const changedBackPanel = resetCount>0 && (snooze?<button className="text" onClick={()=>later(false)}>Show {settingCount(resetCount)} changed since apply</button>:
    <section className="changedBack" aria-labelledby="changed-back-title">
      <RotateCcw />
      <div className="grow">
        <h2 id="changed-back-title">Some settings were changed back</h2>
        <p>
          These values differ from Atrium’s last verified changes. The cause is unknown.
        </p>
      </div>
      <button className="text" onClick={()=>later(true)}>Remind next scan</button><div className="changedBackList">
        {pcResets > 0 && (
          <button disabled={busy} onClick={() => reviewResets()}>
            <Monitor />
            <span>Windows · {settingCount(pcResets)}</span>
            <b>Re-apply</b>
          </button>
        )}
        {resetGames.map(({ g, n }) => (
          <button key={g.slug} disabled={busy} onClick={() => reviewResets(g)}>
            <Gamepad2 />
            <span>{g.name} · {settingCount(n)}</span>
            <b>Re-apply</b>
          </button>
        ))}
      </div>
    </section>
  );
  const displayMode=pc?.width&&pc.height?pc.width+" × "+pc.height:"Resolution unavailable";
  // Only count writes that are still represented in the recovery journal.
  const verified=new Set(data?.history.flatMap(h=>h.report?.filter(r=>r.status==="Verified").map(r=>r.id)??[]));
  const appliedPC=windows.filter(r=>r.reason==="Already set"&&verified.has(r.id)).length;
  const spotlight=games.filter(g=>g.found||pins.includes(g.slug)).sort((a,b)=>Number(playing(b))-Number(playing(a))||Number(pins.includes(b.slug))-Number(pins.includes(a.slug))||Number(b===game)-Number(a===game));
  if (setup)
    return (
      <>
        <Setup
          explore={home}
          data={data}
          brand={brand}
          scan={refresh}
          finish={finish}
          privacy={() => show("privacy")}
          cancel={setup === "again" ? () => step(null) : undefined}
          detect={detect}
          oled={oled}
        />
        {dialogBox}
      </>
    );
  if (!data)
    return (
      <div className="welcome">
        {brand}
        <div className="intro">
          <h1>{error ? "Scan paused" : "Reading your PC…"}</h1>
          <p>
            {error ||
              "Checking your hardware, games and Windows settings locally."}
          </p>
          {error && (
            <button className="primary" onClick={() => run(refresh)}>
              Retry scan
            </button>
          )}
        </div>
      </div>
    );
  return (
    <>
      <div className={"desktop"+(compact?" compact":"")}>
      <Sidebar brand={brand} page={page} move={navigate} show={show} compact={compact} collapse={()=>{collapse(!compact);localStorage.setItem("compactSidebar",JSON.stringify(!compact))}}/>
      <div className="deskbar">
        <Finder move={navigate} games={games} open={i=>openGame(games[i])} show={show} search={term=>{navigate(1);find(term)}}/>
        {station.session&&<button className="liveChip" onClick={()=>navigate(5)}>Session on</button>}
        <small>{scanned?"Scanned "+scanned:""}</small>
        <button className="rescan" aria-label="Rescan" title="Rescan this PC" disabled={busy} onClick={()=>run(async()=>{await refresh();notify("Scan complete.")})}><RefreshCw className={busy?"spin":""}/>{busy?"Working…":"Rescan"}</button>
      </div>
      <main>
        {page===0?<h1 className="visuallyHidden">Home</h1>:<header className="pageTitle">
         <h1>{page===3?game?.name:names[page]}</h1>
         {controls&&<button className="text" onClick={()=>show("hardware")}><Cpu/>System details<ArrowUpRight/></button>}
        </header>}
        {msg && (
          <button className="notice" onClick={() => notify("")}>
            {msg}
            <X />
          </button>
        )}
        <div hidden={page!==4&&page!==20} className={page===20?"historyOnly":""}>{page===20&&<div className="workNote">History for the selected executable. Choose another game in Benchmark.<button onClick={()=>navigate(4)}>Open benchmark</button></div>}<Benchmark data={data} profile={profile.name}/></div>
        {page===5&&<Match key={profile.name+game?.slug} station={station} games={games} selectGame={selectGame} game={game?.found||active.includes(game?.slug)?game:undefined} active={active} hw={data.hw} move={navigate} issues={resetCount} open={()=>game&&(game.found||playing(game))?openGame(game):navigate(2)}/>}
        {page===6&&<Protection rules={profile.rules} onCopy={rules=>add({name:profile.name+" filtered",rules})}/>}
        {(page===7||page===8)&&<Inventory key={page} info={station.info} failed={station.failed} drivers={page===8}/>}
        {page===9&&<MonitorPanel info={station.info}/>}
        {page===10&&<Trusted data={data} profile={profile.name} scheme={planLabel(station.info?.scheme)} refresh={refresh}/>}
        {page===11&&<Chamber data={data} profile={profile.name} onImport={p=>{stage(p);show("import")}}/>}
        {page===0&&<>
         {changedBackPanel}
         <section className="launch" aria-label="Your setup">
          <div className="hero profileHero">
           <div className="scope"><Layers/> Active profile</div>
           <div className="profileName">{profileSelect}<ChevronDown/></div>
           <p>{esports?"This preset can disable Xbox, recording and accessibility shortcuts.":profile.preset==="personal"?"Tailored to your hardware and the way you play.":profile.name==="Competitive"?"A lightweight starting point. Personalize to match your hardware and habits.":"Your saved choices. Review them before applying."}</p>
           <div className="actions">
             {pcPending?<button className="primary" disabled={busy} onClick={openReview}>Review {pcPending} PC {pcPending===1?"change":"changes"}<ArrowRight/></button>:
             <button className="primary" onClick={()=>navigate(1)}>View PC settings<ArrowRight/></button>}
             <button className="quiet" disabled={busy} onClick={startSetup}><Sparkles/>Personalize</button>
             <button className="text" onClick={()=>show("profiles")}>Manage profiles</button>
           </div>
           <div className="matchStatus" aria-label="PC profile summary">
             <span><b>{pcMatched}</b> matched</span>
             <span title="Matching settings with a verified write in Recovery"><b>{appliedPC}</b> applied by Atrium</span>
             <span><b>{pcPending}</b> pending</span>
             {!!pcResets&&<span className="attention">{pcResets} changed back</span>}
             {!!pcUnavailable&&<span className="attention">{pcUnavailable} unavailable</span>}
           </div>
          </div>
          <button className="hardwareStrip" aria-label="View system details" onClick={()=>show("hardware")}>
           {hardware.map(({icon:Icon,label,value},i)=><span key={label}><small><Icon/>{i===3?"Windows display":label}</small><strong title={value||"Unavailable"}>{i===3?<>{displayMode}{pc?.refresh?<b>{pc.refresh} Hz</b>:null}</>:value||"Unavailable"}</strong></span>)}
           <ChevronRight/>
          </button>
         </section>
         <div className="shortcuts">
            <button onClick={()=>navigate(5)}><ListChecks/><div><strong>Match Ready</strong><small>{station.info?.restart?"Restart marker found":station.info?.maxHz&&data.hw.refresh>1&&station.info.maxHz>data.hw.refresh+1?"Check display mode":"Pre-game checks"}</small></div><ChevronRight/></button>
            <button onClick={()=>navigate(6)}><ShieldCheck/><div><strong>Feature protection</strong><small>{readProtections().length?readProtections().length+" groups protected":"Choose what to keep"}</small></div><ChevronRight/></button>
            <button onClick={()=>navigate(10)}><Clock/><div><strong>Last good match</strong><small>{lastTrusted()||"Save a trusted session"}</small></div><ChevronRight/></button>
         </div>
         <div className="twocol homeSections">
           <section>
             <div className="heading"><h2>Your games</h2><button className="text" onClick={()=>navigate(2)}>All games<ArrowUpRight/></button></div>
             <div className="panel">
               {spotlight.length?<><button className="homeEmpty featuredGame" onClick={()=>openGame(spotlight[0])}>
                <HardwareArt/><strong>{spotlight[0].name}</strong>
                <p>{gameStatus(spotlight[0])}</p>
                <span>{spotlight[0].manual.length?"View guide":"Game settings"} <ArrowRight/></span>
               </button>{spotlight.slice(1,3).map(list)}</>:
                <button className="homeEmpty" onClick={()=>navigate(2)}>
                 <HardwareArt/><strong>Find your game</strong><p>Select a supported game and pin it here.</p>
                 <span>Browse games <ArrowRight/></span>
                </button>}
             </div>
           </section>
           <section>
             <div className="heading"><h2>Recent changes</h2>
              {applied>0&&<button disabled={busy} className="text" onClick={()=>show("undo")}><History/>Undo last session</button>}
             </div>
             {historyList(2)}
           </section>
         </div>
        </>}
        {controls && (
          <>
            {esports && (
              <div className="presetNote">
                <Trophy />
                <div>
                  <strong>Esports · Playbook</strong>
                  <p>
                    Includes compatible Playbook controls except protected features. Unprotected choices can disable Xbox, recording or accessibility shortcuts.{" "}
                    {oled === "yes"
                      ? "OLED protection replaces keep-awake."
                      : oled === "no"
                        ? "The display stays awake on AC."
                        : "Confirm OLED use in setup to include a screen timeout."}{" "}
                    Editing creates a copy.
                  </p>
                </div>
                <button className="text" onClick={startSetup} disabled={busy}>
                  Personalize
                </button>
              </div>
            )}
            <HardwareNote page={page} info={station.info} hw={data.hw}/>
            <PCSettings key={page+":"+lookup} view={groups[page]} searchTerm={lookup}
              items={windows as (Item & PCInfo)[]}
              profile={profileSelect}
              busy={busy}
              toggle={setMode}
              review={openReview}
            />
          </>
        )}
        {page === 2 && (
          <>
            <p>Select any game to pin it to Home, even if the scan missed it. Only verified settings files can be edited.</p>
            <Discovery refresh={refresh}/>
            {found.length > 0 && (
              <>
                <h2>On this PC</h2>
                <div className="panel">{found.map(list)}</div>
              </>
            )}
            {found.length !== games.length && (
              <>
                <h2>Other supported games</h2>
                <div className="panel">
                  {games.filter((g) => !g.found).map(list)}
                </div>
                <p>Missing a game? Launch it once, close it, then rescan.</p>
              </>
            )}
          </>
        )}
        {page === 3 && game && (
          <>
            <div className="bar">
              <button className="text" onClick={() => navigate(2)}>
                <ArrowLeft />
                All games
              </button>
              {picker}
              <button aria-pressed={pins.includes(game.slug)} onClick={()=>{
                const next=pins.includes(game.slug)?pins.filter(x=>x!==game.slug):[game.slug,...pins]
                pin(next);localStorage.setItem("pinnedGames",JSON.stringify(next))
              }}><Pin/>{pins.includes(game.slug)?"Unpin from Home":"Pin to Home"}</button>
            </div>
            {!game.found&&<p className="missing">No installation or settings were found in the usual locations. {game.manual.length?"You can still use the checklist below.":"Launch the game, save a video setting and exit. Then rescan. A custom library or another Windows account can also hide the file."}</p>}
            {game.manual.length > 0 ? (
              <>
                <h2>In-game checklist</h2>
                <p>
                  Set these options inside {game.name}. Atrium leaves the game
                  files untouched.
                </p>
                <div className="panel">
                  {game.manual.map((m) => (
                    <div className="line" key={m.label}>
                      <div>
                        <strong>{m.label}</strong>
                        <p>{m.why}</p>
                      </div>
                      <strong className="accent">{m.value}</strong>
                    </div>
                  ))}
                </div>
              </>
            ) : playing(game) || game.issue || !game.found ? (
              <div className="notice">
                {playing(game)
                  ? "Close " + game.name + " and rescan to edit settings."
                  : game.issue || "Launch this game once, close it and rescan."}
              </div>
            ) : (
              tuning(settings)
            )}
          </>
        )}
      </main></div>
      {dialogBox}
    </>
  );
}
function Arrival(){
 const [open,setOpen]=useState(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches)
 useEffect(()=>{if(!open)return;const timer=setTimeout(()=>setOpen(false),2050)
 const skip=()=>setOpen(false)
 window.addEventListener("keydown",skip)
 return ()=>{clearTimeout(timer);window.removeEventListener("keydown",skip)}},[open])
 return open?<button className="arrival" aria-label="Skip startup animation" onClick={()=>setOpen(false)}>
 <div className="gate">{[0,1,2,3,4].map(i=><i key={i} style={{animationDelay:i*0.17+"s"}}/>)}
 <img src="/portal.svg" alt=""/></div><strong>Atrium<span>.</span></strong>
 </button>:null
}
createRoot(document.getElementById("root")!).render(<><App/><Arrival/></>);
