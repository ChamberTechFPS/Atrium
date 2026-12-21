import { useState, useEffect, type ReactNode } from "react";
import { protectedBy, readProtections } from "./model.mjs";
import {
  Gamepad2,
  PanelsTopLeft,
  ShieldCheck,
  Zap,
  Network,
  Layers,
  Blocks,
  CalendarClock,
  LockKeyhole,
  Search,
  ArrowRight,
  Check,
  Plus,
  TriangleAlert,
  ChevronDown,
  BookOpen,
  Shield,
  type LucideIcon,
} from "lucide-react";
import "./pc.css";
export type PCInfo = {
  category: string;
  impact: string;
  target: string;
  when: string;
  admin: boolean;
  source: string;
  risk: string;
  current?: string;
  issue?: string;
  fields: {
    hive: string;
    key: string;
    name: string;
    type: string;
    set: string | null;
  }[];
  details?: string[];
};
type Choice = PCInfo & {
  id: string;
  key: string;
  name: string;
  why: string;
  mode: string;
  now: string | null;
  want: string;
  supported: boolean;
  ready: boolean;
  reset?: boolean;
};
const groups: Record<string, [LucideIcon, string]> = {
  "Gaming & input": [
    Gamepad2,
    "How Windows handles games, graphics, mouse input and clips.",
  ],
  "Desktop & input": [
    PanelsTopLeft,
    "Menus, window motion, accessibility shortcuts and the taskbar.",
  ],
  "Privacy & suggestions": [
    LockKeyhole,
    "Control suggestions, search history and Windows data collection.",
  ],
  "Power & performance": [
    Zap,
    "Balance responsiveness, heat and battery use on your current power plan.",
  ],
  "Network & updates": [
    Network,
    "Network behavior, update downloads and driver preferences.",
  ],
  "Background apps": [Layers, "Choose what runs alongside your games."],
  Services: [
    Blocks,
    "Keep services you use. Changes affect every account after restart.",
  ],
  "Scheduled tasks": [
    CalendarClock,
    "Choose which Windows maintenance and reporting jobs run automatically.",
  ],
  "Windows security": [
    ShieldCheck,
    "Check driver compatibility in Windows Security before enabling protections.",
  ],
};
// Decode a copy of the native snapshot for the optional technical breakdown.
// Opaque values passed back to the native verifier are never edited here.
function unpack(r: PCInfo, value: string | null) {
  if (
    value !== null &&
    (r.fields.length > 1 || r.fields[0]?.type === "delete")
  ) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed as (string | null)[];
    } catch {}
  }
  return [value];
}
function fieldValue(type: string, value: string | null | undefined) {
  if (value == null) return "Not set";
  if (value === "") return "Empty text";
  if (type === "power") return value.split("|").at(-1);
  if (type === "service")
    return (
      (
        { "2": "Automatic", "3": "Manual", "4": "Disabled" } as Record<
          string,
          string
        >
      )[value] ?? value
    );
  if (type === "task") return value === "1" ? "Enabled" : "Disabled";
  return value;
}
export function PCDetails({
  r,
}: {
  r: PCInfo & { now: string | null; want: string; supported: boolean };
}) {
  const from = unpack(r, r.now),
    to = unpack(r, r.want);
  return (
    <details className="pcDetails">
      <summary>
        <ChevronDown />{" "}
        {r.details?.length ? "View affected items" : "Source & details"}
      </summary>
      <p>{r.source}</p>
      {r.details?.map((x) => (
        <code key={x}>{x}</code>
      ))}
      {r.fields.map((f, i) => {
        const prefix =
          (
            {
              power: "Active power plan",
              tcp: "Global TCP settings",
              service: "Service",
              task: "Scheduled task",
              shell: "Explorer",
            } as Record<string, string>
          )[f.type] ?? f.hive + "\\" + f.key;
        const target = r.supported
          ? fieldValue(f.type, to[i])
          : f.type === "delete"
            ? "Remove override"
            : fieldValue(f.type, f.set);
        return (
          <code key={f.key + f.name}>
            {prefix} · {f.name}
            {f.type === "power"
              ? ["max", "min", "parking"].includes(f.name)
                ? " (%)"
                : ["display", "battery-display", "standby", "disk"].includes(
                      f.name,
                    )
                  ? " (seconds)"
                  : ""
              : ""}
            <br />
            {r.supported ? fieldValue(f.type, from[i]) + " → " : "Target · "}
            {target}
          </code>
        );
      })}
    </details>
  );
}
function Card({
  r,
  toggle,
  busy,
}: {
  r: Choice;
  toggle: (key: string, mode: string) => void;
  busy: boolean;
}) {
  const manual = r.impact === "Guide",
    guards = protectedBy(r.id),
    chosen = r.mode === "auto" || (r.mode === r.want && r.mode !== "protect"),
    same = r.supported && r.want === r.now;
  return (
    <article className={"pcCard" + (r.ready ? " picked" : "")}>
      <div className="pcTitle">
        <div>
          <strong>{r.name}</strong>
          {manual ? (
            <small className="manual">
              <BookOpen /> Guide only · Atrium won’t apply this
            </small>
          ) : r.supported ? (
            <small className="pcState">
              {same ? (
                <span className="good">Already set · {r.target}</span>
              ) : (
                <>
                  {r.reset && r.ready && (
                    <span className="changedTag">Changed back ·</span>
                  )}
                  {r.current ?? r.now ?? "Windows default"}
                  <ArrowRight />
                  <b>{r.target}</b>
                </>
              )}
            </small>
          ) : (
            <small className="blocked">
              Unavailable · {r.issue ?? "Windows could not verify this setting"}
            </small>
          )}
        </div>
        {!manual && (r.supported || chosen) && (
          <button
            type="button"
            disabled={busy || !!guards.length && !chosen}
            className="choosePC"
            aria-pressed={chosen}
            aria-label={r.name}
            onClick={() => toggle(r.key, chosen ? "protect" : "auto")}
          >
            {chosen ? <Check /> : guards.length ? <ShieldCheck/> : <Plus />}
            {chosen ? "In profile" : guards.length ? "Protected" : "Add"}
          </button>
        )}
      </div>
      {!!guards.length&&<p className="guardHint"><ShieldCheck/>Skipped to protect {guards.join(", ")}.</p>}
      <p>{r.why}</p>
      <p className="pcRisk">
        <span className={r.impact === "Caution" ? "warn" : ""}>
          {r.impact === "Caution" ? (
            <>
              <TriangleAlert /> Caution
            </>
          ) : (
            "Trade-off"
          )}
        </span>{" "}
        {r.risk}
      </p>
      <div className="pcFoot">
        <PCDetails r={r} />
        {!manual && (
          <small>
            {r.admin ? (
              <>
                <Shield />
                Admin
              </>
            ) : (
              "Your account"
            )}{" "}
            · {r.when}
          </small>
        )}
      </div>
    </article>
  );
}
type PanelProps = {
  view?:(row:Choice)=>boolean;
  category?: string;
  searchTerm?: string;
  items: Choice[];
  toggle: (key: string, mode: string) => void;
  profile: ReactNode;
  busy: boolean;
  review: () => void;
};
export function PCSettings({
  view,
  category,
  searchTerm="",
  items,
  toggle,
  profile,
  busy,
  review,
}: PanelProps) {
  const [term, search] = useState(searchTerm),
    [filter, limit] = useState("all");
  useEffect(()=>{search(searchTerm);limit("all")},[category,searchTerm]);
  const protections=readProtections();
  const query = term.trim().toLowerCase();
  const count = items.filter((x) => x.ready).length;
  const excluded = items.filter(x =>
    x.mode !== "protect" && protectedBy(x.id,protections).length
  ).length;
  const results = items.filter((x) => {
    if(view&&!view(x))return false;
    if(category && x.category!==category)return false;
    const matches = query
      ? [
          x.name,
          x.why,
          x.risk,
          x.category,
          x.source,
          x.id,
          x.when, x.target, x.impact,
          ...protectedBy(x.id,protections),
          ...x.fields.flatMap((f) => [f.name,f.key]),
          ...(x.details ?? []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)
      : true;
    if(!matches)return false;
    if(filter==="guard")return !!protectedBy(x.id,protections).length;
    if(filter==="reset")return !!x.reset;
    if(filter==="caution")return x.impact==="Caution";
    if(filter==="restart")return x.when==="Restart"||x.when==="Sign out";
    if(filter==="admin")return x.admin;
    if(filter==="playbook")return x.source.includes("Playbook");
    return (
      (filter === "all" ||
        (filter === "pending"
          ? x.ready
          : filter === "profile"
            ? x.impact !== "Guide" &&
              (x.mode === "auto" || (x.mode === x.want && x.mode !== "protect"))
            : filter === "guide"
              ? x.impact === "Guide"
              : filter === "available"
                ? x.supported
                : !x.supported && x.impact !== "Guide"))
    );
  });
  const filtered=!!query||filter!=="all";
  const filters: Record<string, string> = {
    all: "All settings",
    pending: "Pending changes",
    guard:"Feature protected",
    reset:"Changed back",
    caution:"Caution",
    restart:"Restart or sign out",
    admin:"Requires admin",
    playbook:"Playbook source",
    profile: "In profile",
    available: "Available",
    guide: "Guides only",
    blocked: "Unavailable",
  };
  return (
    <section className="pc">
      <div className="toolbar">
        <div className="scope">
          <Layers />
          {profile}
        </div>
        <p>
          {excluded
            ? `Feature protection excludes ${excluded} profile ${excluded===1?"choice":"choices"}. Review includes all categories.`
            : "Review covers the entire Windows profile, including hidden categories."}
        </p>
        <button className="primary" disabled={!count || busy} onClick={review}>
          {count
            ? "Review " + count + (count === 1 ? " change" : " changes")
            : "No changes ready"}
          <ArrowRight />
        </button>
      </div>
      <div className="pcFind">
            <div>
              <Search />
              <input
                type="search"
                aria-label="Search all PC settings"
                placeholder={category||view?"Search this category":"Search all PC settings"}
                value={term}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <select
              value={filter}
              aria-label="Filter PC settings"
              onChange={(e) => limit(e.target.value)}
            >
              {Object.entries(filters).map(([k, v]) => (
                <option key={k} value={k}>
                  {k === "all" && query ? "All settings" : v}
                </option>
              ))}
            </select>
          </div>
      {filtered||category||view?<><div className="pcHeading"><h2 aria-live="polite">{results.length} {results.length===1?"result":"results"}</h2>
        {filtered&&<button className="text" onClick={()=>{search("");limit("all")}}>Clear filters</button>}</div>
        {!results.length?<div className="panel empty">Nothing here. Try a different search or clear the filters.</div>:<div className="pcCards">{results.map(r=><Card key={r.id} r={r} toggle={toggle} busy={busy}/>)}</div>}
      </>:<div className="pcGroups">
       {Object.entries(groups).map(([category,[Icon,description]])=>{
         const rows=items.filter(r=>r.category===category);
         if(!rows.length)return null;
         const pending=rows.filter(r=>r.ready).length;
         const matched=rows.filter(r=>r.supported&&r.mode==="auto"&&r.now===r.want).length;
         return <details className="pcGroup" key={category}>
          <summary>
            <span className="categoryIcon"><Icon/></span>
            <span className="topic"><strong>{category}</strong><span>{description}</span></span>
            <span className={pending?"accent":matched?"good":""}>{pending?pending+" to review":matched?matched+" already set":rows.length+" options"}</span>
            <ChevronDown/>
          </summary>
          <div className="pcCards">{rows.map(r=><Card key={r.id} r={r} toggle={toggle} busy={busy}/>)}</div>
         </details>
       })}
      </div>}
    </section>
  );
}

function reviewRow(r: Choice) {
  return (
    <div key={r.key} className="reviewPC">
      <strong>{r.name}</strong>
      <small>
        {r.current ?? r.now ?? "Windows default"} → {r.target} ·{" "}
        {r.admin ? "Admin" : "Your account"} · {r.when}
      </small>
      <p>{r.why}</p>
      <p className="pcRisk">
        <span className={r.impact === "Caution" ? "warn" : ""}>
          {r.impact === "Caution" ? "Caution" : "Trade-off"}
        </span>{" "}
        {r.risk}
      </p>
      <PCDetails r={r} />
    </div>
  );
}

export function PCReview({ rows }: { rows: Choice[] }) {
  if (rows.length <= 4) return <>{rows.map(reviewRow)}</>;
  const has = (...ids: string[]) => rows.some((r) => ids.includes(r.id));
  const risks = [
    rows.some(
      (r) => r.id.startsWith("service-x") || r.id === "service-gamingservices",
    ) &&
      "Xbox sign-in, online play, cloud saves or Game Pass games may stop working.",
    has("game-capture-off", "capture-policy") &&
      "Game Bar recording will be disabled.",
    rows.some((r) => r.id.startsWith("access-")) &&
      "Some keyboard accessibility shortcuts will stop working.",
    has("service-timeout", "app-timeout", "end-tasks") &&
      "Shorter shutdown times can cause unsaved work to be lost.",
    has("power-processor", "power-throttling") &&
      "CPU heat, fan noise and power use can increase.",
    has("recall") && "Windows may delete existing Recall snapshots.",
    has("power-display") &&
      "The display stays on when plugged in. This increases OLED wear.",
    has("vbs-on", "memory-integrity-on") &&
      "Check driver compatibility first. Some devices or Windows may fail to start.",
  ].filter(Boolean);
  return (
    <div className="reviewList">
      {risks.length > 0 && (
        <div className="riskSummary">
          <strong>Important trade-offs</strong>
          <ul>
            {risks.map((risk, i) => (
              <li key={i}>{risk}</li>
            ))}
          </ul>
        </div>
      )}
      <p>Expand a category to see each change and its risks.</p>
      {Object.keys(groups).map((cat) => {
        const section = rows.filter((r) => r.category === cat);
        if (!section.length) return null;
        const caution = section.filter((r) => r.impact === "Caution").length;
        return (
          <details className="reviewGroup" key={cat}>
            <summary>
              <ChevronDown />
              {cat}
              <span>
                {caution > 0 && <em>{caution} with caution</em>}
                {section.length}
              </span>
            </summary>
            {section.map(reviewRow)}
          </details>
        );
      })}
      <small>
        {[
          rows.some((r) => r.when === "Restart") && "Restart needed",
          rows.some((r) => r.when === "Sign out") && "Sign-out needed",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </div>
  );
}
