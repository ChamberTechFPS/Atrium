import {
  ArrowRight,
  Check,
  ChevronDown,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Answers,
  Inspector,
  OwnTests,
  Proof,
  SettingList,
  Shift,
  Transition,
  Workbench,
  type ListedSetting,
} from "./app/Inspector";
import { ProfileSelect } from "./app/ProfileSelect";
import type { Item } from "./app/types";
import type { Atrium } from "./app/useAtrium";
import { byEvidence, countEvidence, evidenceLevels } from "./evidence.mjs";
import { EvidenceCounts, EvidenceIcon, EvidenceTag } from "./EvidenceTag";
import { protectedBy } from "./model.mjs";
import { ProofList } from "./Proof";
import "./pc.css";

export type PCInfo = {
  category: string;
  impact: string;
  target: string;
  when: string;
  admin: boolean;
  source: string;
  risk: string;
  evidence: string;
  evidenceNote: string;
  evidenceSource?: string | null;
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
type Choice = Item & PCInfo;

const groups = [
  {
    name: "Gaming & input",
    note: "How Windows handles games, graphics, mouse input and clips.",
  },
  {
    name: "Desktop & input",
    note: "Menus, window motion, accessibility shortcuts and the taskbar.",
  },
  {
    name: "Privacy & suggestions",
    note: "Control suggestions, search history and Windows data collection.",
  },
  {
    name: "Power & performance",
    note: "Power saving, sleep, screen timeouts and shutdown behavior.",
  },
  {
    name: "Network & updates",
    note: "Network behavior, update downloads and driver preferences.",
  },
  {
    name: "Background apps",
    note: "Choose what runs alongside your games.",
  },
  {
    name: "Services",
    note: "Most only run when something needs them, so turning them off rarely helps.",
  },
  {
    name: "Scheduled tasks",
    note: "Reports and checks that Windows runs on a schedule.",
  },
  {
    name: "Windows security",
    note: "Check driver compatibility in Windows Security before enabling protections.",
  },
];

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
const current = (r: Choice) => r.current ?? r.now ?? "Windows default";
const isGuide = (r: Choice) => r.impact === "Guide";
const isChosen = (r: Choice) =>
  r.mode === "auto" || (r.mode === r.want && r.mode !== "protect");
const isSet = (r: Choice) => r.supported && r.want === r.now;

const filters: Record<string, string> = {
  all: "All settings",
  pending: "Pending changes",
  profile: "In profile",
  reset: "Changed back",
  guard: "Feature protected",
  caution: "Caution",
  restart: "Restart or sign out",
  admin: "Requires admin",
  playbook: "Playbook source",
  available: "Available",
  blocked: "Unavailable",
  guide: "Guides only",
};
function passes(r: Choice, filter: string, guards: string[]) {
  switch (filter) {
    case "pending":
      return r.ready;
    case "profile":
      return !isGuide(r) && isChosen(r);
    case "reset":
      return !!r.reset;
    case "guard":
      return guards.length > 0;
    case "caution":
      return r.impact === "Caution";
    case "restart":
      return r.when === "Restart" || r.when === "Sign out";
    case "admin":
      return r.admin;
    case "playbook":
      return r.source.includes("Playbook");
    case "available":
      return r.supported;
    case "blocked":
      return !r.supported && !isGuide(r);
    case "guide":
      return isGuide(r);
    default:
      return true;
  }
}
const searchText = (r: Choice, guards: string[]) =>
  [
    r.name,
    r.why,
    r.risk,
    r.category,
    r.source,
    r.id,
    r.when,
    r.target,
    r.impact,
    r.evidence,
    r.evidenceNote,
    ...guards,
    ...r.fields.flatMap((f) => [f.name, f.key]),
    ...(r.details ?? []),
  ]
    .join(" ")
    .toLowerCase();

function EvidenceFilter({
  items,
  level,
  choose,
  children,
}: {
  items: Choice[];
  level: string;
  choose: (level: string) => void;
  /** What to say while no level is chosen, instead of the general advice. */
  children: ReactNode;
}) {
  const active = evidenceLevels.find(({ id }) => id === level);
  return (
    <div className="evidenceBar">
      <div
        className="evidenceFilter"
        role="group"
        aria-label="Filter by evidence"
      >
        <button aria-pressed={!active} onClick={() => choose("all")}>
          All <span>{items.length}</span>
        </button>
        {countEvidence(items).map(({ id, label, count }) => (
          <button
            key={id}
            aria-pressed={level === id}
            title={evidenceLevels.find((known) => known.id === id)?.detail}
            disabled={!count}
            onClick={() => choose(level === id ? "all" : id)}
          >
            <EvidenceIcon level={id} />
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      <p className="evidenceHint" aria-live="polite">
        {active?.detail}
      </p>
      {!active &&
        (children || (
          <p className="evidenceHint general">
            Most Windows tweaks don’t make games faster.
          </p>
        ))}
    </div>
  );
}

/** What a row says about its setting in a word or two. */
function rowState(
  r: Choice,
  guards: string[],
): Pick<ListedSetting, "state" | "tone"> {
  if (isGuide(r)) return { state: "Guide" };
  if (!r.supported) return { state: "Unavailable" };
  if (r.reset && r.ready)
    return {
      state: (
        <>
          <RotateCcw aria-hidden="true" /> Changed back
        </>
      ),
      tone: "warn",
    };
  if (guards.length) return { state: "Protected" };
  if (isSet(r)) return { state: "Already set" };
  const now = current(r);
  return {
    state: (
      <Shift from={now === "Windows default" ? "Default" : now} to={r.target} />
    ),
    tone: r.ready ? "plan" : undefined,
  };
}

type PanelProps = {
  app: Atrium;
  view?: (row: Choice) => boolean;
  searchTerm?: string;
};
/** Every Windows setting: the list on the left, one setting under inspection on the right. */
export function PCSettings({ app, view, searchTerm = "" }: PanelProps) {
  const items = app.windows as Choice[];
  const [term, search] = useState(searchTerm);
  const [filter, limit] = useState("all");
  const [level, chooseLevel] = useState("all");
  const guardsOf = (r: Choice) => protectedBy(r.id, app.protections);
  const [firstGroup] = useState(
    () =>
      (
        groups.find(({ name }) =>
          items.some((r) => r.category === name && r.ready),
        ) ?? groups[0]
      ).name,
  );
  const [selected, select] = useState<string>();
  // A setting toggled under a filter stays listed until the filter changes, so nothing moves away
  // from under the pointer.
  const [kept, keep] = useState<string>();

  const query = term.trim().toLowerCase();
  const pending = items.filter((r) => r.ready).length;
  const excluded = items.filter(
    (r) => r.mode !== "protect" && guardsOf(r).length,
  ).length;
  const matching = items.filter((r) => {
    const guards = guardsOf(r);
    return (
      (!view || view(r)) &&
      (!query || searchText(r, guards).includes(query)) &&
      (r.key === kept || passes(r, filter, guards))
    );
  });
  const results = matching
    .filter((r) => level === "all" || r.evidence === level)
    .sort(byEvidence);
  const filtered = !!query || filter !== "all" || level !== "all";
  const flat = filtered || !!view;

  const opening = flat
    ? results
    : results.filter((r) => r.category === firstGroup);
  const inspected =
    results.find(({ key }) => key === selected) ??
    opening.find((r) => r.name.toLowerCase() === query) ??
    (flat ? undefined : opening.find((r) => r.ready)) ??
    opening[0];

  function toggle(r: Choice) {
    select(r.key);
    keep(r.key);
    app.setMode(r.key, isChosen(r) ? "protect" : "auto");
  }
  function filterBy(next: string) {
    keep(undefined);
    limit(next);
  }
  function clear() {
    search("");
    filterBy("all");
    chooseLevel("all");
  }
  const heading = flat && (
    <div className="pcHeading">
      <h2 aria-live="polite">
        {results.length} {results.length === 1 ? "result" : "results"}
      </h2>
      {filtered && (
        <button className="text" onClick={clear}>
          Clear filters
        </button>
      )}
    </div>
  );
  const list = (label: string, rows: Choice[]) => (
    <SettingList
      label={label}
      selected={inspected?.key}
      select={select}
      items={rows.map((r) => ({
        key: r.key,
        name: r.name,
        level: r.evidence,
        ...rowState(r, guardsOf(r)),
        toggle: (tabIndex) => (
          <RowToggle
            r={r}
            held={guardsOf(r).length > 0}
            busy={app.busy}
            tabIndex={tabIndex}
            toggle={() => toggle(r)}
          />
        ),
      }))}
    />
  );
  return (
    <section className="pc">
      <div className="pcBar">
        <ProfileSelect app={app} />
        <div className="pcSearch">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search all PC settings"
            placeholder={view ? "Search this topic" : "Search settings"}
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <select
          value={filter}
          aria-label="Filter PC settings"
          onChange={(e) => filterBy(e.target.value)}
        >
          {Object.entries(filters).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <button
          className="primary"
          disabled={!pending || app.busy}
          title="Covers your whole Windows profile, not only what’s listed here"
          onClick={() => app.open({ kind: "review", scope: "windows" })}
        >
          {pending
            ? "Review " + pending + (pending === 1 ? " change" : " changes")
            : "No changes ready"}
          {pending > 0 && <ArrowRight aria-hidden="true" />}
        </button>
      </div>
      <EvidenceFilter items={matching} level={level} choose={chooseLevel}>
        {excluded > 0 && (
          <button
            className="heldBack"
            title="Protected features keep these choices from being applied. Open them to change that."
            onClick={() => app.navigate({ page: "windows", view: "protected" })}
          >
            <ShieldCheck aria-hidden="true" />
            {excluded} {excluded === 1 ? "choice" : "choices"} held back
          </button>
        )}
      </EvidenceFilter>
      {!inspected ? (
        <>
          {heading}
          <div className="nothing">
            <p>Nothing matches.</p>
            <span>Try a different search or clear the filters.</span>
          </div>
        </>
      ) : (
        <Workbench
          inspector={
            <WindowsInspector
              key={inspected.key}
              app={app}
              r={inspected}
              guards={guardsOf(inspected)}
              toggle={() => toggle(inspected)}
            />
          }
        >
          {heading}
          {flat
            ? list("Settings", results)
            : groups.map(({ name, note }) => {
                const rows = results.filter((r) => r.category === name);
                if (!rows.length) return null;
                const ready = rows.filter((r) => r.ready).length;
                return (
                  <details
                    className="pcGroup"
                    key={name}
                    open={name === firstGroup}
                  >
                    <summary>
                      <ChevronDown aria-hidden="true" />
                      <strong>{name}</strong>
                      <span className={ready ? "accent" : ""}>
                        {ready ? ready + " to review" : rows.length}
                        {!ready && (
                          <span className="visuallyHidden"> settings</span>
                        )}
                      </span>
                    </summary>
                    <p>{note}</p>
                    {list(name, rows)}
                  </details>
                );
              })}
        </Workbench>
      )}
    </section>
  );
}

/** Adds a setting to the profile or takes it out. Named after the setting itself. */
function RowToggle({
  r,
  held,
  busy,
  tabIndex,
  toggle,
}: {
  r: Choice;
  held: boolean;
  busy: boolean;
  tabIndex: number;
  toggle: () => void;
}) {
  const chosen = isChosen(r);
  if (isGuide(r) || !(r.supported || chosen)) return null;
  return (
    <button
      type="button"
      className="choosePC"
      tabIndex={tabIndex}
      disabled={busy || (held && !chosen)}
      aria-pressed={chosen}
      aria-label={r.name}
      title={
        chosen
          ? "In your profile. Click to remove it"
          : held
            ? "Held back by Protected features"
            : "Add to your profile"
      }
      onClick={toggle}
    >
      {chosen ? <Check /> : held ? <ShieldCheck /> : <Plus />}
    </button>
  );
}

const takesEffect: Record<string, string> = {
  "Next game": "Takes effect in your next game",
  Restart: "Takes effect after a restart",
  "Sign out": "Takes effect after you sign out",
  "Current plan": "Applies to the power plan you use now",
  Immediate: "Takes effect right away",
  Shutdown: "Takes effect at the next shutdown",
  "New connections": "Applies to new connections",
  "Next launch": "Takes effect the next time the app starts",
  "Next run": "Takes effect before its next scheduled run",
};

function WindowsInspector({
  app,
  r,
  guards,
  toggle,
}: {
  app: Atrium;
  r: Choice;
  guards: string[];
  toggle: () => void;
}) {
  const guide = isGuide(r),
    chosen = isChosen(r);
  return (
    <Inspector name={r.name} context={r.category}>
      {guide ? (
        <Transition now="Up to you" caption="Guide only" />
      ) : !r.supported ? (
        <Transition now="Unavailable" caption="On this PC" />
      ) : isSet(r) ? (
        <Transition now={r.target} caption="Already set" />
      ) : (
        <Transition
          now={current(r)}
          after={r.target}
          caption={
            r.ready
              ? "After you apply"
              : guards.length
                ? "Held back"
                : "If you add it"
          }
        />
      )}
      {guide && <p className="standing">Atrium won’t apply this for you.</p>}
      {!guide && !r.supported && (
        <p className="standing">
          {r.issue ?? "Windows could not verify this setting"}
        </p>
      )}
      {r.reset && r.ready && (
        <p className="standing warn">
          <RotateCcw aria-hidden="true" />
          Changed back. Something changed it after Atrium applied it.
        </p>
      )}
      {guards.length > 0 && (
        <p className="standing">
          <ShieldCheck aria-hidden="true" />
          Skipped to protect {guards.join(", ")}.
        </p>
      )}
      {!guide && (r.supported || chosen) && (
        <div className="control">
          <button
            type="button"
            className={chosen ? "profileToggle chosen" : "profileToggle"}
            disabled={app.busy || (guards.length > 0 && !chosen)}
            onClick={toggle}
          >
            {chosen ? <Minus /> : <Plus />}
            {chosen ? "Remove from profile" : "Add to profile"}
          </button>
          <p>
            {takesEffect[r.when] ?? r.when}.
            <br />
            {r.admin
              ? "Changes this PC, so Windows asks for approval."
              : "Changes your account only."}
          </p>
        </div>
      )}
      <Answers
        changes={r.why}
        helps={r.evidenceNote}
        level={r.evidence}
        costs={r.risk}
        caution={r.impact === "Caution"}
      />
      <Proof setting={r} />
      <OwnTests
        app={app}
        settingKey={r.key}
        invite={!guide && r.supported && r.evidence !== "preference"}
      />
      <PCDetails r={r} />
    </Inspector>
  );
}

function reviewRow(r: Choice) {
  return (
    <div key={r.key} className="reviewPC">
      <div className="reviewHead">
        <strong>{r.name}</strong>
        <span>
          <Shift from={current(r)} to={r.target} />
        </span>
      </div>
      <p>{r.why}</p>
      <p className={r.impact === "Caution" ? "caution" : undefined}>
        {r.impact === "Caution" && (
          <span className="cautionMark">
            <TriangleAlert aria-hidden="true" />
            Caution
          </span>
        )}
        {r.risk}
      </p>
      <details className="reviewMore">
        <summary>
          <EvidenceTag level={r.evidence} />
          <span>
            {r.admin ? "Admin" : "Your account"} · {r.when}
          </span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <p>{r.evidenceNote}</p>
        <ProofList setting={r} />
        <PCDetails r={r} />
      </details>
    </div>
  );
}

// People notice when these change, even though nothing breaks.
const noticeable = ["game-capture-off", "power-display"];

export function PCReview({ rows }: { rows: Choice[] }) {
  const unproven = rows.filter((r) => r.evidence === "unproven").length;
  const overview = (
    <div className="reviewEvidence">
      <EvidenceCounts rows={rows} />
      {unproven > 0 && (
        <p>
          Nothing shows that the unproven{" "}
          {unproven === 1 ? "change helps" : "changes help"} games. You can
          remove {unproven === 1 ? "it" : "them"} on the Windows page.
        </p>
      )}
    </div>
  );
  if (rows.length <= 4)
    return (
      <>
        {overview}
        {rows.map(reviewRow)}
      </>
    );
  const tradeOffs = rows.filter(
    (r) => r.impact === "Caution" || noticeable.includes(r.id),
  );
  return (
    <div className="reviewList">
      {overview}
      {tradeOffs.length > 0 && (
        <div className="tradeOffs">
          <strong>
            <TriangleAlert aria-hidden="true" />
            Important trade-offs
          </strong>
          <ul>
            {tradeOffs.map((r) => (
              <li key={r.id}>
                <b>{r.name}:</b> {r.risk}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p>Expand a category to see each change and its risks.</p>
      {groups.map(({ name: cat }) => {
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
            {section.sort(byEvidence).map(reviewRow)}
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
