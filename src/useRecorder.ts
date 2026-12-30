import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import type { Hardware } from "./app/types";
import type { Run, Side } from "./Benchmark";
import { decode, measure } from "./metrics.mjs";
import {
  beforeNext,
  dropOldTests,
  endComparison,
  hasRoom,
  isDuplicate,
  keepChange,
  loadRuns,
  runsChanged,
  saveRuns,
  setupOf,
  toggle,
} from "./runs.mjs";
import { gameName, knownExe } from "./tested-games.mjs";
import { playTone } from "./tones";
import { RUNS_NEEDED } from "./verdict.mjs";

/** What the recorder reports while it works. The pause between two runs is Atrium's own. */
export type Step = {
  phase: "check" | "switch" | "settle" | "record" | "read" | "pause";
  seconds: number;
};
export type Recording = {
  csv: string;
  width: number;
  height: number;
  /** 0 when unknown. */
  refresh: number;
  driver: string | null;
  windows: string | null;
  gameBuild: string | null;
  gameChanged: number | null;
};
type Refusal =
  | { kind: "denied"; account: string }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string };
type Measured = ReturnType<typeof measure>;

const RECORD_SECONDS = 30;
/** Between two runs of a series, to put the scene back. */
export const RESET_SECONDS = 20;
export const RUNS_KEPT = 40;
const LARGEST_FILE_MB = 256;

export const plural = (count: number, noun: string) =>
  `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

export const selected = (runs: Run[], side: Side) =>
  runs.filter((run) => run.included && run.side === side);

/** Before runs come first. Once there are enough of them, the next run is an after run. */
const nextSide = (runs: Run[]): Side =>
  selected(runs, "Before").length < RUNS_NEEDED ? "Before" : "After";

/** The player is looking at the game, so a tone marks when to start the scene and when to stop. */
const beep = (frequency: number, loudness = 0.12, delay = 0) =>
  playTone(
    0.35,
    (pitch, volume, start) => {
      pitch.value = frequency;
      volume.setValueAtTime(loudness, start);
      volume.exponentialRampToValueAtTime(0.0001, start + 0.35);
    },
    delay,
  );
/** Two low tones: stop playing the scene, it didn't work. Low ones sound quieter than they are. */
function beepFailure() {
  beep(220, 0.24);
  beep(220, 0.24, 0.45);
}

const cancelled = (reason: unknown) => Object(reason).kind === "cancelled";

export type Recorder = ReturnType<typeof useRecorder>;

/**
 * The recorder and the runs of the selected game. It lives above every page, so a recording and its
 * result survive whatever is opened meanwhile. While `busy`, no game, run or side can change.
 */
export function useRecorder(profile: string, hw?: Hardware) {
  const [exe, setExe] = useState(
    () => localStorage.getItem("lastExe") || "cs2.exe",
  );
  const [runs, setRuns] = useState<Run[]>(() => loadRuns(localStorage, exe));
  const [removed, setRemoved] = useState<Run[]>();
  const [side, setSide] = useState(() => nextSide(runs));
  const [scene, setScene] = useState(runs[0]?.scenario ?? "");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  /** The account Windows keeps from recording, and whether that was found out before trying. */
  const [denied, setDenied] = useState<{ account: string; early: boolean }>();
  /** This PC as the last scan or the last recording found it. Only a recording knows the refresh rate. */
  const [pc, setPc] = useState<Run["setup"]>({});
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step & { since: number }>();
  const [stopping, setStopping] = useState(false);
  const [series, setSeries] = useState({ run: 1, of: 1 });
  /** How the last recording ended, for whoever is on another page. */
  const [result, setResult] = useState<{ text: string; failed: boolean }>();
  /** Measured runs that didn't fit in storage. */
  const [unsaved, setUnsaved] = useState<{ exe: string; runs: Run[] }>();
  /** The game another page asked for during a recording. */
  const [asked, setAsked] = useState("");
  // A job outlives the render it started in, so it reads these when it ends.
  const working = useRef(false);
  const askedFor = useRef("");
  const cancelAsked = useRef(false);
  const endPause = useRef<() => void>(undefined);

  useEffect(() => {
    if (!hw) return;
    // The desktop's refresh rate says nothing about the one a fullscreen game runs at.
    setPc({
      driver: hw.gpus.find(({ driver }) => driver)?.driver,
      windows: hw.osVersion || undefined,
    });
  }, [hw]);

  /** Asks whether Windows would allow a recording. No clear answer means nothing to say. */
  async function checkAccess() {
    const answer = Object(
      await invoke("recording_access").catch(() => undefined),
    ) as { allowed?: unknown; account?: unknown };
    // A recording that ran meanwhile knows better.
    if (working.current) return;
    if (answer.allowed === false && typeof answer.account === "string")
      setDenied({ account: answer.account, early: true });
  }

  function show(game: string) {
    const saved = loadRuns(localStorage, game);
    try {
      localStorage.setItem("lastExe", game);
    } catch {
      // Storage is full. The game is only forgotten at the next start.
    }
    setExe(game);
    setRuns(saved);
    setRemoved(undefined);
    setSide(nextSide(saved));
    setScene(saved[0]?.scenario ?? "");
    setNote("");
  }
  function choose(game: string) {
    if (!/\.exe$/i.test(game)) {
      setMessage("Choose the game’s .exe file.");
      return;
    }
    show(game);
    setMessage("");
  }
  function ask(game: string) {
    askedFor.current = game;
    setAsked(game);
  }
  /** Gets a game ready for another page, right away or when the current job is done. */
  function openGame(name: string) {
    const game = knownExe(name);
    const other = game.toLowerCase() !== exe.toLowerCase();
    if (working.current) ask(other ? game : "");
    else if (other) choose(game);
  }

  /** One job at a time. Two of them would save over each other's runs. */
  async function exclusively(job: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage("");
    try {
      await job();
    } catch (reason) {
      explain(reason);
    } finally {
      working.current = false;
      setBusy(false);
      setStep(undefined);
      if (askedFor.current) {
        show(askedFor.current);
        ask("");
        // What happened to the first game still has to be read.
        setMessage((text) => text && `${gameName(exe)}: ${text}`);
      }
    }
  }
  /** Says why a job ended. `saved` counts the runs of its series that are already stored. */
  function explain(reason: unknown, saved = 0) {
    const { kind, account, message } = Object(reason) as Record<string, string>;
    const kept =
      saved === 1
        ? "The run before it is still saved."
        : saved && `The ${saved} runs before it are still saved.`;
    const text =
      kind === "denied"
        ? ""
        : kind === "cancelled"
          ? "Recording cancelled." + (saved ? "" : " Nothing was saved.")
          : (message ?? String(reason));
    if (kind === "denied") setDenied({ account, early: false });
    setMessage([text, kept].filter(Boolean).join(" "));
  }

  function store(game: string, next: Run[]) {
    if (!saveRuns(localStorage, game, next)) return false;
    if (game === exe) {
      setRuns(next);
      setRemoved(undefined);
    }
    window.dispatchEvent(new Event(runsChanged));
    return true;
  }
  function update(next: Run[]) {
    const stored = store(exe, next);
    if (!stored)
      setMessage("Storage is full. Export your runs, then remove some.");
    return stored;
  }

  /** Adds runs, newest first, to what is saved now. Returns whether they fit. */
  function add(game: string, added: Run[]) {
    const next = dropOldTests(
      [...added, ...beforeNext(loadRuns(localStorage, game))],
      RUNS_KEPT,
    );
    if (!store(game, next)) return false;
    const [first] = added;
    if (game === exe && first.side === "Before") setSide(nextSide(next));
    const count = selected(next, first.side).length;
    setResult({
      text:
        count > RUNS_NEEDED
          ? `${first.side} run saved`
          : `${first.side} ${count} of ${RUNS_NEEDED} saved`,
      failed: false,
    });
    setMessage(
      `${first.side} saved: ` +
        (added.length > 1
          ? plural(added.length, "run") + "."
          : `${plural(first.count, "frame")} in ${plural(Math.round(first.seconds), "second")}.`),
    );
    return true;
  }
  function saveAgain() {
    if (!unsaved) return true;
    const stored = add(unsaved.exe, unsaved.runs);
    if (stored) setUnsaved(undefined);
    else
      setMessage(
        "Storage is full, so your last recording isn’t saved yet. Export your runs, remove some, then try again.",
      );
    return stored;
  }
  function toRun(measured: Measured, details: Partial<Run>): Run {
    if (isDuplicate(loadRuns(localStorage, exe), measured))
      throw Error(
        "This capture is already in the run history. Tick it there to compare it.",
      );
    return {
      ...measured,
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
  }

  const importFiles = (files: File[]) =>
    exclusively(async () => {
      setMessage("Reading your files…");
      const measured: Measured[] = [];
      for (const file of files) {
        if (file.size > LARGEST_FILE_MB * 1024 * 1024)
          throw Error(`Choose captures smaller than ${LARGEST_FILE_MB} MB.`);
        const run = measure(decode(await file.arrayBuffer()), exe);
        if (isDuplicate(measured, run))
          throw Error("Two of these files hold the same capture.");
        measured.push(run);
      }
      const added = measured.map((run) => toRun(run, { source: "CSV" }));
      if (!add(exe, added.reverse()))
        throw Error(
          "Storage is full, so nothing was imported. Export your runs, remove some, then import again.",
        );
    });

  const enter = (next: Step) => setStep({ ...next, since: Date.now() });
  /** Time to reset the scene. The player hears when the next run starts. */
  const pause = () =>
    new Promise<void>((done, stop) => {
      enter({ phase: "pause", seconds: RESET_SECONDS });
      const timer = setTimeout(done, 1000 * RESET_SECONDS);
      endPause.current = () => {
        clearTimeout(timer);
        stop({ kind: "cancelled" });
      };
    }).finally(() => (endPause.current = undefined));
  async function capture() {
    enter({ phase: "check", seconds: 0 });
    const progress = new Channel<Step>((next) => {
      enter(next);
      if (next.phase === "record") beep(880);
      // The recorder forgets a cancel that arrives just before it starts.
      if (cancelAsked.current) void invoke("cancel_capture").catch(() => {});
    });
    const recording = await invoke<Recording>("capture", { exe, progress });
    const run = measure(recording.csv, exe);
    if (run.seconds < 0.9 * RECORD_SECONDS)
      throw Error(
        `Only ${Math.round(run.seconds)} of ${RECORD_SECONDS} seconds were recorded, so nothing was saved. Keep the game running until the second tone.`,
      );
    beep(587);
    const setup = setupOf(recording);
    setPc(setup);
    return toRun(run, { profile, setup });
  }
  /** Records this many runs in a row. Each one is saved as it finishes. */
  const record = (count = 1) =>
    exclusively(async () => {
      if (!saveAgain()) return;
      if (!hasRoom(localStorage, count))
        throw Error("Storage is full. Export your runs, then remove some.");
      setMessage("");
      setDenied(undefined);
      setResult(undefined);
      setStopping(false);
      cancelAsked.current = false;
      let saved = 0;
      let failure = "Recording failed";
      try {
        for (; saved < count; saved++) {
          setSeries({ run: saved + 1, of: count });
          if (saved && cancelAsked.current) throw { kind: "cancelled" };
          if (saved) await pause();
          const run = await capture();
          if (add(exe, [run])) continue;
          setUnsaved({ exe, runs: [run] });
          failure = "Recording not saved yet";
          throw Error(
            "Storage is full, so this run isn’t saved yet. Export your runs, remove some, then try again.",
          );
        }
      } catch (reason) {
        explain(reason, saved);
        if (cancelled(reason)) return setResult(undefined);
        setResult({ text: failure, failed: true });
        beepFailure();
      }
    });
  function cancel() {
    cancelAsked.current = true;
    setStopping(true);
    if (endPause.current) endPause.current();
    else invoke("cancel_capture").catch((reason) => explain(reason));
  }

  function begin(next: Run[], text = "") {
    if (!update(next)) return;
    setSide(nextSide(next));
    setNote("");
    setMessage(text);
  }
  const startOver = () => begin(endComparison(runs, new Date().toISOString()));
  const testAnother = () =>
    begin(
      keepChange(runs, new Date().toISOString()),
      "Your after runs are now the before runs of a new comparison.",
    );
  const nameScene = () =>
    update(
      runs.map((run) =>
        run.included && !run.scenario.trim()
          ? { ...run, scenario: scene.trim() }
          : run,
      ),
    );
  function remove(run: Run) {
    if (update(runs.filter((other) => other !== run))) setRemoved(runs);
  }

  return {
    exe,
    runs,
    side,
    setSide,
    scene,
    setScene,
    note,
    setNote,
    message,
    setMessage,
    denied,
    checkAccess,
    pc,
    busy,
    step,
    stopping,
    series,
    result,
    dismissResult: () => setResult(undefined),
    asked,

    choose,
    openGame,
    importFiles,
    record,
    cancel,
    startOver,
    testAnother,
    nameScene,
    toggle: (run: Run) => update(toggle(runs, run)),
    remove,
    undoRemove: removed && (() => update(removed)),
    saveAgain: unsaved && !busy ? saveAgain : undefined,
    /** A run of this comparison isn't saved yet, so the comparison can't end. */
    held: unsaved?.exe === exe,
  };
}
