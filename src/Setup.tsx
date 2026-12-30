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
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import {
  esportsRules,
  esportsSummary,
  features,
  readAnswers,
  recommend,
  summarize,
  symptoms,
} from "./recommend.mjs";
import { byEvidence } from "./evidence.mjs";
import { EvidenceCounts, EvidenceIcon } from "./EvidenceTag";
import { stored } from "./app/storage.mjs";
import type { Data } from "./main";
import "./setup.css";

const choices = [
  ["yes", "Yes"],
  ["no", "No"],
  ["unknown", "Not sure"],
];
const defaults: Record<string, string> = Object.fromEntries(
  features.map(({ key }) => [key, "unknown"]),
);

export type SetupResult = {
  answers: Record<string, string>;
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
  startEsports: boolean;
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
  change,
}: {
  title: string;
  hint: string;
  value: string;
  change: (s: string) => void;
}) {
  return (
    <div className="answer">
      <div>
        <strong>{title}</strong>
        <p>{hint}</p>
      </div>
      <div className="segments" role="group" aria-label={title}>
        {choices.map(([key, label]) => (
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
  startEsports,
  cancel,
  finish,
  privacy,
  brand,
}: Props) {
  const [step, setStep] = useState(0);
  const [reading, busy] = useState(false),
    [error, fail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({
    ...defaults,
    ...readAnswers(stored.setupAnswers.read()),
    oled,
  }));
  const [auto, watch] = useState(detect);
  const [esports, preset] = useState(startEsports);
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
          {cancel && <small>Refresh your profile</small>}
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
          {!cancel && (
            <button className="quiet" disabled={reading} onClick={explore}>
              Explore dashboard
            </button>
          )}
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
  const rules = esports ? esportsRules(answers.oled, hw) : personalized.rules;
  const summary = summarize(data.windows, rules);
  const submit = (review: boolean) =>
    finish({
      answers,
      rules: personalized.rules,
      oled: answers.oled,
      detect: auto,
      esports,
      review,
    });
  const panelTitles = [
    "",
    "About this PC",
    "What do you use?",
    "Choose your profile",
  ];
  const target = summary.ready.length;
  const selected: {
    category: string;
    id: string;
    name: string;
    evidence: string;
    target: string;
    ready: boolean;
    reason: string;
  }[] = [...summary.selected].sort(byEvidence);
  const selectedCategories = [...new Set(selected.map((row) => row.category))];
  const guarded = selected.filter((r) => r.reason === "Feature protected");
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
            <h2>
              {hw.device === "laptop"
                ? "Your laptop"
                : hw.device === "desktop"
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
                Atrium only changes what this PC needs, so tell it what the scan
                cannot see.
              </p>
              <Options
                title="Do you use an OLED screen?"
                hint="Yes turns it off after five minutes and hides the taskbar."
                value={answers.oled}
                change={change("oled")}
              />
              <div className="symptoms">
                <strong id="symptoms">Does any of this happen?</strong>
                <p>Pick what you notice, or continue if nothing does.</p>
                <div role="group" aria-labelledby="symptoms">
                  {symptoms.map(({ key, title, hint }) => (
                    <button
                      key={key}
                      aria-pressed={answers[key] === "yes"}
                      onClick={() =>
                        change(key)(answers[key] === "yes" ? "no" : "yes")
                      }
                    >
                      <span className="tick">
                        <Check />
                      </span>
                      <span>
                        <strong>{title}</strong>
                        <small>{hint}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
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
              <p>Yes and Not sure leave your current settings alone.</p>
              {features.map(({ key, title, hint }) => (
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
                Both stay available on Home, and you review every change before
                Atrium applies it.
              </p>
              <div
                className="presets"
                role="group"
                aria-label="Starting profile"
              >
                <button aria-pressed={!esports} onClick={() => preset(false)}>
                  <SlidersHorizontal />
                  <strong>Personalized</strong>
                  <p>Only what your hardware and answers call for</p>
                </button>
                <button aria-pressed={esports} onClick={() => preset(true)}>
                  <Trophy />
                  <strong>Esports</strong>
                  <p>A fixed list for a quiet, stripped-down Windows</p>
                </button>
              </div>
              {!target &&
                summary.selected.length === summary.matched.length &&
                summary.matched.length > 0 && (
                  <p className="readyPC">
                    <Check />
                    Your PC is already configured for this profile.
                  </p>
                )}
              {guarded.length > 0 && (
                <p>
                  Protected features leave out {guarded.length}{" "}
                  {guarded.length === 1 ? "setting" : "settings"}.
                </p>
              )}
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
              {target > 0 && <EvidenceCounts rows={summary.ready} />}
              <p className="presetScope">
                {esports
                  ? `${esportsSummary(hw)} It ignores your answers.`
                  : "Windows services, security and accessibility stay untouched."}{" "}
                Unproven and risky tweaks are never part of a preset.
              </p>
              {!esports && personalized.notes.length > 0 && (
                <ul className="hardwareNotes">
                  {personalized.notes.map((note) => (
                    <li key={note}>
                      <Cpu />
                      {note}
                    </li>
                  ))}
                </ul>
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
                          <EvidenceIcon level={r.evidence} />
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
            <button className="text" onClick={() => setStep(step - 1)}>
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
