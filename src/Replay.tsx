import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Run, Side } from "./Benchmark";
import {
  decimal,
  FrameTimes,
  Method,
  outcomeIcon,
  Problems,
  Steps,
} from "./BenchmarkResult";
import { Explain, ProofList } from "./Proof";
import { PageHeader } from "./app/PageHeader";
import { formatValue, windowsCatalog } from "./app/settingText";
import type { Data, ReportRow, Row } from "./app/types";
import type { Atrium } from "./app/useAtrium";
import {
  figures,
  known,
  outcomeOf,
  rangeOf,
  resultText,
  savedAt,
  settingsBetween,
  type Change,
  type Gap,
} from "./replay-model.mjs";
import { gameName } from "./tested-games.mjs";
import { useTests, type Test } from "./useTests";
import { RUNS_NEEDED } from "./verdict.mjs";
import "./replay.css";

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

const clock = (time: number) =>
  new Date(time).toLocaleTimeString([], { timeStyle: "short" });

/** The clock time, with the date in front when it isn't the day the test is listed under. */
function moment(time: number, listed: number | null) {
  const day = new Date(time),
    other = new Date(listed ?? time);
  if (day.toDateString() === other.toDateString()) return clock(time);
  return day.toLocaleString([], {
    year: day.getFullYear() === other.getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function dayOf(time: number | null) {
  if (time === null) return "Earlier";
  const day = new Date(time),
    now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day.toDateString() === now.toDateString()) return "Today";
  if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day.toLocaleDateString([], {
    month: "long",
    day: "numeric",
    year: day.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** The outcome in a few words, for the timeline. */
function brief({ result, before, after }: Test) {
  if (result.state === "invalid") return "Can’t compare";
  if (result.state === "judged") return outcomeOf(result).split(/, (?!but)/)[0];
  const have = (runs: Run[]) => Math.min(runs.length, RUNS_NEEDED);
  return `${have(before) + have(after)} of ${2 * RUNS_NEEDED} runs`;
}

/** The history of tests: pick one, and see the runs its result rests on. */
export function Replay({
  app,
  data,
  selected,
}: {
  app: Atrium;
  data: Data;
  selected?: string;
}) {
  const tests = useTests();
  const [game, setGame] = useState("");
  // Written down at the start, so a capture that finishes meanwhile doesn't swap the page.
  const [id, setId] = useState(selected ?? tests[0]?.id);
  const detail = useRef<HTMLDivElement>(null);
  function select(next: string) {
    setId(next);
    // Someone who read down to the frame times wants the next answer, not its frame times.
    if (detail.current!.getBoundingClientRect().top < 0)
      detail.current!.scrollIntoView();
  }
  const exes = [...new Set(tests.map((test) => test.exe))];
  const shown = tests.filter((test) => !game || test.exe === game);
  const test = shown.find((other) => other.id === id) ?? shown[0];
  return (
    <>
      <PageHeader title="Replay">
        {exes.length > 1 && (
          <select
            className="replayFilter"
            aria-label="Show tests of"
            value={game}
            onChange={(e) => setGame(e.target.value)}
          >
            <option value="">All games</option>
            {exes.map((exe) => (
              <option key={exe} value={exe}>
                {gameName(exe)}
              </option>
            ))}
          </select>
        )}
      </PageHeader>
      {test ? (
        <div className="replay" ref={detail}>
          <Timeline tests={shown} current={test.id} select={select} />
          <Detail key={test.id} app={app} data={data} test={test} />
        </div>
      ) : (
        <section className="replayEmpty">
          <h2>Your first test starts here</h2>
          <p>
            Record a game before and after one change. Atrium keeps every run
            and tells you if the difference is real.
          </p>
          <Steps />
          <button
            className="primary"
            onClick={() => app.navigate({ page: "benchmark" })}
          >
            Record your first test
            <ArrowRight />
          </button>
        </section>
      )}
    </>
  );
}

function Timeline({
  tests,
  current,
  select,
}: {
  tests: Test[];
  current: string;
  select: (id: string) => void;
}) {
  const list = useRef<HTMLElement>(null);
  // A test opened from another page can sit far down the list. Only the list scrolls to it.
  useLayoutEffect(() => {
    const box = list.current!;
    const entry = box.querySelector<HTMLElement>("[aria-current]");
    if (entry && entry.offsetTop + entry.offsetHeight > box.clientHeight)
      box.scrollTop = entry.offsetTop - box.clientHeight / 3;
  }, []);
  function move(e: KeyboardEvent) {
    const entries = [
      ...list.current!.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const at = entries.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: entries.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    entries[next]?.focus();
    entries[next]?.click();
  }
  const days: [string, Test[]][] = [];
  for (const test of tests) {
    const day = dayOf(test.at);
    if (days.at(-1)?.[0] === day) days.at(-1)![1].push(test);
    else days.push([day, [test]]);
  }
  return (
    <nav
      ref={list}
      className="replayTimeline"
      aria-label="Tests"
      onKeyDown={move}
    >
      {days.map(([day, group]) => (
        <section key={day}>
          <h2>{day}</h2>
          <ul>
            {group.map((test) => {
              const Icon = outcomeIcon(test.result);
              return (
                <li key={test.id}>
                  <button
                    aria-current={test.id === current || undefined}
                    tabIndex={test.id === current ? 0 : -1}
                    data-tone={test.result.tone}
                    onClick={() => select(test.id)}
                  >
                    <Icon aria-hidden="true" />
                    <strong>{brief(test)}</strong>
                    <small>
                      {test.at !== null && <span>{clock(test.at)}</span>}
                      <span>{gameName(test.exe)}</span>
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

function Detail({ app, data, test }: { app: Atrium; data: Data; test: Test }) {
  const { before, after, result } = test;
  const runs = [...before, ...after];
  const game = gameName(test.exe);
  const [side, setSide] = useState<Side>(after.length ? "After" : "Before");
  const between = settingsBetween(test, data.history);
  const settings = between.settings.map((row) => describeRow(row, data));
  const scene = known(runs, (run) => run.scenario.trim());
  return (
    <section className="replayDetail" aria-labelledby="replay-outcome">
      <header>
        <p>
          {game}
          {scene && <span title={scene}>{scene}</span>}
        </p>
        <div>
          {result.state === "judged" && (
            <CopyResult
              text={() =>
                resultText({
                  test,
                  game,
                  pc: data.hw,
                  settings: settings.map(
                    ({ name, from, to }) => `${name}: ${from} → ${to}`,
                  ),
                })
              }
            />
          )}
          <button
            className="text"
            onClick={() => app.navigate({ page: "benchmark", exe: test.exe })}
          >
            <FlaskConical />
            Open in Benchmark
          </button>
        </div>
      </header>
      <h2 id="replay-outcome">{outcomeOf(result)}</h2>
      <Summary test={test} />
      <Hero test={test} side={side} select={setSide} />
      <Takes test={test} side={side} />
      {before.length > 0 && after.length > 0 && (
        <Between
          {...between}
          settings={settings}
          note={known(after, (run) => run.note)}
        />
      )}
      <FrameTimes before={before} after={after} />
      <Conditions test={test} app={app} />
    </section>
  );
}

/** One sentence under the outcome, only where the figures below can't say it themselves. */
function Summary({ test: { result, origin } }: { test: Test }) {
  if (result.state === "invalid")
    return <Problems problems={result.problems} />;
  if (result.state === "waiting")
    return (
      <p>
        {origin === "open"
          ? result.detail
          : `A result needs ${RUNS_NEEDED} runs on each side, so this one stays undecided.`}
      </p>
    );
  const unclear =
    result.average?.call === "unclear" && result.smoothness?.call === "unclear";
  return (
    <>
      {unclear && <p>{result.detail}</p>}
      {result.note && <p>{result.note}</p>}
      {result.earlier && <p>{result.earlier}</p>}
    </>
  );
}

const names = { fps: "Average FPS", low: "1% low" };
const meanings = {
  fps: "The frames the game sent, divided by the time.",
  low: "The speed of the slowest 1% of frames. It shows stutter that the average hides.",
};

/** Before and after, side by side. The change appears only when the runs can carry it. */
function Hero({
  test,
  side,
  select,
}: {
  test: Test;
  side: Side;
  select: (side: Side) => void;
}) {
  const { before, after, result } = test;
  const row = (figure: "fps" | "low", change: Change | null) => {
    const typical = figures(test, figure);
    const [from, to] = [typical.before, typical.after].map((value) =>
      value === null ? null : decimal(value),
    );
    const tip =
      from && to
        ? `Here it is ${from} before and ${to} after, each the typical value of its runs.`
        : `Here it is ${from ?? to}, the typical value of the runs so far.`;
    return (
      <div className="replayFigures" data-figure={figure}>
        <h3>
          <Explain tip={`${meanings[figure]} ${tip}`}>{names[figure]}</Explain>
        </h3>
        {(["Before", "After"] as const).map((name) => {
          const value = name === "Before" ? from : to;
          return (
            <b key={name} data-active={name === side}>
              {value ?? (
                <span role="img" aria-label="No runs">
                  –
                </span>
              )}
            </b>
          );
        })}
        {change && <Difference change={change} figure={figure} />}
      </div>
    );
  };
  return (
    <div className="replayHero">
      <div className="replaySides" role="group" aria-label="Show the runs of">
        {(["Before", "After"] as const).map((name) => {
          const runs = name === "Before" ? before : after;
          return (
            <button
              key={name}
              aria-pressed={name === side}
              disabled={!runs.length}
              onClick={() => select(name)}
            >
              <strong>{name}</strong>
              <small>
                {runs.length
                  ? [takenAt(runs, test.at), known(runs, (run) => run.profile)]
                      .filter(Boolean)
                      .join(" · ")
                  : "Not recorded"}
              </small>
            </button>
          );
        })}
      </div>
      {row("fps", result.average)}
      {row("low", result.smoothness)}
    </div>
  );
}

/** When a side was recorded. A file only tells when it was imported, an old run maybe nothing. */
function takenAt(runs: Run[], listed: number | null) {
  const time = savedAt(runs[0]);
  if (time === null) return "";
  return (runs[0].source === "CSV" ? "Imported " : "") + moment(time, listed);
}

function Difference({
  change,
  figure,
}: {
  change: Change;
  figure: "fps" | "low";
}) {
  const range = rangeOf(change);
  const what = figure === "fps" ? "average" : "1% low";
  if (change.call === "unclear")
    return (
      <div className="replayChange">
        <Explain
          tip={`The real change in the ${what} most likely lies between ${range.replace(" to ", " and ")}. That’s too close to zero, or too uncertain, to call.`}
        >
          No clear change
        </Explain>
      </div>
    );
  const up = change.call === "up";
  const Icon = up ? TrendingUp : TrendingDown;
  const percent = Math.abs(Math.round(100 * change.by)) + "%";
  return (
    <div className="replayChange" data-call={change.call}>
      <Icon aria-hidden="true" />
      <Explain
        tip={`The ${what} went ${change.call} ${percent} from before to after. It’s shown because it’s clearly more than your repeat runs differ from each other.`}
      >
        {up ? "+" : "−"}
        {percent}
      </Explain>
      <small>
        <Explain
          tip={`Your runs put the real change between ${range.replace(" to ", " and ")}, with 95% confidence. Steadier runs, or more of them, make this range narrower.`}
        >
          likely {range}
        </Explain>
      </small>
    </div>
  );
}

/** The runs of one side. Bars start at zero, so their length is the speed. */
function Takes({ test, side }: { test: Test; side: Side }) {
  const { before, after } = test;
  const [runs, others] = side === "Before" ? [before, after] : [after, before];
  const most = Math.max(...[...before, ...after].map((run) => run.fps));
  const share = (value: number) => (100 * value) / most + "%";
  const speeds = runs.map((run) => run.fps);
  const spread = Math.max(...speeds) - Math.min(...speeds);
  const otherSide = side === "Before" ? "after" : "before";
  const other = others.length
    ? figures(test, "fps")[otherSide === "before" ? "before" : "after"]
    : null;
  const dated = runs.some(
    (run) => dayOf(savedAt(run) ?? test.at) !== dayOf(test.at),
  );
  return (
    <div className="replayRuns" data-side={side}>
      <div>
        <h3>
          {plural(runs.length, "run")} {side.toLowerCase()}
        </h3>
        {runs.length > 1 && (
          <p>
            <Explain
              tip={`The slowest of these runs averaged ${decimal(Math.min(...speeds))} FPS and the fastest ${decimal(Math.max(...speeds))}. A change has to be clearly bigger than this spread to count.`}
            >
              {decimal(spread)} FPS between slowest and fastest
            </Explain>
          </p>
        )}
      </div>
      <table data-dated={dated || undefined}>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <td aria-hidden="true">
              <span>0</span>
              {other !== null && (
                <span style={{ left: share(other) }}>
                  typical {otherSide} run
                </span>
              )}
            </td>
            <th scope="col">1% low</th>
            <th scope="col">Average</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run, i) => {
            const time = savedAt(run);
            return (
              <tr key={i}>
                <th scope="row">
                  {i + 1}
                  {time !== null && <small>{moment(time, test.at)}</small>}
                </th>
                <td aria-hidden="true">
                  <div>
                    <i style={{ width: share(run.fps) }} />
                    <s style={{ left: share(run.low) }} />
                    {other !== null && <em style={{ left: share(other) }} />}
                  </div>
                </td>
                <td>{decimal(run.low)}</td>
                <td>{decimal(run.fps)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Changed = {
  key: string;
  name: string;
  from: string;
  to: string;
  why?: string;
  status?: string;
  evidenceSource?: string | null;
};
/** One changed setting in readable words, the way the change history shows it. */
function describeRow(row: ReportRow, data: Data): Changed {
  const setting = row.key ? undefined : windowsCatalog[row.id];
  const own = data.games
    .find((game) => game.slug === row.id)
    ?.rows.find((other) => other.id === row.key);
  // Newer reports carry readable text. Older ones hold raw Windows values.
  const show = (value: string | null) =>
    setting && !row.label
      ? formatValue({ ...setting, id: row.id } as Row, value)
      : (value ?? "Not set");
  return {
    key: row.key ? row.id + "/" + row.key : "windows/" + row.id,
    name: row.label ?? setting?.name ?? own?.name ?? row.id,
    from: show(row.before),
    to: show(row.after),
    why: setting?.why ?? own?.why,
    status: row.status === "Verified" ? undefined : "Not verified",
    evidenceSource: setting?.evidenceSource,
  };
}

const gaps: Record<Gap, string> = {
  imported:
    "Imported files don’t say when they were recorded, so Atrium can’t tell what it changed in between.",
  undated:
    "Some of these runs have no readable date, so Atrium can’t tell what it changed in between.",
  mixed:
    "Before and after runs were recorded through each other, so there’s no single moment of change.",
  dropped:
    "Atrium keeps its last ten sessions. The ones from this test may be gone, so this list can be incomplete.",
};

function Between({
  settings,
  gap,
  unlisted,
  note,
}: {
  settings: Changed[];
  gap: Gap | null;
  unlisted: boolean;
  note: string;
}) {
  return (
    <section className="replayBetween">
      <h3>What changed in between</h3>
      {note && (
        <p className="replayNote">
          “{note}”<small>Your note</small>
        </p>
      )}
      {settings.length > 0 && (
        <ul>
          {settings.map((setting) => (
            <li key={setting.key}>
              <details>
                <summary>
                  <strong>{setting.name}</strong>
                  <span>
                    {setting.from} → {setting.to}
                    {setting.status && <small>{setting.status}</small>}
                  </span>
                  <ChevronDown aria-hidden="true" />
                </summary>
                {setting.why && <p>{setting.why}</p>}
                <ProofList setting={setting} />
              </details>
            </li>
          ))}
        </ul>
      )}
      {settings.length > 1 && (
        <p>
          {settings.length} settings changed together, so this test can’t say
          which one did it.
        </p>
      )}
      {gap && <p>{gaps[gap]}</p>}
      {unlisted && (
        <p>An older session in between has no list of its settings.</p>
      )}
      {!settings.length && !gap && !unlisted && (
        <p>
          Atrium has no change of its own on record here. Anything you changed
          elsewhere, or undid since, isn’t listed.
        </p>
      )}
    </section>
  );
}

const origins = {
  open: "Still open in Benchmark",
  finished: "Recorded as one comparison",
  grouped: "Grouped by Atrium from runs recorded in a row",
};

function Conditions({ app, test }: { app: Atrium; test: Test }) {
  const runs = [...test.before, ...test.after];
  const facts: [string, string][] = [
    ["Scene", known(runs, (run) => run.scenario.trim()) || "No scene note"],
    ["Resolution", known(runs, (run) => run.setup.resolution)],
    [
      "Refresh rate",
      known(runs, (run) => run.setup.refresh && run.setup.refresh + " Hz"),
    ],
    ["Graphics driver", known(runs, (run) => run.setup.driver)],
    ["Game version", known(runs, (run) => run.setup.game)],
    [
      "Length",
      known(runs, (run) => plural(Math.round(run.seconds), "second")) +
        " per run",
    ],
    [
      "Test",
      origins[test.origin] +
        (test.result.earlier ? ". " + test.result.earlier.slice(0, -1) : "") +
        (test.leftOut
          ? `. ${plural(test.leftOut, "run")} left out by you`
          : ""),
    ],
  ];
  return (
    <footer className="replayConditions">
      <h3>Conditions</h3>
      <dl>
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <Method />
      <button className="text" onClick={() => app.open({ kind: "sources" })}>
        Open the evidence library
        <ArrowRight />
      </button>
    </footer>
  );
}

function CopyResult({ text }: { text: () => string }) {
  const [said, setSaid] = useState("");
  return (
    <>
      <button
        className="text"
        onClick={() =>
          navigator.clipboard.writeText(text()).then(
            () => setSaid("Copied"),
            () => setSaid("Couldn’t copy"),
          )
        }
      >
        {said === "Copied" ? <Check /> : <Copy />}
        {said || "Copy result"}
      </button>
      <span className="visuallyHidden" role="status">
        {said}
      </span>
    </>
  );
}
