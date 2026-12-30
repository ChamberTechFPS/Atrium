import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Disc3,
  ExternalLink,
  Info,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Facts } from "../checkup-model.mjs";
import { definitions, featureRules, saveProtections } from "../model.mjs";
import {
  appNames,
  appsToRemove,
  cleanup,
  defaultAnswers,
  guided,
  keptBy,
  leftOut,
  needGameBarApp,
  parseAnswers,
  playbookRules,
  steps,
  stillApplied,
  xboxAnswer,
  type Answers,
} from "../playbook.mjs";
import "../playbook.css";
import { needsGameBar, summarize } from "../recommend.mjs";
import { countChanges } from "./outcome.mjs";
import { PageHeader } from "./PageHeader";
import { stored } from "./storage.mjs";
import type { Data, Programs } from "./types";
import type { Atrium } from "./useAtrium";

const browsers = { chrome: "Google Chrome", brave: "Brave" };
const titles: Record<string, string> = {
  use: "What do you use on this PC?",
  gaming: "Xbox and Game Bar",
  input: "Mouse, keyboard and screen",
  apps: "Browser and preinstalled apps",
  security: "Updates and security",
  review: "Your Playbook",
};
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

type StepProps = {
  app: Atrium;
  data: Data;
  answers: Answers;
  change: (changes: Partial<Answers>) => void;
  /** Undefined while Atrium is looking, null when Windows didn't say. */
  programs?: Programs | null;
};

/** The apps and browsers on this PC, read again after anything Atrium did to them. */
function usePrograms(busy: boolean) {
  const [programs, setPrograms] = useState<Programs | null>();
  useEffect(() => {
    if (busy) return;
    let current = true;
    invoke<Programs>("playbook_apps").then(
      (found) => current && setPrograms(found),
      () => current && setPrograms(null),
    );
    return () => {
      current = false;
    };
  }, [busy]);
  return programs;
}

/** What Windows says about Memory Integrity, read again when people come back from its settings. */
function useMemoryIntegrity(asked: boolean) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!asked) return;
    let current = true;
    const read = () =>
      invoke<Facts>("checkup").then(
        ({ security }) => current && setOn(security.memoryIntegrity),
        () => current && setOn(null),
      );
    void read();
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [asked]);
  return on;
}

export function PlaybookPage({ app, data }: { app: Atrium; data: Data }) {
  const { playbookStep: step, setPlaybookStep: setStep } = app;
  const [answers, setAnswers] = useState(() =>
    parseAnswers(
      stored.playbook.read(),
      defaultAnswers(data.hw, app.profiles.oled),
    ),
  );
  const programs = usePrograms(app.busy);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [step]);

  function change(changes: Partial<Answers>) {
    const next = { ...answers, ...changes };
    setAnswers(next);
    stored.playbook.write({ ...next });
  }
  function go(next: number) {
    moved.current = true;
    setStep(next);
    window.scrollTo(0, 0);
  }
  const props = {
    app,
    data,
    answers: { ...answers, xbox: xboxAnswer(answers.xbox, app.protections) },
    change,
    programs,
  };
  const { id } = steps[step];
  return (
    <div className="playbookPage">
      <PageHeader title="Playbook" />
      <nav className="playSteps" aria-label="Playbook questions">
        <ol>
          {steps.map(({ id, name }, i) => (
            <li key={id}>
              <button
                aria-current={i === step ? "step" : undefined}
                onClick={() => go(i)}
              >
                <span>{i + 1}</span>
                {name}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="playLayout">
        <section aria-labelledby="play-title">
          <h2 id="play-title" ref={heading} tabIndex={-1}>
            {titles[id]}
          </h2>
          {id === "use" && <UseStep {...props} />}
          {id === "gaming" && <GamingStep {...props} />}
          {id === "input" && <InputStep {...props} />}
          {id === "apps" && <AppsStep {...props} />}
          {id === "security" && <SecurityStep {...props} />}
          {id === "review" && <ReviewStep {...props} />}
          <div className="playActions">
            {step > 0 && (
              <button className="text" onClick={() => go(step - 1)}>
                <ArrowLeft /> Back
              </button>
            )}
            {step < steps.length - 1 && (
              <button className="primary" onClick={() => go(step + 1)}>
                Continue <ArrowRight />
              </button>
            )}
          </div>
        </section>
        <aside>
          <SoFar {...props} />
          <IsoCard />
        </aside>
      </div>
    </div>
  );
}

function Toggle({
  title,
  children,
  on,
  set,
  kept,
}: {
  title: string;
  children: ReactNode;
  on: boolean;
  set: (on: boolean) => void;
  /** The protections that keep everything this question could change. */
  kept?: string;
}) {
  const active = on && !kept;
  return (
    <button
      type="button"
      className="line"
      role="switch"
      aria-checked={active}
      disabled={!!kept}
      onClick={() => set(!on)}
    >
      <div className="grow">
        <strong>{title}</strong>
        <p>{children}</p>
        {kept && <p className="kept">Kept, because you use {kept}.</p>}
      </div>
      <span className={active ? "switch on" : "switch"}>
        {active ? "Yes" : "No"}
      </span>
    </button>
  );
}

function Choice<T extends string>({
  title,
  detail,
  options,
  value,
  set,
  disabled,
}: {
  title: string;
  detail: ReactNode;
  options: [T, string, boolean?][];
  value: T;
  set: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="line playChoice">
      <div className="grow">
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      <div className="segments" role="group" aria-label={title}>
        {options.map(([key, label, closed]) => (
          <button
            key={key}
            disabled={disabled || closed}
            aria-pressed={value === key}
            onClick={() => set(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function UseStep({ app }: StepProps) {
  const [failed, setFailed] = useState(false);
  const { protections } = app;
  const toggle = (id: string) =>
    setFailed(
      !saveProtections(
        protections.includes(id)
          ? protections.filter((other) => other !== id)
          : [...protections, id],
      ),
    );
  return (
    <>
      <p className="playIntro">
        This is the ChamberTech Playbook for a PC that already has Windows. Your
        answers turn into a list of changes, and nothing happens until you
        review it. Switch on everything you use, so the Playbook leaves it
        alone.
      </p>
      <div className="rows">
        {featureRules.map(({ id, name, detail }) => (
          <Toggle
            key={id}
            title={name}
            on={protections.includes(id)}
            set={() => toggle(id)}
          >
            {detail}
          </Toggle>
        ))}
      </div>
      {failed && (
        <p role="alert" className="playNote warn">
          Atrium couldn’t save that. Your earlier choices still apply.
        </p>
      )}
      <p className="playNote">
        These are your protected features. They hold in every profile.
      </p>
    </>
  );
}

function GamingStep({ app, data, answers, change }: StepProps) {
  const usesXbox = app.protections.includes("xbox");
  const keepsBar = needGameBarApp(app.protections);
  return (
    <>
      <p className="playIntro">Game Mode stays on either way.</p>
      <div className="rows">
        <Choice
          title="Remove Xbox"
          detail={
            usesXbox
              ? "Kept, because you use Xbox & Game Pass."
              : "“App only” removes the Xbox app and keeps sign-in and controllers. " +
                (keepsBar
                  ? `“Everything” would remove Game Bar, which stays because you use ${keepsBar}.`
                  : "“Everything” also removes Game Bar and turns off the Xbox services, which breaks Game Pass, Xbox sign-in and cloud saves.")
          }
          options={[
            ["keep", "Keep"],
            ["app", "App only"],
            ["all", "Everything", !!keepsBar],
          ]}
          value={answers.xbox}
          set={(xbox) => change({ xbox })}
          disabled={usesXbox}
        />
        <Toggle
          title="Turn off Game Bar and its recording"
          on={answers.gamebar}
          set={(gamebar) => change({ gamebar })}
          kept={keptBy("gamebar", app.protections)}
        >
          Stops background recording and the Xbox button shortcut. Your graphics
          card’s own recorder still works.
        </Toggle>
      </div>
      {needsGameBar(data.hw) && (
        <p className="playNote">
          <Info aria-hidden="true" />
          Your processor uses Game Bar to run games on its faster cores, so
          “Keep” and “No” are the better answers here.
        </p>
      )}
    </>
  );
}

function InputStep({ app, answers, change }: StepProps) {
  return (
    <div className="rows">
      <Toggle
        title="Turn off mouse acceleration"
        on={answers.mouse}
        set={(mouse) => change({ mouse })}
        kept={keptBy("mouse", app.protections)}
      >
        The pointer moves the same distance however fast you move your hand.
        Games with raw input already ignore this setting.
      </Toggle>
      <Toggle
        title="Turn off the accessibility shortcuts"
        on={answers.keys}
        set={(keys) => change({ keys })}
        kept={keptBy("keys", app.protections)}
      >
        Pressing Shift five times no longer opens Sticky Keys in the middle of a
        game. The same goes for Toggle Keys and Filter Keys.
      </Toggle>
      <Toggle
        title="Protect an OLED screen"
        on={answers.oled}
        set={(oled) => change({ oled })}
      >
        Turns the screen off after five minutes without input and hides the
        taskbar. Without this, the Playbook keeps the screen on.
      </Toggle>
    </div>
  );
}

function AppsStep({ app, answers, change, programs }: StepProps) {
  const found = cleanup.filter(({ id }) => programs?.apps.includes(id));
  const chosen = answers.apps.filter((id) => programs?.apps.includes(id));
  const all = found.length > 0 && chosen.length === found.length;
  const noInstaller = !!programs && !programs.winget;
  return (
    <>
      <div className="rows">
        <Choice
          title="Install a browser"
          detail={
            noInstaller
              ? "Windows has no package manager on this PC. Update App Installer in the Microsoft Store to use this."
              : "Windows downloads it from its maker. Your current browser stays."
          }
          options={[
            ["none", "None"],
            ["chrome", "Chrome"],
            ["brave", "Brave"],
          ]}
          value={answers.browser}
          set={(browser) => change({ browser })}
          disabled={noInstaller}
        />
      </div>
      <div className="playListHead">
        <div>
          <strong>Preinstalled apps to remove</strong>
          <p>
            Only apps from the Playbook’s list that are on this PC. Their data
            goes with them.
          </p>
        </div>
        {found.length > 0 && (
          <button
            className="text"
            onClick={() =>
              change({ apps: all ? [] : found.map(({ id }) => id) })
            }
          >
            {all ? "Clear all" : "Select all"}
          </button>
        )}
      </div>
      {found.length > 0 && (
        <div className="playApps" role="group" aria-label="Apps to remove">
          {found.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={answers.apps.includes(id)}
                onChange={(e) =>
                  change({
                    apps: e.target.checked
                      ? [...answers.apps, id]
                      : answers.apps.filter((other) => other !== id),
                  })
                }
              />
              <span>
                {name}
                {id === "sticky-notes" && (
                  <small>Notes that never synced are lost.</small>
                )}
              </span>
            </label>
          ))}
        </div>
      )}
      <p role="status" className="playNote">
        {programs === undefined && "Looking for them…"}
        {programs === null &&
          "Windows didn’t list its apps. Rescan to try again."}
        {programs && !found.length && "None of them are on this PC."}
      </p>
      {app.protections.includes("work") &&
        chosen.some((id) => /outlook|teams|office/.test(id)) && (
          <p className="playNote warn">
            <Info aria-hidden="true" />
            You use this PC for work or school. Check that you don’t need
            Outlook, Teams or the Office app there.
          </p>
        )}
    </>
  );
}

function SecurityStep({ app, answers, change }: StepProps) {
  return (
    <>
      <p className="playIntro">
        Leave these on “No” if you’re not sure. Atrium never switches off a
        Windows protection. For the last three it adds the steps to your list,
        and you make the change in Windows.
      </p>
      <div className="rows">
        <Toggle
          title="Install Windows updates yourself"
          on={answers.updates}
          set={(updates) => change({ updates })}
          kept={keptBy("updates", app.protections)}
        >
          Windows tells you about updates instead of installing them. You miss
          security fixes until you do. Store and Xbox downloads keep working.
        </Toggle>
        {guided.map(({ key, title, does, costs }) => (
          <Toggle
            key={key}
            title={title}
            on={answers[key]}
            set={(on) => change({ [key]: on })}
          >
            {does} {costs}
          </Toggle>
        ))}
      </div>
    </>
  );
}

function Task({
  title,
  detail,
  done,
  children,
}: {
  title: string;
  detail: ReactNode;
  done?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="line playTask">
      <div className="grow">
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      {done ? (
        <span className="good">
          <Check aria-hidden="true" /> Done
        </span>
      ) : (
        children
      )}
    </div>
  );
}

/** The Windows changes the answers and the edits on the Windows page add up to. */
function planFor({ app, data, answers }: StepProps) {
  const edits = app.profiles.playbookEdits;
  const asked = playbookRules(answers, data.hw);
  const rules = playbookRules(answers, data.hw, edits);
  return {
    rules,
    takenOut: Object.keys(asked).filter(
      (key) => asked[key] === "auto" && rules[key] !== "auto",
    ).length,
    earlier: stillApplied(rules, data.original, app.protections),
  };
}

function ReviewStep(props: StepProps) {
  const { app, data, answers, change, programs } = props;
  const { rules, takenOut, earlier } = planFor(props);
  // Windows has one screen timeout, so the other one has to be put back first.
  const waits =
    (earlier.includes("power-display") &&
      rules["windows/power-oled"] === "auto") ||
    (earlier.includes("power-oled") &&
      rules["windows/power-display"] === "auto");
  const { ready, matched, skipped, cautions, admin } = summarize(
    data.windows,
    rules,
  );
  const remove = appsToRemove(answers, programs?.apps ?? [], app.protections);
  const integrity = useMemoryIntegrity(answers.vbs);
  const { browser } = answers;
  const hasBrowser = !!programs?.browsers.includes(browser);
  const facts = [
    matched.length && `${matched.length} already set`,
    skipped.length && `${skipped.length} not available on this PC`,
    takenOut && `${takenOut} you took out on the Windows page`,
    cautions && `${cautions} marked Caution`,
    admin && "needs administrator access",
  ].filter(Boolean);
  return (
    <>
      {!/^Windows 11\b/i.test(data.hw.os) && (
        <p className="playNote warn">
          <Info aria-hidden="true" />
          The Playbook is made for Windows 11. Atrium skips what this version of
          Windows doesn’t have.
        </p>
      )}
      {app.inventory?.restart && (
        <p className="playNote warn">
          <Info aria-hidden="true" />
          Windows is waiting for a restart. Restart before you apply the
          Playbook.
        </p>
      )}
      <div
        className="presets"
        role="group"
        aria-label="How much of the Playbook"
      >
        <button
          aria-pressed={answers.depth === "full"}
          onClick={() => change({ depth: "full" })}
        >
          <strong>Complete</strong>
          <p>
            Everything your answers allow, including changes nobody has measured
            a gain for.
          </p>
          {answers.depth === "full" && <Check aria-hidden="true" />}
        </button>
        <button
          aria-pressed={answers.depth === "tested"}
          onClick={() => change({ depth: "tested" })}
        >
          <strong>Evidence only</strong>
          <p>
            Your answers, plus the parts that have evidence or are a matter of
            taste. Nothing risky beyond your answers.
          </p>
          {answers.depth === "tested" && <Check aria-hidden="true" />}
        </button>
      </div>
      <div className="rows playTasks">
        {earlier.length > 0 && (
          <Task
            title="Restore earlier changes"
            detail={
              <>
                Your answers leave these out, but Atrium changed them before:{" "}
                {earlier.map((id) => definitions[id].name).join(", ")}.
                {waits && " The new screen timeout waits for this."}
              </>
            }
          >
            <button
              className="quiet"
              disabled={app.busy}
              onClick={() =>
                app.open({ kind: "undo", target: { restore: earlier } })
              }
            >
              Restore {earlier.length}{" "}
              {earlier.length === 1 ? "setting" : "settings"}
            </button>
          </Task>
        )}
        <Task
          title="Change Windows settings"
          detail={[
            ready.length
              ? "You see every change first. Atrium saves the old values, so you can undo them."
              : waits
                ? "Restore the earlier screen timeout first."
                : "Nothing left to change.",
            facts.length > 0 && sentence(facts.join(", ")) + ".",
          ]
            .filter(Boolean)
            .join(" ")}
          done={!ready.length && !waits}
        >
          {ready.length > 0 && (
            <button
              className="primary"
              disabled={app.busy}
              onClick={() => app.reviewPlaybook(rules)}
            >
              Review {countChanges(ready.length)}
            </button>
          )}
        </Task>
        {remove.length > 0 && (
          <Task
            title="Remove apps"
            detail={`${remove.map((id) => appNames[id]).join(", ")}. Undo doesn’t cover this.`}
          >
            <button
              className="quiet"
              disabled={app.busy}
              onClick={() => app.open({ kind: "remove-apps", ids: remove })}
            >
              Remove {remove.length === 1 ? "1 app" : remove.length + " apps"}
            </button>
          </Task>
        )}
        {browser !== "none" && (
          <Task
            title={"Install " + browsers[browser]}
            detail={
              hasBrowser ? (
                <>
                  It’s on this PC.{" "}
                  <button
                    className="inlineLink"
                    onClick={() => app.openSettings("browser")}
                  >
                    Choose your default browser
                  </button>
                </>
              ) : (
                "Windows downloads it and may ask for permission."
              )
            }
            done={hasBrowser}
          >
            <button
              className="quiet"
              disabled={app.busy || !programs?.winget}
              onClick={() => app.installBrowser(browser, browsers[browser])}
            >
              Install
            </button>
          </Task>
        )}
        {guided
          .filter(({ key }) => answers[key])
          .map(({ key, title, how, page }) => {
            // The other two have no reading Atrium could check, so they never say “Done”.
            const done = key === "vbs" && integrity === false;
            return (
              <Task
                key={key}
                title={title}
                detail={done ? "Windows reports that it’s off." : how}
                done={done}
              >
                <button
                  className="quiet"
                  aria-label={title + " in Windows"}
                  onClick={() => app.openSettings(page)}
                >
                  Open Windows <ExternalLink aria-hidden="true" />
                </button>
              </Task>
            );
          })}
      </div>
      <details className="playLeftOut">
        <summary>
          <ChevronDown aria-hidden="true" /> What Atrium leaves out
        </summary>
        <p>
          The Playbook does these on a fresh Windows. Atrium leaves them alone
          on a PC you already use.
        </p>
        <dl>
          {leftOut.map(({ id, name, why, risk }) => (
            <div key={id}>
              <dt>{name}</dt>
              <dd>
                {why} {risk}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

/** What the answers add up to, visible on every step. */
function SoFar(props: StepProps) {
  const { app, data, answers, programs } = props;
  const { rules, earlier } = planFor(props);
  const { ready } = summarize(data.windows, rules);
  const remove = appsToRemove(answers, programs?.apps ?? [], app.protections);
  const own = guided.filter(({ key }) => answers[key]).length;
  const rows: [string, string][] = [
    [
      "Windows settings",
      ready.length
        ? countChanges(ready.length)
        : earlier.length
          ? earlier.length + " to restore"
          : "All set",
    ],
    ["Apps to remove", remove.length ? String(remove.length) : "None"],
    [
      "New browser",
      answers.browser === "none" ? "None" : browsers[answers.browser],
    ],
    ["Steps for you", own ? String(own) : "None"],
  ];
  return (
    <section className="soFar" aria-label="Your answers so far">
      <h3>So far</h3>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function IsoCard() {
  return (
    <section className="isoCard" aria-labelledby="iso-title">
      <div className="isoHead">
        <Disc3 aria-hidden="true" />
        <span className="soon">Coming soon</span>
      </div>
      <h3 id="iso-title">Windows installer with the Playbook</h3>
      <p>
        Create an ISO that installs Windows with your answers already applied.
      </p>
      <button disabled>Create ISO</button>
    </section>
  );
}
