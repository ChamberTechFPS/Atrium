import {
  ArrowRight,
  Check,
  Circle,
  ExternalLink,
  Minus,
  Moon,
} from "lucide-react";
import { useState } from "react";
import { Gateway } from "../Gateway";
import { featureRules } from "../model.mjs";
import { NoticeText } from "./Notices";
import { countSettings } from "./settingText";
import { PageHeader } from "./PageHeader";
import { describeProblem } from "./problems.mjs";
import type { Data, Game, Notice } from "./types";
import type { Atrium } from "./useAtrium";

type PCCheck = {
  name: string;
  finding: string;
  /** "info" is a fact that needs no action. */
  state: "good" | "attention" | "info";
  /** Opens Windows Settings, because only Windows can change it. */
  inWindows?: boolean;
  open: () => void;
};

const practiceSteps = [
  "My microphone and game audio work",
  "My mouse or controller feels right",
  "Recording and overlays are set as intended",
  "I joined a practice session successfully",
];
const stateIcons = {
  good: <Check className="good" aria-label="Good" />,
  attention: <Circle className="attention" aria-label="Needs a look" />,
  info: <Minus aria-label="For information" />,
};

function describeGame(app: Atrium, game?: Game) {
  if (!game) return "Choose a game";
  if (app.isRunning(game)) return "Running. Its settings can’t change now.";
  if (game.manual.length) return "Set by hand with its checklist";
  if (game.issue) return describeProblem(game.issue, "game").message;
  return "Settings file found";
}

function pcChecks(app: Atrium, { hw }: Data, game?: Game): PCCheck[] {
  const { inventory, resetCount } = app;
  const waiting = app.awaitingRestart.length;
  const maxHz = inventory?.maxHz;
  // Windows gives 0 or 1 when it doesn't know, for example on a remote screen.
  const knowsRate = hw.refresh > 1;
  const canGoFaster = !!maxHz && knowsRate && maxHz > hw.refresh + 1;
  const kept = featureRules
    .filter(({ id }) => app.protections.includes(id))
    .map(({ name }) => name);
  return [
    {
      name: "Windows display",
      finding: !hw.width
        ? "Windows didn’t report the display mode"
        : !knowsRate
          ? `${hw.width} × ${hw.height}. Windows didn’t report the refresh rate.`
          : `${hw.width} × ${hw.height} at ${hw.refresh} Hz` +
            (canGoFaster
              ? `. Windows lists up to ${maxHz} Hz at this resolution.`
              : ""),
      state:
        !hw.width || canGoFaster ? "attention" : knowsRate ? "good" : "info",
      inWindows: canGoFaster,
      open: () =>
        canGoFaster
          ? app.openSettings("display")
          : app.navigate({ page: "windows", topic: "graphics" }),
    },
    {
      name: game?.name ?? "Game",
      finding: describeGame(app, game),
      state: !game || game.issue ? "attention" : "good",
      open: () => (game ? app.openGame(game) : app.navigate({ page: "games" })),
    },
    {
      name: "Windows restart",
      finding: !inventory
        ? "Unknown"
        : inventory.restart
          ? "Windows is waiting for a restart. Save your work and restart before you play."
          : waiting
            ? `${countSettings(waiting)} Atrium changed ${waiting === 1 ? "waits" : "wait"} for a restart`
            : "No update is waiting for a restart",
      state: !inventory || inventory.restart || waiting ? "attention" : "good",
      inWindows: inventory?.restart,
      open: () =>
        inventory?.restart
          ? app.openSettings("update")
          : waiting
            ? app.open({ kind: "restart" })
            : app.navigate({ page: "windows", topic: "network" }),
    },
    {
      name: "Changed back",
      finding: resetCount
        ? `${countSettings(resetCount)} changed since Atrium applied ${resetCount === 1 ? "it" : "them"}`
        : "Nothing Atrium applied was changed back",
      state: resetCount ? "attention" : "good",
      open: () => app.navigate({ page: "home" }),
    },
    {
      name: "Protected features",
      finding: kept.join(" · ") || "None selected",
      state: kept.length ? "good" : "info",
      open: () => app.navigate({ page: "windows", view: "protected" }),
    },
    {
      name: "Companion apps",
      finding: !inventory
        ? "Unknown"
        : inventory.helpers.join(", ") || "None were running at the last scan",
      state: "info",
      open: () => app.navigate({ page: "monitor" }),
    },
  ];
}

export function MatchReady({ app, data }: { app: Atrium; data: Data }) {
  const playable = app.games.filter((g) => g.found || app.isRunning(g));
  const game = playable.find((g) => g === app.game);
  const checks = pcChecks(app, data, game);
  const open = checks.filter(({ state }) => state === "attention").length;
  const done = app.practiceDone;
  const toggle = (step: string) =>
    app.setPracticeDone(
      done.includes(step) ? done.filter((s) => s !== step) : [...done, step],
    );
  return (
    <>
      <PageHeader title="Match Ready" />
      <div className="station">
        <div className="workNote">
          <span>
            <strong>
              {!open
                ? "Nothing on this PC stands out"
                : open === 1
                  ? "One thing needs a look"
                  : open + " things need a look"}
            </strong>
            <p>
              The display and restart checks update when you come back to
              Atrium. Rescan after other changes. These checks can’t tell
              whether an anti-cheat will accept your PC.
            </p>
          </span>
          {playable.length ? (
            <select
              aria-label="Match game"
              value={game?.slug ?? ""}
              onChange={(e) =>
                app.selectGame(playable.find((g) => g.slug === e.target.value)!)
              }
            >
              {!game && (
                <option disabled value="">
                  Choose game
                </option>
              )}
              {playable.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.name}
                </option>
              ))}
            </select>
          ) : (
            <button onClick={() => app.navigate({ page: "games" })}>
              Find games
            </button>
          )}
        </div>
        <div className="readyCols">
          <section>
            <h2>PC checks</h2>
            <div className="rows">
              {checks.map(({ name, finding, state, inWindows, open }) => (
                <button key={name} className="line" onClick={open}>
                  {stateIcons[state]}
                  <div className="grow">
                    <strong>{name}</strong>
                    <p>{finding}</p>
                  </div>
                  {inWindows ? (
                    <ExternalLink aria-label="Opens Windows Settings" />
                  ) : (
                    <ArrowRight />
                  )}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>
              Practice
              <span className="tally">
                {done.length} of {practiceSteps.length}
              </span>
            </h2>
            <div className="rows">
              {practiceSteps.map((step) => (
                <label className="line" key={step}>
                  <input
                    type="checkbox"
                    checked={done.includes(step)}
                    onChange={() => toggle(step)}
                  />
                  {step}
                </label>
              ))}
            </div>
            <AwakeSession app={app} game={game} />
            <Gateway />
          </section>
        </div>
      </div>
    </>
  );
}

function AwakeSession({ app, game }: { app: Atrium; game?: Game }) {
  const { session } = app;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Notice>();
  const active = app.games.find((g) => g.slug === session.slug);
  const subject = active ?? game;
  async function toggle() {
    setBusy(true);
    setProblem(undefined);
    try {
      await (session.slug ? session.end() : session.start(game!.slug));
    } catch (error) {
      setProblem(describeProblem(error, "session"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sessionCard">
      <div className="scope">
        <Moon />
        Awake session
      </div>
      <p>
        {subject
          ? `Keeps the screen and PC awake while ${subject.name} runs.`
          : "Choose a game and start it to keep this PC awake while you play."}{" "}
        It ends when the game or Atrium closes. It uses more power and leaves
        your power plan alone.
      </p>
      <button disabled={busy || (!session.slug && !game)} onClick={toggle}>
        {session.slug ? "End session" : "Start awake session"}
      </button>
      <div role="alert">{problem && <NoticeText notice={problem} />}</div>
    </section>
  );
}
