import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Copy,
  CopyPlus,
  Download,
  Plus,
  Repeat,
  Rewind,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import "./lab.css";
import {
  decimal,
  FrameTimes,
  Method,
  RunSpread,
  Steps,
  Verdict,
} from "./BenchmarkResult";
import type { measure } from "./metrics.mjs";
import { leftOut, when } from "./runs.mjs";
import { gameName, games } from "./tested-games.mjs";
import {
  plural,
  RESET_SECONDS,
  RUNS_KEPT,
  selected,
  type Recorder,
  type Step,
} from "./useRecorder";
import { changedSince, compare, RUNS_NEEDED, sourceName } from "./verdict.mjs";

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
  /** A copy of an after run, used as a before run of the next comparison. */
  reused?: boolean;
};
const sides: Side[] = ["Before", "After"];

export function Benchmark({
  recorder,
  seeReplay,
}: {
  recorder: Recorder;
  /** Opens a saved test, by its id, in Replay. */
  seeReplay: (test: string) => void;
}) {
  const { exe, runs, side, scene, message, busy, step } = recorder;
  const sceneField = useRef<HTMLInputElement>(null);
  const before = selected(runs, "Before"),
    after = selected(runs, "After");
  const result = compare(before, after);
  const comparing = before.length + after.length > 0;

  const changed = changedSince(before, recorder.pc);
  const missing = RUNS_NEEDED - (side === "Before" ? before : after).length;

  function record(count?: number) {
    if (scene.trim()) return recorder.record(count);
    recorder.setMessage(
      "Name the scene first, so only runs of the same scene are compared.",
    );
    sceneField.current?.focus();
  }

  const skipped = leftOut(runs);
  return (
    <div className="lab7">
      <div className="labBench">
        <Verdict
          result={result}
          basis={[
            result.earlier,
            skipped > 0 &&
              comparing &&
              `${plural(skipped, "run")} ${skipped === 1 ? "is" : "are"} left out of this comparison.`,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {comparing && !busy && (
            <>
              {result.problems.some((problem) => problem.unnamed) && (
                <button disabled={!scene.trim()} onClick={recorder.nameScene}>
                  Add my scene note to these runs
                </button>
              )}
              {result.state === "judged" && (
                <button onClick={() => seeReplay(exe.toLowerCase() + "/open")}>
                  <Rewind />
                  See it in Replay
                </button>
              )}
              <button disabled={recorder.held} onClick={recorder.startOver}>
                <Plus />
                New comparison
              </button>
              {result.state === "judged" && (
                <button
                  disabled={recorder.held}
                  onClick={recorder.testAnother}
                >
                  <CopyPlus />
                  Keep this change and test another
                </button>
              )}
            </>
          )}
        </Verdict>
        <section className="panel labRecorder">
          <h2>Record a run</h2>
          <fieldset disabled={busy}>
            <label className="labField">
              Game
              <select
                value={exe}
                onChange={(e) => recorder.choose(e.target.value)}
              >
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
                  if (file) recorder.choose(file.name);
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
                onChange={(e) => recorder.setScene(e.target.value)}
              />
            </label>
            <p>{games[exe]?.scene ?? "Pick a scene you can repeat exactly."}</p>
            <div className="labSides" role="group" aria-label="This run is">
              {sides.map((name) => (
                <button
                  key={name}
                  aria-pressed={name === side}
                  onClick={() => recorder.setSide(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            {side === "After" && (
              <label className="labField">
                What you changed (optional)
                <input
                  value={recorder.note}
                  maxLength={160}
                  onChange={(e) => recorder.setNote(e.target.value)}
                />
              </label>
            )}
          </fieldset>
          {changed && !busy && (
            <p className="labChanged">
              This PC changed since your before runs: {changed}. Runs from now
              on can’t be compared with them.
            </p>
          )}
          {step ? (
            <Progress step={step} recorder={recorder} />
          ) : (
            <div className="labActions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => record()}
              >
                <Activity />
                Record {side.toLowerCase()}
              </button>
              {missing > 1 && (
                <button disabled={busy} onClick={() => record(missing)}>
                  <Repeat />
                  Record {missing}
                  {missing < RUNS_NEEDED && " more"} runs
                </button>
              )}
              <label className="labPick">
                <Upload />
                Import CSV
                <input
                  type="file"
                  accept=".csv"
                  multiple
                  disabled={busy}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    if (files.length) void recorder.importFiles(files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}
          <p role="status">
            {message}
            {recorder.asked &&
              ` ${gameName(recorder.asked)} opens when this is done.`}
          </p>
          {recorder.saveAgain && (
            <button className="labAgain" onClick={recorder.saveAgain}>
              <Save />
              Try saving again
            </button>
          )}
          {recorder.denied && <PermissionGuide {...recorder.denied} />}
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
      <History recorder={recorder} />
    </div>
  );
}

function Progress({
  step,
  recorder,
}: {
  step: Step & { since: number };
  recorder: Recorder;
}) {
  const { exe, series, stopping } = recorder;
  const more = series.run < series.of;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const passed = Math.max(0, now - step.since) / 1000;
  const left = Math.max(0, Math.ceil(step.seconds - passed));
  const [title, help] = {
    check: ["Checking access", "This takes a few seconds."],
    switch: [
      `Switch to ${gameName(exe)} now`,
      "Recording starts 5 seconds after the game is in front. A tone marks the start and the end. Two low tones mean it didn’t work." +
        (more
          ? ` After each run you have ${RESET_SECONDS} seconds to reset the scene.`
          : ""),
    ],
    settle: ["Starting", "Begin the scene at the tone."],
    record: ["Recording", "Stay in the game until the second tone."],
    read: ["Reading the frames", ""],
    pause: [
      "Reset the scene",
      "Stay in the game. The next recording follows on its own, and a tone marks its start.",
    ],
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
      <span>
        {series.of > 1 && `Run ${series.run} of ${series.of}. `}
        {help}
      </span>
      {step.phase !== "read" && (
        <button disabled={stopping} onClick={recorder.cancel}>
          {stopping ? "Stopping…" : "Cancel"}
        </button>
      )}
    </div>
  );
}

/** Windows only lets members of one group record frame events. Atrium never runs elevated. */
function PermissionGuide({
  account,
  early,
}: {
  account: string;
  early: boolean;
}) {
  const [copied, setCopied] = useState("");
  // The group has another name in every language, so the command uses its number.
  const command = `powershell -Command "Add-LocalGroupMember -SID S-1-5-32-559 -Member '${account.replaceAll("'", "''")}'"`;
  return (
    <div className="labGuide" role="alert">
      <h3>
        {early
          ? "Windows doesn’t let your account record yet"
          : "Windows blocked the recording"}
      </h3>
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
                () => setCopied("Copied"),
                () => setCopied("Couldn’t copy"),
              )
            }
          >
            <Copy />
            {copied || "Copy"}
          </button>
          <span role="status">
            {copied === "Couldn’t copy" &&
              "Couldn’t copy the line. Click it to select it, then press Ctrl+C."}
          </span>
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

function History({ recorder }: { recorder: Recorder }) {
  const { exe, runs, busy: locked } = recorder;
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
        {recorder.undoRemove && (
          <button disabled={locked} onClick={recorder.undoRemove}>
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
              onChange={() => recorder.toggle(run)}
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
                run.reused && "copied from an earlier test",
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
            onClick={() => recorder.remove(run)}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </section>
  );
}
