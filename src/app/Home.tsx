import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Monitor,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Checkup } from "../Checkup";
import "../lounge.css";
import { Explain } from "../Proof";
import { esportsSummary } from "../recommend.mjs";
import { figures } from "../replay-model.mjs";
import {
  exeOf,
  games as testedGames,
  gameName,
  knownExe,
} from "../tested-games.mjs";
import { lastTrusted } from "../Trusted";
import { useTests, type Test } from "../useTests";
import { describeChange } from "../verdict.mjs";
import { GameRow } from "./GameRow";
import { hardwareParts } from "./hardware";
import { ProfileSelect } from "./ProfileSelect";
import { Room } from "./Room";
import { SessionList } from "./SessionList";
import { countSettings } from "./settingText";
import { stored } from "./storage.mjs";
import type { Data, Game, Hardware, Inventory, Item, Session } from "./types";
import type { Atrium } from "./useAtrium";

/** Settings that something changed after Atrium applied them. */
function ChangedBack({ app }: { app: Atrium }) {
  const { resetCount, windowsResets, gameResets, busy } = app;
  if (!resetCount) return null;
  if (app.remindLater)
    return (
      <button
        className="text changedBackLater"
        onClick={() => app.setRemindLater(false)}
      >
        <RotateCcw />
        Show {countSettings(resetCount)} changed since apply
      </button>
    );
  return (
    <section className="changedBack" aria-labelledby="changed-back-title">
      <RotateCcw />
      <div className="grow">
        <h2 id="changed-back-title">Some settings were changed back</h2>
        <p>
          A Windows or game update, another app or an in-game menu can do that.
        </p>
      </div>
      <div className="changedBackList">
        {windowsResets > 0 && (
          <button
            disabled={busy}
            onClick={() =>
              app.open({ kind: "review", scope: "windows", resetsOnly: true })
            }
          >
            <Monitor />
            <span>Windows · {countSettings(windowsResets)}</span>
            <b>Re-apply</b>
          </button>
        )}
        {gameResets.map(({ game, count }) => (
          <button
            key={game.slug}
            disabled={busy}
            onClick={() =>
              app.open({
                kind: "review",
                scope: { game: game.slug },
                resetsOnly: true,
              })
            }
          >
            <Gamepad2 />
            <span>
              {game.name} · {countSettings(count)}
            </span>
            <b>Re-apply</b>
          </button>
        ))}
        <button className="text" onClick={() => app.setRemindLater(true)}>
          Remind next scan
        </button>
      </div>
    </section>
  );
}

type Featured = {
  name: string;
  /** Why this game is here. Atrium doesn't know what was played last, so it never says that. */
  context: string;
  /** Missing when the test is of a program Atrium has no settings for. */
  game?: Game;
  test?: Test;
};

/** "today", "yesterday" or "on 3 December", in the PC's own date format. */
function dayOf(at: number) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const days = Math.round(
    (midnight - new Date(at).setHours(0, 0, 0, 0)) / 864e5,
  );
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  return (
    "on " +
    new Date(at).toLocaleDateString(undefined, {
      day: "numeric",
      month: "long",
      year: days > 300 ? "numeric" : undefined,
    })
  );
}

const slugOf = (test: Test) => testedGames[knownExe(test.exe)]?.slug;

/** The game that is running, was tested last, is pinned, or was found on this PC, in that order. */
function featuredGame(app: Atrium, tests: Test[]): Featured | null {
  const feature = (game: Game, context: string): Featured => ({
    name: game.name,
    context,
    game,
    test: tests.find((test) => slugOf(test) === game.slug),
  });
  const running = app.games.find(app.isRunning);
  if (running) return feature(running, "Running now");
  const [test] = tests;
  if (test)
    return {
      name: gameName(test.exe),
      context: test.at
        ? "Last tested " + dayOf(test.at)
        : "Last tested earlier",
      game: app.games.find((game) => game.slug === slugOf(test)),
      test,
    };
  const pinned = app.games.find((game) => game.slug === app.pinnedGames[0]);
  if (pinned) return feature(pinned, "Pinned");
  if (app.game?.found) return feature(app.game, "On this PC");
  return null;
}

const fps = (value: number | null) =>
  value === null ? "—" : Math.round(value).toLocaleString();
const signed = (share: number) =>
  (share < 0 ? "−" : "+") + Math.abs(Math.round(100 * share)) + "%";

/** The figures of a judged test. A change appears only where the verdict made a call. */
function Figures({ test }: { test: Test }) {
  const { average, smoothness } = test.result;
  if (!average || !smoothness) return null;
  const [speed, low] = [figures(test, "fps"), figures(test, "low")];
  const [change, changed] =
    average.call !== "unclear"
      ? [average, "Change in average"]
      : [smoothness, "Change in 1% low"];
  const clear = change.call !== "unclear";
  const sentence = (text: string) =>
    text[0].toUpperCase() + text.slice(1) + ".";
  return (
    <dl className="figures">
      <div>
        <dt>Average</dt>
        <dd>
          <Explain
            tip={`Average frames per second went from ${fps(speed.before)} before to ${fps(speed.after)} after. ${sentence(describeChange(average))}`}
          >
            {fps(speed.after)}
            <small>FPS</small>
          </Explain>
        </dd>
      </div>
      <div>
        <dt>1% low</dt>
        <dd>
          <Explain
            tip={`The slowest moments of the run went from ${fps(low.before)} FPS before to ${fps(low.after)} after. ${sentence(describeChange(smoothness))} Higher means fewer dips you can feel.`}
          >
            {fps(low.after)}
            <small>FPS</small>
          </Explain>
        </dd>
      </div>
      <div>
        <dt>{clear ? changed : "Change"}</dt>
        <dd>
          <Explain
            tip={
              clear
                ? `${sentence(describeChange(change))} The range in brackets is where the real change most likely lies, judged from ${test.before.length} runs before and ${test.after.length} after.`
                : `The likely change is too close to zero, or too uncertain, to call. Average: ${describeChange(average)}. 1% low: ${describeChange(smoothness)}.`
            }
          >
            {clear ? signed(change.by) : "Unclear"}
          </Explain>
        </dd>
      </div>
    </dl>
  );
}

/** One line on how the last test went. */
function LastTest({ test }: { test?: Test }) {
  if (!test)
    return (
      <p className="lastTest">
        No test yet. Record a few runs before and after a change to see what it
        does.
      </p>
    );
  const { state, tone, headline, detail } = test.result;
  if (state !== "judged")
    return (
      <p className="lastTest">
        {headline}. {state === "waiting" && test.origin === "open" && detail}
      </p>
    );
  const [verdict] = headline.split(":");
  const Icon = { good: TrendingUp, bad: TrendingDown }[tone as string];
  const change = test.after.at(-1)?.note;
  return (
    <p className="lastTest" data-tone={tone}>
      {Icon && <Icon aria-hidden="true" />}
      <Explain
        tip={
          <>
            {change && `What you changed: ${change}. `}
            {detail}
          </>
        }
      >
        Last test: {verdict[0].toLowerCase() + verdict.slice(1)}
      </Explain>
    </p>
  );
}

function testAction(app: Atrium, { game, test }: Featured) {
  const exe = test ? knownExe(test.exe) : game && exeOf(game.slug);
  const record = () => app.navigate({ page: "benchmark", exe });
  if (!test) return { label: "Test this game", act: record };
  if (test.result.state !== "judged" && test.origin === "open")
    return { label: "Continue test", act: record };
  // A finished test can't take more runs, so too few of them means starting over.
  if (test.result.state === "waiting")
    return { label: "Test again", act: record };
  return {
    label: "Review test",
    act: () => app.navigate({ page: "replay", test: test.id }),
  };
}

function Hero({ app, hw }: { app: Atrium; hw: Hardware }) {
  const featured = featuredGame(app, useTests());
  if (!featured)
    return (
      <section className="loungeHero" aria-labelledby="lounge-game">
        <Room />
        <p className="context">{displayMode(hw)}</p>
        <h2 id="lounge-game">Find your game</h2>
        <p className="lastTest">
          No supported game was found on this PC. Choose one to see its settings
          and pin it here.
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => app.navigate({ page: "games" })}
          >
            Browse games
            <ArrowRight />
          </button>
        </div>
      </section>
    );
  const { name, context, game, test } = featured;
  const { label, act } = testAction(app, featured);
  return (
    <section className="loungeHero" aria-labelledby="lounge-game">
      <Room />
      <p className="context">{context}</p>
      <h2 id="lounge-game" data-long={name.length > 16 || undefined}>
        {name}
      </h2>
      <p className="mode">{displayMode(hw)}</p>
      <LastTest test={test} />
      {test && <Figures test={test} />}
      <div className="actions">
        <button className="primary" onClick={act}>
          {label}
          <ArrowRight />
        </button>
        {game && (
          <button className="quiet" onClick={() => app.openGame(game)}>
            Game settings
          </button>
        )}
      </div>
    </section>
  );
}

function displayMode({ width, height, refresh }: Hardware) {
  return [
    width && height && `${width} × ${height}`,
    refresh > 1 && refresh + " Hz",
  ]
    .filter(Boolean)
    .join(" · ");
}

function profileSummary({ profiles, data }: Atrium) {
  if (profiles.isEsports) return esportsSummary(data?.hw);
  if (profiles.active.preset === "personal")
    return "Tailored to your hardware and the way you play.";
  if (profiles.active.preset === "playbook")
    return "Built from your answers on the Playbook page.";
  if (profiles.active.name === "Competitive")
    return "A lightweight starting point. Personalize it to match your hardware and habits.";
  return "Your saved choices. Review them before applying.";
}

function countWindows(windows: Item[], history: Session[]) {
  const verified = new Set(
    history.flatMap(
      ({ report }) =>
        report?.filter((r) => r.status === "Verified").map((r) => r.id) ?? [],
    ),
  );
  const count = (...reasons: string[]) =>
    windows.filter((r) => reasons.includes(r.reason)).length;
  // Only writes the recovery journal still holds count as Atrium's work.
  const applied = windows.filter(
    (r) => r.reason === "Already set" && verified.has(r.id),
  ).length;
  return {
    matched: count("Already set") - applied,
    applied,
    unavailable: count("Unavailable", "Incompatible choice"),
  };
}

function ProfileStrip({ app, data }: { app: Atrium; data: Data }) {
  const pending = app.pendingItems("windows").length;
  const { matched, applied, unavailable } = countWindows(
    app.windows,
    data.history,
  );
  const counts: [number, string, string, boolean?][] = [
    [
      matched,
      "already set",
      "Windows already has the value this profile wants, so Atrium leaves these alone.",
    ],
    [
      applied,
      "applied by Atrium",
      "Atrium wrote these, read them back to check, and they still hold. Each one can be undone.",
      true,
    ],
    [
      pending,
      "to review",
      "This profile would change these. Nothing is written until you review and apply them.",
    ],
    [
      app.windowsResets,
      "changed back",
      "Atrium applied these and something has changed them since.",
      true,
    ],
    [
      unavailable,
      "unavailable",
      "This PC or this version of Windows doesn’t offer these, so Atrium skips them.",
      true,
    ],
  ];
  return (
    <section className="profileStrip" aria-label="Windows profile">
      <div className="profileName">
        <small>
          <Explain tip={profileSummary(app)}>Active profile</Explain>
        </small>
        <span>
          <ProfileSelect app={app} />
          <ChevronDown aria-hidden="true" />
        </span>
      </div>
      <ul
        className="profileState"
        aria-label="Windows settings in this profile"
      >
        {counts
          .filter(([count, , , onlyIfAny]) => count || !onlyIfAny)
          .map(([count, label, tip]) => (
            <li key={label}>
              <Explain tip={tip}>
                <b>{count}</b> {label}
              </Explain>
            </li>
          ))}
      </ul>
      <div className="actions">
        {pending ? (
          <button
            className="quiet"
            disabled={app.busy}
            onClick={() => app.open({ kind: "review", scope: "windows" })}
          >
            Review {pending} Windows {pending === 1 ? "change" : "changes"}
          </button>
        ) : (
          <button
            className="quiet"
            onClick={() => app.navigate({ page: "windows" })}
          >
            View Windows settings
          </button>
        )}
        <button className="text" disabled={app.busy} onClick={app.startSetup}>
          Personalize
        </button>
        <button className="text" onClick={() => app.open({ kind: "profiles" })}>
          Manage profiles
        </button>
      </div>
    </section>
  );
}

/** One line for someone who hasn't started yet. The first answer, change or "no thanks" ends it. */
function WhereToStart({ app, data }: { app: Atrium; data: Data }) {
  const [done, setDone] = useState(stored.startTipDone.read);
  const started =
    data.history.length > 0 ||
    !!stored.playbook.read() ||
    app.profiles.profiles.some(({ preset }) => preset === "personal");
  if (done || started) return null;
  return (
    <section className="whereToStart" aria-labelledby="start-title">
      <div className="grow">
        <h2 id="start-title">Not sure where to start?</h2>
        <p>
          Answer the Playbook questions, or let Atrium suggest a small profile
          for this PC. You review every change first.
        </p>
      </div>
      <div className="actions">
        <button
          className="quiet"
          onClick={() => app.navigate({ page: "playbook" })}
        >
          Answer the Playbook questions
        </button>
        <button className="text" disabled={app.busy} onClick={app.startSetup}>
          Suggest a profile
        </button>
        <button
          className="text"
          aria-label="Dismiss this tip"
          onClick={() => {
            stored.startTipDone.write(true);
            setDone(true);
          }}
        >
          <X />
        </button>
      </div>
    </section>
  );
}

/** A heading on the left and its rows on the right. */
function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="loungeSection">
      <div>
        <h2>{title}</h2>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

function ThisPC({ app, hw }: { app: Atrium; hw: Hardware }) {
  return (
    <Section title="This PC">
      <button
        className="hardwareStrip"
        aria-label="View system details"
        onClick={() => app.open({ kind: "hardware" })}
      >
        {hardwareParts(hw).map(({ label, value, detail }) => (
          <span key={label} title={label + ": " + (value || "Unavailable")}>
            {value || label + " unavailable"}
            {label === "Display" && detail && " · " + detail}
          </span>
        ))}
        <ChevronRight />
      </button>
    </Section>
  );
}

function YourGames({ app }: { app: Atrium }) {
  const pinned = (slug: string) => app.pinnedGames.includes(slug);
  const games = app.games
    .filter((game) => game.found || pinned(game.slug))
    .sort(
      (a, b) =>
        Number(app.isRunning(b)) - Number(app.isRunning(a)) ||
        Number(pinned(b.slug)) - Number(pinned(a.slug)) ||
        Number(b === app.game) - Number(a === app.game),
    );
  return (
    <Section
      title="Your games"
      action={
        <button
          className="text"
          onClick={() => app.navigate({ page: "games" })}
        >
          All games
        </button>
      }
    >
      {games.length ? (
        games
          .slice(0, 4)
          .map((game) => <GameRow key={game.slug} app={app} game={game} />)
      ) : (
        <p>None found yet. You can still open any supported game and pin it.</p>
      )}
    </Section>
  );
}

function matchReadyHint(
  hw: Hardware,
  waiting: boolean,
  inventory?: Inventory,
) {
  if (waiting || inventory?.restart)
    return "Windows is waiting for a restart";
  if (inventory?.maxHz && hw.refresh > 1 && inventory.maxHz > hw.refresh + 1)
    return "Check your refresh rate";
  return "Checks before you play";
}

function Shortcuts({ app, hw }: { app: Atrium; hw: Hardware }) {
  const groups = app.protections.length;
  const [lastSession] = useState(lastTrusted);
  const shortcuts = [
    {
      name: "Playbook",
      hint: stored.playbook.read()
        ? "Change your answers"
        : "Set up Windows with a few questions",
      open: () => app.navigate({ page: "playbook" }),
    },
    {
      name: "Match Ready",
      hint: matchReadyHint(hw, app.awaitingRestart.length > 0, app.inventory),
      open: () => app.navigate({ page: "match" }),
    },
    {
      name: "Protected features",
      hint: groups
        ? groups + (groups === 1 ? " group protected" : " groups protected")
        : "Choose what to keep",
      open: () => app.navigate({ page: "windows", view: "protected" }),
    },
    {
      name: "Trusted sessions",
      hint: lastSession || "Save a scan after a good match",
      open: () => app.navigate({ page: "history", view: "trusted" }),
    },
  ];
  return (
    <Section title="Before you play">
      {shortcuts.map(({ name, hint, open }) => (
        <button key={name} className="line" onClick={open}>
          <strong>{name}</strong>
          <small>{hint}</small>
          <ChevronRight />
        </button>
      ))}
    </Section>
  );
}

export function Home({ app, data }: { app: Atrium; data: Data }) {
  const { route } = app;
  const toCheckup = route.page === "home" && route.section === "checkup";
  // Search can ask for the check-up, which sits below the first screen.
  useEffect(() => {
    if (!toCheckup) return;
    const title = document.getElementById("checkup-title")!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    title.scrollIntoView();
  }, [toCheckup]);
  return (
    <div className="lounge">
      <h1 className="visuallyHidden">Home</h1>
      <ChangedBack app={app} />
      <Hero app={app} hw={data.hw} />
      <WhereToStart app={app} data={data} />
      <ProfileStrip app={app} data={data} />
      <Checkup app={app} hw={data.hw} />
      <ThisPC app={app} hw={data.hw} />
      <YourGames app={app} />
      <Section
        title="Recent changes"
        action={
          data.history.length > 0 && (
            <button
              className="text"
              disabled={app.busy}
              onClick={() => app.open({ kind: "undo", target: "session" })}
            >
              Undo last session
            </button>
          )
        }
      >
        <SessionList app={app} sessions={data.history.slice(0, 2)} />
      </Section>
      <Shortcuts app={app} hw={data.hw} />
    </div>
  );
}
