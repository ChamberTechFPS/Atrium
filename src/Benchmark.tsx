import { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Copy,
  Download,
  Plus,
  Rewind,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import "./lab.css";
import type { Data } from "./main";
import {
  decimal,
  FrameTimes,
  Method,
  RunSpread,
  Steps,
  Verdict,
} from "./BenchmarkResult";
import { decode, measure } from "./metrics.mjs";
import {
  beforeNext,
  dropOldTests,
  endComparison,
  isDuplicate,
  leftOut,
  loadRuns,
  runsChanged,
  toggle,
} from "./runs.mjs";
import { games, knownExe } from "./tested-games.mjs";
import { compare, RUNS_NEEDED, sourceName } from "./verdict.mjs";

export type Side = "Before" | "After";
type Setup = {
  resolution?: string;
  refresh?: number;
  driver?: string;
  windows?: string;
  game?: string;
};
export type Run = Omit<ReturnType<typeof measure>, "trace"> & {
  trace?: { usual: number[]; longest: number[] };
  side: Side;
  included: boolean;
  scenario: string;
  note: string;
  profile: string;
  at: string;
  source: string;
  setup: Setup;
  /** The finished comparisons this run counted in, and the ones it was left out of. */
  tests?: string[];
  aside?: string[];
  /** Left out of the comparison that is open now. */
  skipped?: boolean;
};
/** What the recorder reports while it works. */
type Step = {
  phase: "check" | "switch" | "settle" | "record" | "read";
  seconds: number;
};
type Recording = {
  csv: string;
  width: number;
  height: number;
  gameBuild: string | null;
  gameChanged: number | null;
};
type Refusal =
  | { kind: "denied"; account: string }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string };

const RECORD_SECONDS = 30;
const RUNS_KEPT = 40;
const LARGEST_FILE_MB = 256;

const sides: Side[] = ["Before", "After"];

const plural = (count: number, noun: string) =>
  `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

const load = (exe: string): Run[] => loadRuns(localStorage, exe);

const selected = (runs: Run[], side: Side) =>
  runs.filter((run) => run.included && run.side === side);

/** Before runs come first. Once there are enough of them, the next run is an after run. */
const nextSide = (runs: Run[]): Side =>
  selected(runs, "Before").length < RUNS_NEEDED ? "Before" : "After";

/** Older versions saved the date as text in the language of the PC. */
function when(at: string) {
  return /^\d{4}-\d\d-\d\dT/.test(at)
    ? new Date(at).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : at;
}

let audio: AudioContext | undefined;
/** The player is looking at the game, so a tone marks when to start the scene and when to stop. */
function playTone(frequency: number) {
  try {
    const context = (audio ??= new AudioContext());
    void context.resume();
    const oscillator = context.createOscillator(),
      volume = context.createGain(),
      now = context.currentTime;
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.12, now);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.35);
  } catch {
    // No sound output. The page still shows every step.
  }
}

function setupOf(recording: Recording, hw?: Data["hw"]): Setup {
  const { width, height, gameBuild, gameChanged } = recording;
  return {
    resolution: width ? `${width} × ${height}` : undefined,
    refresh: hw?.refresh,
    driver: hw?.gpus?.[0]?.driver,
    windows: hw?.osVersion,
    game: gameBuild
      ? "Steam build " + gameBuild
      : gameChanged
        ? "game files from " + when(new Date(gameChanged * 1000).toISOString())
        : undefined,
  };
}

export function Benchmark({
  data,
  profile = "",
  open,
  visit,
  seeReplay,
}: {
  data?: Data;
  profile?: string;
  /** A game another page asked for, each time `visit` changes. */
  open?: string;
  visit?: number;
  /** Opens a saved test, by its id, in Replay. */
  seeReplay?: (test: string) => void;
} = {}) {
  const [exe, setExe] = useState(
    () => localStorage.getItem("lastExe") || "cs2.exe",
  );
  const [runs, setRuns] = useState(() => load(exe));
  const [removed, setRemoved] = useState<Run[]>();
  const [side, setSide] = useState(() => nextSide(runs));
  const [scene, setScene] = useState(runs[0]?.scenario ?? "");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [account, setAccount] = useState("");
  const [step, setStep] = useState<Step & { since: number }>();
  const sceneField = useRef<HTMLInputElement>(null);

  const before = selected(runs, "Before"),
    after = selected(runs, "After");
  const result = compare(before, after);
  const comparing = before.length + after.length > 0;
  const game = games[exe]?.name ?? exe;

  function store(next: Run[]) {
    try {
      localStorage.setItem("runs7/" + exe.toLowerCase(), JSON.stringify(next));
      setRuns(next);
      setRemoved(undefined);
      window.dispatchEvent(new Event(runsChanged));
      return true;
    } catch {
      setMessage("Storage is full. Export your runs, then remove some.");
      return false;
    }
  }

  function choose(name: string) {
    if (!/\.exe$/i.test(name)) {
      setMessage("Choose the game’s .exe file.");
      return;
    }
    const saved = load(name);
    localStorage.setItem("lastExe", name);
    setExe(name);
    setRuns(saved);
    setRemoved(undefined);
    setSide(nextSide(saved));
    setScene(saved[0]?.scenario ?? "");
    setNote("");
    setMessage("");
    setAccount("");
  }

  useEffect(() => {
    if (!open || step) return;
    const wanted = knownExe(open);
    if (wanted.toLowerCase() !== exe.toLowerCase()) choose(wanted);
  }, [open, visit]);

  function add(measured: ReturnType<typeof measure>[], details: Partial<Run>) {
    const added = measured.map((run): Run => {
      if (isDuplicate(runs, run))
        throw Error(
          "This capture is already in the run history. Tick it there to compare it.",
        );
      return {
        ...run,
        side,
        included: true,
        scenario: scene.trim(),
        note: side === "After" ? note.trim() : "",
        profile: "",
        at: new Date().toISOString(),
        source: "Live",
        setup: {},
        ...details,
      };
    });
    const next = dropOldTests(
      [...added.reverse(), ...beforeNext(runs)],
      RUNS_KEPT,
    );
    if (!store(next)) return;
    if (side === "Before") setSide(nextSide(next));
    const [first] = added;
    setMessage(
      `${side} saved: ` +
        (added.length > 1
          ? plural(added.length, "run") + "."
          : `${plural(first.count, "frame")} in ${plural(Math.round(first.seconds), "second")}.`),
    );
  }

  function explain(reason: unknown) {
    const { kind, account, message } = Object(reason) as Record<string, string>;
    if (kind === "denied") setAccount(account);
    else if (kind === "cancelled")
      setMessage("Recording cancelled. Nothing was saved.");
    else setMessage(message ?? String(reason));
  }

  async function importFiles(files: File[]) {
    setMessage("");
    try {
      const measured = [];
      for (const file of files) {
        if (file.size > LARGEST_FILE_MB * 1024 * 1024)
          throw Error(`Choose captures smaller than ${LARGEST_FILE_MB} MB.`);
        const run = measure(decode(await file.arrayBuffer()), exe);
        if (isDuplicate(measured, run))
          throw Error("Two of these files hold the same capture.");
        measured.push(run);
      }
      add(measured, { source: "CSV" });
    } catch (reason) {
      explain(reason);
    }
  }

  async function record() {
    if (!scene.trim()) {
      setMessage(
        "Name the scene first, so only runs of the same scene are compared.",
      );
      sceneField.current?.focus();
      return;
    }
    setMessage("");
    setAccount("");
    const enter = (next: Step) => setStep({ ...next, since: Date.now() });
    enter({ phase: "check", seconds: 0 });
    try {
      const progress = new Channel<Step>((next) => {
        enter(next);
        if (next.phase === "record") playTone(880);
      });
      const recording = await invoke<Recording>("capture", { exe, progress });
      playTone(587);
      const run = measure(recording.csv, exe);
      if (run.seconds < 0.9 * RECORD_SECONDS)
        throw Error(
          `Only ${Math.round(run.seconds)} of ${RECORD_SECONDS} seconds were recorded, so nothing was saved. Keep the game running until the second tone.`,
        );
      add([run], { profile, setup: setupOf(recording, data?.hw) });
    } catch (reason) {
      explain(reason);
    } finally {
      setStep(undefined);
    }
  }

  function startOver() {
    if (!store(endComparison(runs, new Date().toISOString()))) return;
    setSide("Before");
    setNote("");
    setMessage("");
  }

  const nameScene = () =>
    store(
      runs.map((run) =>
        run.included && !run.scenario.trim()
          ? { ...run, scenario: scene.trim() }
          : run,
      ),
    );

  const skipped = leftOut(runs);
  return (
    <div className="lab7">
      <div className="labBench">
        <Verdict
          result={result}
          basis={
            skipped && comparing
              ? `${plural(skipped, "run")} ${skipped === 1 ? "is" : "are"} left out of this comparison.`
              : ""
          }
        >
          {comparing && !step && (
            <>
              {result.problems.some((problem) => problem.unnamed) && (
                <button disabled={!scene.trim()} onClick={nameScene}>
                  Add my scene note to these runs
                </button>
              )}
              {seeReplay && result.state === "judged" && (
                <button onClick={() => seeReplay(exe.toLowerCase() + "/open")}>
                  <Rewind />
                  See it in Replay
                </button>
              )}
              <button onClick={startOver}>
                <Plus />
                New comparison
              </button>
            </>
          )}
        </Verdict>
        <section className="panel labRecorder">
          <h2>Record a run</h2>
          <fieldset disabled={Boolean(step)}>
            <label className="labField">
              Game
              <select value={exe} onChange={(e) => choose(e.target.value)}>
                {!games[exe] && <option>{exe}</option>}
                {Object.entries(games).map(([key, { name }]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="labPick">
              Another game…
              <input
                type="file"
                accept=".exe"
                onChange={(e) => {
                  const [file] = e.target.files ?? [];
                  if (file) choose(file.name);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="labField">
              Scene
              <input
                ref={sceneField}
                value={scene}
                maxLength={160}
                placeholder="Map or demo, settings, frame cap"
                onChange={(e) => setScene(e.target.value)}
              />
            </label>
            <p>{games[exe]?.scene ?? "Pick a scene you can repeat exactly."}</p>
            <div className="labSides" role="group" aria-label="This run is">
              {sides.map((name) => (
                <button
                  key={name}
                  aria-pressed={name === side}
                  onClick={() => setSide(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            {side === "After" && (
              <label className="labField">
                What you changed (optional)
                <input
                  value={note}
                  maxLength={160}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            )}
          </fieldset>
          {step ? (
            <Progress step={step} game={game} onFail={explain} />
          ) : (
            <div className="labActions">
              <button className="primary" onClick={record}>
                <Activity />
                Record {side.toLowerCase()}
              </button>
              <label className="labPick">
                <Upload />
                Import CSV
                <input
                  type="file"
                  accept=".csv"
                  multiple
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    if (files.length) void importFiles(files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}
          <p role="status">{message}</p>
          {account && <PermissionGuide account={account} />}
          <small>
            Recording uses Intel PresentMon, which listens to Windows frame
            events and does not touch the game. At least the newest
            {" " + RUNS_KEPT} runs per game stay on this PC. Older tests are
            removed whole.
          </small>
        </section>
        <section className="labNumbers">
          {comparing && result.state !== "invalid" ? (
            <>
              <h2>Every run, on one scale</h2>
              <RunSpread
                title="Average FPS"
                figure="fps"
                before={before}
                after={after}
                change={result.average}
              />
              <RunSpread
                title="1% low"
                figure="low"
                before={before}
                after={after}
                change={result.smoothness}
              />
            </>
          ) : (
            <>
              <h2>A test you can trust</h2>
              <Steps />
            </>
          )}
          <Method />
        </section>
      </div>
      <FrameTimes before={[...before].reverse()} after={[...after].reverse()} />
      <History
        runs={runs}
        locked={Boolean(step)}
        onChange={store}
        onRemove={(run) => {
          if (store(runs.filter((other) => other !== run))) setRemoved(runs);
        }}
        onUndo={removed && (() => store(removed))}
        exe={exe}
      />
    </div>
  );
}

function Progress({
  step,
  game,
  onFail,
}: {
  step: Step & { since: number };
  game: string;
  onFail: (reason: unknown) => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const passed = Math.max(0, now - step.since) / 1000;
  const left = Math.max(0, Math.ceil(step.seconds - passed));
  const [title, help] = {
    check: ["Checking access", "This takes a few seconds."],
    switch: [
      `Switch to ${game} now`,
      "Recording starts 5 seconds after the game is in front. A tone marks the start and the end.",
    ],
    settle: ["Starting", "Begin the scene at the tone."],
    record: ["Recording", "Stay in the game until the second tone."],
    read: ["Reading the frames", ""],
  }[step.phase];
  return (
    <div className="labProgress">
      <strong role="status">{title}</strong>
      {step.seconds > 0 && <b aria-hidden="true">{left} s</b>}
      <progress
        aria-label={title}
        max={step.seconds || undefined}
        value={step.seconds ? Math.min(passed, step.seconds) : undefined}
      />
      <span>{help}</span>
      {step.phase !== "read" && (
        <button
          disabled={stopping}
          onClick={() => {
            setStopping(true);
            invoke("cancel_capture").catch(onFail);
          }}
        >
          {stopping ? "Stopping…" : "Cancel"}
        </button>
      )}
    </div>
  );
}

/** Windows only lets members of one group record frame events. Atrium never runs elevated. */
function PermissionGuide({ account }: { account: string }) {
  const [copied, setCopied] = useState(false);
  // The group has another name in every language, so the command uses its number.
  const command = `powershell -Command "Add-LocalGroupMember -SID S-1-5-32-559 -Member '${account.replaceAll("'", "''")}'"`;
  return (
    <div className="labGuide" role="alert">
      <h3>Windows blocked the recording</h3>
      <p>
        Your account needs to be in the Windows group Performance Log Users. You
        do this once. Atrium itself does not need administrator rights.
      </p>
      <ol>
        <li>
          Right-click the Start button and choose Terminal (Admin) or PowerShell
          (Admin).
        </li>
        <li>
          Paste this line and press Enter.
          <code>{command}</code>
          <button
            onClick={() =>
              navigator.clipboard.writeText(command).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            <Copy />
            {copied ? "Copied" : "Copy"}
          </button>
        </li>
        <li>
          Sign out of Windows and back in. Restarting Atrium is not enough.
        </li>
      </ol>
      <p>
        You can also record with PresentMon yourself and import the CSV file.
      </p>
    </div>
  );
}

function History({
  exe,
  runs,
  locked,
  onChange,
  onRemove,
  onUndo,
}: {
  exe: string;
  runs: Run[];
  locked: boolean;
  onChange: (runs: Run[]) => void;
  onRemove: (run: Run) => void;
  onUndo?: () => void;
}) {
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ exe, runs }, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Atrium-runs.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="labHistory" id="lab-history">
      <header>
        <h2>Run history</h2>
        {onUndo && (
          <button disabled={locked} onClick={onUndo}>
            <RotateCcw />
            Undo remove
          </button>
        )}
        <button disabled={!runs.length || locked} onClick={download}>
          <Download />
          Export JSON
        </button>
      </header>
      <p>
        {runs.length
          ? "Tick the runs you want to compare."
          : "Recorded and imported runs appear here."}
      </p>
      {runs.map((run, i) => (
        <div className="labRun" key={i}>
          <label>
            <input
              type="checkbox"
              disabled={locked}
              checked={run.included}
              aria-label={`${run.side} run, ${decimal(run.fps)} FPS, ${when(run.at)}`}
              onChange={() => onChange(toggle(runs, run))}
            />
            {run.side}
          </label>
          <div>
            <strong>
              {decimal(run.fps)} FPS average, {decimal(run.low)} FPS 1% low
            </strong>
            <small>
              {[
                when(run.at),
                sourceName(run.source),
                plural(Math.round(run.seconds), "second"),
                plural(run.count, "frame"),
                run.shown !== undefined &&
                  run.shown < 0.95 &&
                  Math.round(100 * (1 - run.shown)) +
                    "% never reached the screen",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <small>
              {[
                run.scenario,
                run.note,
                run.setup.resolution,
                run.setup.refresh && run.setup.refresh + " Hz",
                run.setup.driver && "driver " + run.setup.driver,
                run.setup.game,
                run.profile && "profile " + run.profile,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          <button
            className="text"
            disabled={locked}
            aria-label={`Remove ${run.side.toLowerCase()} run, ${decimal(run.fps)} FPS`}
            onClick={() => onRemove(run)}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </section>
  );
}
