import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  Cpu,
  Gpu,
  Gamepad2,
  MemoryStick,
  Monitor,
  ScanLine,
  ShieldCheck,
  LockKeyhole,
  Trophy,
  Leaf,
  Zap,
  TriangleAlert,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { esportsRules, recommend, summarize } from "./recommend.mjs";
import type { Data } from "./main";
import "./setup.css";

const questions = [
  ["xbox", "Xbox or PC Game Pass", "Xbox sign-in, cloud saves and Game Bar"],
  ["capture", "Recording or streaming", "Clips, live streams and video calls"],
  ["work", "Work or school", "Background apps, multitasking and search"],
  ["controller", "A controller", "Game Bar shortcut on the Xbox button"],
  ["mouse", "Mouse acceleration", "Windows’ Enhance pointer precision option"],
] as const;
const choices = [
  ["yes", "Yes"],
  ["no", "No"],
  ["unknown", "Not sure"],
];
const defaults: Record<string, string> = Object.fromEntries(
  questions.map(([k]) => [k, "unknown"]),
);

export type SetupResult = {
  rules: Record<string, string>;
  oled: string;
  esports: boolean;
  detect: boolean;
  review: boolean;
};
type Props = {
  data?: Data;
  scan: () => Promise<void>;
  detect: boolean;
  oled: string;
  cancel?: () => void;
  explore: () => void;
  finish: (result: SetupResult) => void;
  privacy: () => void;
  brand: ReactNode;
};
function Options({
  title,
  hint,
  value,
  options = choices,
  change,
}: {
  title: string;
  hint: string;
  value: string;
  options?: string[][];
  change: (s: string) => void;
}) {
  return (
    <div className="answer">
      <div>
        <strong>{title}</strong>
        <p>{hint}</p>
      </div>
      <div className="segments" role="group" aria-label={title}>
        {options.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={value === key}
            onClick={() => change(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Setup({
  explore,
  data,
  scan,
  detect,
  oled,
  cancel,
  finish,
  privacy,
  brand,
}: Props) {
  const [step, setStep] = useState(0);
  const [reading, busy] = useState(false),
    [error, fail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({
    ...defaults,
    goal: "competitive",
    oled,
  });
  const [auto, watch] = useState(detect);
  const [esports, preset] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const change = (key: string) => (value: string) =>
    setAnswers((prev) => ({ ...prev, [key]: value }));
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  async function begin() {
    busy(true);
    fail("");
    try {
      await scan();
      setStep(1);
    } catch (e) {
      fail(String(e));
    } finally {
      busy(false);
    }
  }
  if (step === 0 || !data)
    return (
      <div className="welcome setupWelcome">
        {brand}
        <div className="intro">
          <small>
            {cancel ? "Refresh your profile" : "Personalized setup"}
          </small>
          <h1 ref={heading} tabIndex={-1}>
            Your PC.
            <br />
            Your game.
          </h1>
          <p>
            Atrium checks your hardware, then asks what you use. Get a Windows
            profile you can review in one place.
          </p>
          <div className="local">
            <LockKeyhole /> Offline scan · No account required
          </div>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={reading} onClick={begin}>
            {reading ? (
              <>
                <RefreshCw className="spin" />
                Scanning your PC…
              </>
            ) : (
              <>
                {error ? "Retry scan" : "Scan my PC"} <ScanLine />
              </>
            )}
          </button>
          {!cancel && <button className="quiet" disabled={reading} onClick={explore}>Explore dashboard</button>}
          <button className="text" onClick={privacy}>
            Privacy policy
          </button>
          {cancel && (
            <button className="text" disabled={reading} onClick={cancel}>
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  const hw = data.hw;
  const role = answers.device ?? hw.device ?? "unknown";
  const specs = [
    [Cpu, "Processor", hw.cpu],
    [Gpu, "Graphics", hw.gpus[0]?.name],
    [MemoryStick, "Memory", hw.ramGb ? hw.ramGb + " GB" : null],
    [
      Monitor,
      "Display",
      hw.width && hw.height
        ? [hw.width + " × " + hw.height, hw.refresh ? hw.refresh + " Hz" : null]
            .filter(Boolean)
            .join(" · ")
        : null,
    ],
  ] as const;
  const personalized = recommend(hw, answers, data.windows);
  const rules = esports ? esportsRules(answers.oled) : personalized.rules;
  const summary = summarize(data.windows, rules);
  const submit = (review: boolean) =>
    finish({
      rules: personalized.rules,
      oled: answers.oled,
      detect: auto,
      esports,
      review,
    });
  const panelTitles = [
    "",
    "Set your priorities",
    "What do you use?",
    "Choose your profile",
  ];
  const target = summary.ready.length;
  const selected: {
    category: string;
    id: string;
    name: string;
    target: string;
    ready: boolean;
    reason: string;
  }[] = summary.selected;
  const selectedCategories = [...new Set(selected.map((row) => row.category))];
  const esportsNote =
    answers.oled === "yes"
      ? "The OLED timeout replaces keep-awake."
      : answers.oled === "no"
        ? "The screen stays awake on AC."
        : "Screen timeouts stay unchanged until you confirm your display type.";
  return (
    <div className="wizard">
      <div className="wizHeader">
        {brand}
        <ol aria-label="Setup progress">
          {["Hardware", "Usage", "Profile"].map((label, i) => (
            <li
              key={label}
              className={step >= i + 1 ? "reached" : ""}
              aria-current={step === i + 1 ? "step" : undefined}
            >
              <span>{step > i + 1 ? <Check /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {cancel ? (
          <button className="text" onClick={cancel}>
            Cancel setup
          </button>
        ) : (
          <button className="text" onClick={privacy}>
            <LockKeyhole />
            Privacy
          </button>
        )}
      </div>
      <div className="wizLayout">
        <section className="rig">
          <div className="rigHead">
            <small>
              <span />
              Scan complete
            </small>
            <h2>
              {role === "laptop"
                ? "Your laptop"
                : role === "desktop"
                  ? "Your desktop"
                  : "Your PC"}
            </h2>
            <p>
              {hw.os || "Windows"}
              {hw.osVersion ? " · " + hw.osVersion : ""}
            </p>
          </div>
          <div className="rigSpecs">
            {specs.map(([Icon, title, value]) => (
              <div key={title}>
                <Icon />
                <div>
                  <small>{title}</small>
                  <strong>{value || "Unavailable"}</strong>
                </div>
              </div>
            ))}
          </div>
          <div className="rigFoot">
            <ShieldCheck />
            No settings changed
          </div>
        </section>
        <section className="questions">
          <h1 ref={heading} tabIndex={-1}>
            {panelTitles[step]}
          </h1>
          {step === 1 ? (
            <>
              <p>
                Start with the way you like to play. Check the device and screen
                below.
              </p>
              <div
                className="goalCards"
                role="group"
                aria-label="Performance goal"
              >
                {(
                  [
                    [
                      "competitive",
                      Zap,
                      "Responsive",
                      "Favor responsiveness. Desktop power use and fan noise can rise.",
                    ],
                    [
                      "efficient",
                      Leaf,
                      "Efficient",
                      "Keep CPU and device power savings for cooler, quieter play.",
                    ],
                  ] as const
                ).map(([key, Icon, label, desc]) => (
                  <button
                    key={key}
                    aria-pressed={answers.goal === key}
                    onClick={() => change("goal")(key)}
                  >
                    <Icon />
                    <strong>{label}</strong>
                    <p>{desc}</p>
                  </button>
                ))}
              </div>
              <Options
                title="Device type"
                hint={
                  hw.device === "unknown" || !hw.device
                    ? "Confirm if you know the device type."
                    : "Detected by Windows. You can correct it."
                }
                value={role}
                options={[
                  ["desktop", "Desktop"],
                  ["laptop", "Laptop"],
                  ["unknown", "Not sure"],
                ]}
                change={change("device")}
              />
              <Options
                title="Do you use an OLED screen?"
                hint="Helps avoid leaving a static image on screen."
                value={answers.oled}
                change={change("oled")}
              />
              <button
                role="switch"
                aria-checked={auto}
                className="answer gameDetect"
                onClick={() => watch(!auto)}
              >
                <div>
                  <strong>Automatic game detection</strong>
                  <p>Check for running games while Atrium is open.</p>
                </div>
                <span className={"switch " + (auto ? "on" : "")}>
                  {auto ? "On" : "Off"}
                </span>
              </button>
            </>
          ) : step === 2 ? (
            <>
              <p>
                Choose Yes or Not sure to keep your current settings for a
                feature.
              </p>
              {questions.map(([key, title, hint]) => (
                <Options
                  key={key}
                  title={title}
                  hint={hint}
                  value={answers[key]}
                  change={change(key)}
                />
              ))}
            </>
          ) : (
            <>
              <p>
                Both profiles stay available from Home. Review before applying.
              </p>
              <div
                className="goalCards presets"
                role="group"
                aria-label="Starting profile"
              >
                <button aria-pressed={!esports} onClick={() => preset(false)}>
                  <SlidersHorizontal />
                  <strong>Personalized</strong>
                  <p>Uses your hardware and usage answers</p>
                </button>
                <button aria-pressed={esports} onClick={() => preset(true)}>
                  <Trophy />
                  <strong>Esports</strong>
                  <p>May disable Xbox, recording and accessibility shortcuts</p>
                </button>
              </div>
              {!target && summary.selected.length===summary.matched.length && summary.matched.length>0 && <p className="readyPC"><Check/>Your PC is already configured for this profile.</p>}
              {selected.some(r=>r.reason==="Feature protected")&&<p>{selected.filter(r=>r.reason==="Feature protected").length} choices excluded by feature protection.</p>}
              <div className="totals" aria-live="polite">
                <div>
                  <strong>{target}</strong>to review
                </div>
                <div>
                  <strong>{summary.matched.length}</strong>already set
                </div>
                <div>
                  <strong>{summary.skipped.length}</strong>unavailable
                </div>
              </div>
              {esports ? (
                <div className="esportsWarning">
                  <TriangleAlert />
                  <div>
                    <strong>Esports ignores your usage answers.</strong>
                    <p>
                      It can disable Xbox, Game Pass, recording and
                      accessibility shortcuts. Faster shutdown can lose unsaved
                      work. {esportsNote} Guide-only actions stay excluded.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="whyList">
                  <strong>Why this fits</strong>
                  <ul>
                    {personalized.reasons.map((s) => (
                      <li key={s}>
                        <Check />
                        {s}
                      </li>
                    ))}
                  </ul>
                  <small>
                    Windows services, security and accessibility stay untouched.
                  </small>
                </div>
              )}
              {summary.admin && (
                <small className="adminHint">
                  <ShieldCheck />
                  Some changes need administrator approval.
                </small>
              )}
              <details className="planPeek">
                <summary>
                  <ChevronDown />
                  See included settings ({summary.selected.length})
                </summary>
                {selectedCategories.map((cat) => (
                  <div key={cat}>
                    <strong>{cat}</strong>
                    {selected
                      .filter((d) => d.category === cat)
                      .map((r) => (
                        <p key={r.id}>
                          {r.name}
                          <span>{r.ready ? r.target : r.reason}</span>
                        </p>
                      ))}
                  </div>
                ))}
              </details>
            </>
          )}
          <div className="wizActions">
            <button
              className="text"
              onClick={() => {
                preset(false);
                setStep(step - 1);
              }}
            >
              <ArrowLeft />
              Back
            </button>
            {step === 3 && target > 0 && (
              <button className="text" onClick={() => submit(false)}>
                Save for later
              </button>
            )}
            {step === 3 ? (
              <button className="primary" onClick={() => submit(target > 0)}>
                {target ? "Save & review" : "Save profile"}
                <ArrowRight />
              </button>
            ) : (
              <button className="primary" onClick={() => setStep(step + 1)}>
                {step === 1 ? "Continue" : "See my profile"}
                <ArrowRight />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
