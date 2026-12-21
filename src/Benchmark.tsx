import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Activity, Upload, Timer } from "lucide-react";
import "./lab.css";
import type { Data } from "./main";
import { measure, median, verdict } from "./metrics.mjs";

const titles: Record<string, string> = {
  "cs2.exe": "Counter-Strike 2",
  "cod.exe": "Call of Duty",
  "FortniteClient-Win64-Shipping.exe": "Fortnite",
  "RocketLeague.exe": "Rocket League",
  "VALORANT-Win64-Shipping.exe": "VALORANT",
};
type Slot = "Before" | "After";
type Sample = ReturnType<typeof measure> & {
  at: string;
  source: string;
  side: Slot;
  included: boolean;
  conditions: string;
  scenario: string;
  profile: string;
  note: string;
};
const routes: Record<string, string> = {
  "cs2.exe": "Replay the same demo from the same tick and camera.",
  "cod.exe": "Use the same section of the built-in benchmark where available.",
  "FortniteClient-Win64-Shipping.exe":
    "Repeat a route in a private Creative island after assets load.",
  "RocketLeague.exe": "Replay the same goal from the same player camera.",
  "VALORANT-Win64-Shipping.exe":
    "Walk the same practice range route with the same bot settings.",
};
const slots: Slot[] = ["Before", "After"];
function read(exe: string): Sample[] {
  try {
    const key = exe.toLowerCase();
    const stored = localStorage.getItem("runs7/" + key);
    if (stored) return JSON.parse(stored);
    const old = JSON.parse(localStorage.getItem("runs/" + key) || "{}");
    return slots
      .filter((side) => old[side])
      .map((side) => ({ ...old[side], side, included: false, source: "0.6" }));
  } catch {
    return [];
  }
}
function summarize(list: Sample[]) {
  if (!list.length) return undefined;
  const mid = (field: "fps" | "low" | "time" | "tail") =>
    median(list.map((r) => r[field]));
  return {
    fps: mid("fps"),
    low: mid("low"),
    time: mid("time"),
    tail: list.every((r) => r.tail != null) ? mid("tail") : undefined,
  };
}
export function Benchmark({
  data,
  profile = "",
}: { data?: Data; profile?: string } = {}) {
  const [exe, setExe] = useState(localStorage.getItem("lastExe") || "cs2.exe");
  const [runs, setRuns] = useState(() => read(exe));
  const [slot, setSlot] = useState<Slot>(
    runs.some((r) => r.included && r.side === "Before") ? "After" : "Before",
  );
  const [scenario, describe] = useState(runs[0]?.scenario || "");
  const [note, annotate] = useState("");
  const [checking, check] = useState(false);
  function save(next: Sample[]) {
    localStorage.setItem("runs7/" + exe.toLowerCase(), JSON.stringify(next));
    setRuns(next);
  }
  function include(next: Sample[]) {
    try {
      save(next);
    } catch {
      say("Local storage is full. Export your runs.");
    }
  }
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
  const [start, setStart] = useState(0),
    [elapsed, tick] = useState(0),
    [message, say] = useState("");
  useEffect(() => {
    if (start) {
      const timer = setInterval(
        () => tick(Math.floor((Date.now() - start) / 1000)),
        250,
      );
      return () => clearInterval(timer);
    }
  }, [start]);
  function choose(name: string) {
    if (!/\.exe$/i.test(name)) {
      say("Select the game’s .exe file.");
      return;
    }
    const data = read(name);
    setExe(name);
    localStorage.setItem("lastExe", name);
    setRuns(data);
    describe(data[0]?.scenario || "");
    annotate("");
    setSlot(
      data.some((r) => r.included && r.side === "Before") ? "After" : "Before",
    );
    say("");
  }
  async function run(file?: File) {
    if (start) return;
    say("");
    tick(0);
    setStart(Date.now());
    try {
      if (file && file.size > 32 * 1024 * 1024)
        throw Error("Choose a capture smaller than 32 MB.");
      if (!file) {
        check(true);
        try {
          await invoke<string>("capture", { exe, probe: true });
        } finally {
          check(false);
        }
        tick(0);
        setStart(Date.now());
      }
      const csv = file
        ? await file.text()
        : await invoke<string>("capture", { exe });
      const sample = {
        ...measure(csv, exe),
        side: slot,
        scenario,
        note,
        included: true,
        profile: file ? "" : profile,
        conditions: file
          ? "Imported · " + scenario
          : JSON.stringify([
              scenario,
              data?.hw?.osVersion,
              data?.hw?.gpus?.map((g) => g.driver),
              data?.hw?.width,
              data?.hw?.height,
              data?.hw?.refresh,
            ]),
        at: new Date().toLocaleString(),
        source: file ? "CSV" : "Live",
      };
      save([sample, ...runs].slice(0, 40));
      if (slot === "Before" && (!scenario.trim() || before.length >= 2))
        setSlot("After");
      say(
        slot + " saved locally · " + sample.count.toLocaleString() + " frames",
      );
    } catch (e) {
      say(e instanceof Error ? e.message : String(e));
    } finally {
      setStart(0);
    }
  }
  const selected = (side: Slot) =>
    runs.filter((r) => r.included && r.side === side);
  const before = selected("Before"),
    after = selected("After");
  const a = summarize(before),
    b = summarize(after),
    pair = { Before: a, After: b };
  const peak = Math.max(
    1,
    ...runs.filter((r) => r.included).map((r) => Math.max(...(r.peaks || []))),
  );
  return (
    <div className="lab7">
      <div className="bench">
        <section className="benchSetup panel">
          <div className="scope">
            <Timer />
            30 seconds per run
          </div>
          <h2>Repeat a test route</h2>
          <p>
            {routes[exe] || "Choose a repeatable scene."} Warm up, record three
            baselines and retest after one change. Switch back within five
            seconds after the permissions check.
          </p>
          <div className="benchRow">
            <select
              aria-label="Game executable"
              disabled={!!start}
              value={exe}
              onChange={(e) => choose(e.target.value)}
            >
              {!titles[exe] && <option>{exe}</option>}
              {Object.entries(titles).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
            <label>
              Choose .exe
              <input
                disabled={!!start}
                type="file"
                accept=".exe"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) choose(f.name);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <p className="filename">
            {exe} · Only the name is used. Atrium never launches the game.
          </p>
          <input
            className="conditions"
            disabled={!!start}
            maxLength={160}
            value={scenario}
            aria-label="Test conditions"
            placeholder="Scene, build, resolution, cap, upscaling"
            onChange={(e) => describe(e.target.value)}
          />
          <input
            className="conditions"
            disabled={!!start}
            maxLength={160}
            value={note}
            aria-label="Run notes"
            placeholder="Run notes · what changed?"
            onChange={(e) => annotate(e.target.value)}
          />
          <div className="benchRow">
            {(["Before", "After"] as const).map((s) => (
              <button
                key={s}
                aria-pressed={s === slot}
                disabled={!!start}
                onClick={() => setSlot(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="benchRow">
            <button
              className="primary"
              disabled={!!start}
              onClick={() => run()}
            >
              <Activity />
              {start
                ? checking
                  ? "Checking access…"
                  : elapsed < 5
                    ? "Switch to game · " + (5 - elapsed)
                    : elapsed < 35
                      ? "Capturing · " + (35 - elapsed) + "s"
                      : "Processing…"
                : "Record " + slot.toLowerCase()}
            </button>
            <label>
              <Upload />
              Import CSV
              <input
                type="file"
                disabled={!!start}
                accept=".csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void run(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <p role="status">{message}</p>
          <small>
            Live capture uses Intel PresentMon and needs Windows tracing
            permissions. Import a PresentMon CSV for the selected executable to
            add a run. The latest 40 summaries per game stay local.
          </small>
        </section>
        <section className="benchResults panel">
          <div className="scope">
            <Activity />
            Run medians · {before.length} before / {after.length} after
          </div>
          <p>{verdict(before, after)}</p>
          {slots.map((side) => {
            const list = side === "Before" ? before : after;
            const range = (key: "fps" | "low") => {
              const values = list.map((run) => run[key]);
              return (
                Math.min(...values).toFixed(1) +
                "–" +
                Math.max(...values).toFixed(1)
              );
            };
            return list.length > 1 ? (
              <small className="labRange" key={side}>
                {side} · {range("fps")} FPS · {range("low")} low 1%
              </small>
            ) : null;
          })}
          {(
            [
              ["fps", "Average FPS"],
              ["low", "1% low FPS"],
              ["tail", "0.1% low FPS"],
              ["time", "Mean frame time · ms"],
            ] as const
          ).map(([k, title]) => {
            const delta = a?.[k] && b?.[k] ? 100 * (b[k] / a[k] - 1) : 0;
            const max = Math.max(a?.[k] || 0, b?.[k] || 0, 1);
            return (
              <div className="metric" key={k}>
                <h3>
                  {title}
                  {a?.[k] && b?.[k] && (
                    <span
                      className={
                        Math.abs(delta) < 0.05
                          ? ""
                          : (k === "time" ? delta < 0 : delta > 0)
                            ? "better"
                            : "worse"
                      }
                    >
                      {delta > 0 ? "+" : ""}
                      {delta.toFixed(k === "tail" ? 2 : 1)}%
                    </span>
                  )}
                </h3>
                {(["Before", "After"] as const).map((s) => (
                  <div key={s}>
                    {s}
                    <div>
                      <i
                        style={{
                          width: (100 * (pair[s]?.[k] || 0)) / max + "%",
                        }}
                      />
                    </div>
                    <b>{pair[s]?.[k]?.toFixed(1) ?? "—"}</b>
                  </div>
                ))}
              </div>
            );
          })}
          <small>
            Higher FPS and lower frame times are better. Lows use the slowest 1%
            and 0.1% of frames. The latter needs 1,000 frames per run.
            Overlapping ranges are inconclusive.
          </small>
        </section>
      </div>
      <section className="panel labHistory" id="lab-history">
        <div className="benchRow">
          <h2>Run history</h2>
          <button disabled={!runs.length || !!start} onClick={download}>
            Export JSON
          </button>
          <button
            disabled={!runs.length || !!start}
            onClick={() => {
              include(runs.map((r) => ({ ...r, included: false })));
              setSlot("Before");
              annotate("");
            }}
          >
            New comparison
          </button>
        </div>
        <p>
          {runs.length
            ? "Select runs for comparison. The shared scale shows the longest frame in each interval."
            : "Record a run or import a CSV to see frame times here."}
        </p>
        {runs.map((r, i) => (
          <div className="trace" key={i}>
            <div>
              <label>
                <input
                  type="checkbox"
                  disabled={!!start}
                  checked={r.included}
                  onChange={() =>
                    include(
                      runs.map((x, j) =>
                        i === j ? { ...x, included: !x.included } : x,
                      ),
                    )
                  }
                />
                {r.side}
              </label>
              <strong>
                {r.fps.toFixed(1)} FPS · {r.low.toFixed(1)} low 1%
              </strong>
              <small>
                {r.at} · {r.source} · {r.count} frames
              </small>
              <small>
                {[r.profile, r.scenario, r.note].filter(Boolean).join(" · ")}
              </small>
            </div>
            {r.peaks && (
              <div>
                <svg
                  viewBox="0 0 512 80"
                  role="img"
                  aria-label="Peak frame times in milliseconds"
                  preserveAspectRatio="none"
                >
                  <polyline
                    stroke={r.side === "Before" ? "#bc9afc" : "#8be4d1"}
                    fill="none"
                    strokeWidth="2"
                    points={r.peaks
                      .map((v: number, i: number) =>
                        [
                          (512 * i) / (r.peaks.length - 1),
                          78 -
                            (76 * v) /
                              (r.included ? peak : Math.max(1, ...r.peaks)),
                        ].join(","),
                      )
                      .join(" ")}
                  />
                </svg>
                <small>
                  Peak {Math.max(...r.peaks).toFixed(1)} ms · {r.stride} frames
                  per point {r.included ? "" : "· independent scale"}
                </small>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
