import { useState, type PointerEvent, type ReactNode } from "react";
import {
  ArrowUpDown,
  Equal,
  Timer,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { Run, Side } from "./Benchmark";
import { median } from "./metrics.mjs";
import { compare, describeChange, typical } from "./verdict.mjs";

type Result = ReturnType<typeof compare>;
type Change = NonNullable<Result["average"]>;
type Sides = { before: Run[]; after: Run[] };

/** One decimal for every frame rate and frame time, so the same run reads the same everywhere. */
export const decimal = (value: number) => value.toFixed(1);

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Round axis marks: steps of 1, 2 or 5 times a power of ten. */
function marks(from: number, to: number, count: number) {
  const rough = (to - from) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    power * [1, 2, 5, 10].find((multiple) => multiple * power >= rough)!;
  const first = Math.ceil(from / step - 1e-9);
  const last = Math.floor(to / step + 1e-9);
  return Array.from(
    { length: last - first + 1 },
    (_, i) => +((first + i) * step).toFixed(6),
  );
}

/** The rule in one line, and the rest for anyone who wants to check it. */
export function Method() {
  return (
    <div className="labMethod">
      <p>
        A change only counts when it is clearly bigger than the spread between
        your own repeat runs.
      </p>
      <details>
        <summary>How this is judged</summary>
        <ul>
          <li>
            Average FPS is the number of frames the game sent, divided by the
            time.
          </li>
          <li>
            1% low is the average speed of the slowest 1% of frames, timed when
            they reach the screen. It shows stutter that the average hides.
          </li>
          <li>
            The range in brackets is where the real change most likely sits
            (Welch’s 95% interval). All of it has to be at least 1% away from
            zero.
          </li>
          <li>
            In simulated comparisons with nothing changed, this rule was wrong
            in fewer than 5 of 100. Heat or background work can still shift a
            whole session, so undo the change and check that the difference goes
            away.
          </li>
          <li>
            There is no 0.1% low. In 30 seconds it rests on a handful of frames
            and swings too much between identical runs to mean anything.
          </li>
        </ul>
      </details>
    </div>
  );
}

/** The whole method in three lines. */
export function Steps() {
  return (
    <ol className="labSteps">
      <li>Record three runs of the same scene.</li>
      <li>Make one change, and only one.</li>
      <li>Record the same scene three more times.</li>
    </ol>
  );
}

const icons: Record<string, LucideIcon> = {
  good: TrendingUp,
  bad: TrendingDown,
  mixed: ArrowUpDown,
};

export const outcomeIcon = ({ state, tone }: Result) =>
  state === "invalid"
    ? TriangleAlert
    : state === "waiting"
      ? Timer
      : (icons[tone] ?? Equal);

/** What makes runs unfit to compare, and how to fix each. */
export function Problems({ problems }: { problems: Result["problems"] }) {
  return (
    <ul className="labProblems">
      {problems.map((problem) => (
        <li key={problem.issue}>
          <strong>{sentence(problem.issue)}</strong>
          <span>{problem.found}</span>
          <span>{problem.redo}</span>
        </li>
      ))}
    </ul>
  );
}

/** The answer, before any number: what these runs show, or why they show nothing yet. */
export function Verdict({
  result,
  basis,
  children,
}: {
  result: Result;
  basis: string;
  children?: ReactNode;
}) {
  const Icon = outcomeIcon(result);
  const [outcome, ...figures] = result.headline.split(": ");
  return (
    <section className="labVerdict" data-tone={result.tone} aria-live="polite">
      <h2 aria-label={result.headline}>
        {outcome}
        <Icon aria-hidden="true" />
        {figures.length > 0 && !result.problems.length && (
          <span>{sentence(figures.join(": "))}</span>
        )}
      </h2>
      {result.detail && <p>{result.detail}</p>}
      {result.problems.length > 0 && <Problems problems={result.problems} />}
      {basis && <small>{basis}</small>}
      {children && <div className="labActions">{children}</div>}
    </section>
  );
}

/** Every run as a dot on one scale: the spread between repeat runs next to the change. */
export function RunSpread({
  title,
  figure,
  before,
  after,
  change,
}: Sides & { title: string; figure: "fps" | "low"; change: Change | null }) {
  const values = [...before, ...after].map((run) => run[figure]);
  const least = Math.min(...values),
    most = Math.max(...values),
    middle = (least + most) / 2;
  // Never narrower than a tenth of the value, so a 1% difference looks like 1%.
  const width = Math.max(1.25 * (most - least), middle / 10);
  const from = middle - width / 2;
  const left = (value: number) => (100 * (value - from)) / width + "%";
  const sides: [Side, Run[]][] = [
    ["Before", before],
    ["After", after],
  ];
  return (
    <div className="labSpread">
      <h3>
        {title}
        <span data-call={change?.call}>
          {change ? sentence(describeChange(change)) : "Not judged yet"}
        </span>
      </h3>
      {sides.map(([side, runs]) => (
        <div className="labRow" data-side={side} key={side}>
          <span>{side}</span>
          <div
            role="img"
            aria-label={`${side} runs in FPS: ${runs.map((run) => decimal(run[figure])).join(", ") || "none yet"}`}
          >
            {runs.map((run, i) => (
              <i
                key={i}
                style={{ left: left(run[figure]) }}
                title={decimal(run[figure]) + " FPS"}
              />
            ))}
          </div>
          <b>{runs.length ? decimal(typical(runs, figure)) : "–"}</b>
        </div>
      ))}
      <div className="labRow labMarks" aria-hidden="true">
        <span />
        <div>
          {marks(from, from + width, 4).map((value) => (
            <span key={value} style={{ left: left(value) }}>
              {value}
            </span>
          ))}
        </div>
        <b>FPS</b>
      </div>
    </div>
  );
}

type Scale = { top: number; levels: number[]; seconds: number };

/** One run over time: the usual frame time as a line, slow frames as highlighted spikes. */
function Trace({ run, name, scale }: { run: Run; name: string; scale: Scale }) {
  const [pointed, point] = useState<number>();
  if (!run.trace)
    return (
      <figure className="labTrace">
        <figcaption>{name}: no frame times were saved for this run.</figcaption>
      </figure>
    );
  const { usual, longest } = run.trace;
  const count = longest.length;
  const height = (ms: number) => (100 * Math.min(ms, scale.top)) / scale.top;
  const time = (slice: number) => (run.seconds * slice) / count;
  const across = (slice: number) => (100 * time(slice)) / scale.seconds;
  const worst = longest.indexOf(Math.max(...longest));
  const cut = longest[worst] > scale.top;
  const spikes = (slow: boolean) =>
    longest
      .map((ms, i) =>
        ms >= 2 * run.usual === slow
          ? `M${i + 0.5} ${100 - (slow ? 0 : height(usual[i]))}V${100 - height(ms)}`
          : "",
      )
      .join("");
  function follow(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const seconds = ((e.clientX - box.left) / box.width) * scale.seconds;
    const slice = Math.floor((seconds / run.seconds) * count);
    point(slice >= 0 && slice < count ? slice : undefined);
  }
  const summary = `usual frame ${decimal(run.usual)} ms, longest ${decimal(run.longest)} ms`;
  return (
    <figure className="labTrace">
      <figcaption>
        {name}:{" "}
        {pointed === undefined
          ? summary
          : `longest frame ${decimal(longest[pointed])} ms at ${decimal(time(pointed))} seconds`}
      </figcaption>
      <div
        className="labPlot"
        role="img"
        aria-label={`${name}: ${summary}`}
        onPointerMove={follow}
        onPointerLeave={() => point(undefined)}
      >
        {scale.levels.map((ms) => (
          <span key={ms} style={{ bottom: height(ms) + "%" }}>
            {ms}
          </span>
        ))}
        <svg
          viewBox={`0 0 ${count} 100`}
          preserveAspectRatio="none"
          style={{ width: across(count) + "%" }}
        >
          <path className="pace" d={spikes(false)} />
          <path
            className="usual"
            d={
              "M" +
              usual.map((ms, i) => `${i + 0.5} ${100 - height(ms)}`).join("L")
            }
          />
          <path className="slow" d={spikes(true)} />
        </svg>
        {cut && (
          <em
            style={
              across(worst) < 80
                ? { left: `calc(${across(worst)}% + 6px)` }
                : { right: `calc(${100 - across(worst)}% + 6px)` }
            }
          >
            {decimal(longest[worst])} ms
          </em>
        )}
        {pointed !== undefined && (
          <i style={{ left: across(pointed + 0.5) + "%" }} />
        )}
      </div>
    </figure>
  );
}

/** Before and after side by side, every run on the same two axes. */
export function FrameTimes({ before, after }: Sides) {
  const charted = [...before, ...after].filter((run) => run.trace);
  if (!charted.length) return null;
  const seconds = Math.max(...charted.map((run) => run.seconds));
  const longest = Math.max(...charted.map((run) => run.longest));
  // Six usual frames high: pacing stays readable, and longer spikes are cut off with a label.
  const usual = median(charted.map((run) => run.usual));
  const levels = marks(0, 6 * usual, 3);
  const step = levels[1];
  const top = Math.min(
    Math.ceil((6 * usual) / step),
    Math.max(2, Math.ceil(longest / step)),
  );
  const scale = {
    seconds,
    top: top * step,
    levels: Array.from({ length: top + 1 }, (_, i) => +(i * step).toFixed(6)),
  };
  const sides: [Side, Run[]][] = [
    ["Before", before],
    ["After", after],
  ];
  return (
    <section className="labFrames">
      <h2>Frame times</h2>
      <p>
        Milliseconds per frame, one panel per run, all on the same scale. Lower
        and flatter is smoother.{" "}
        <span>
          <i aria-hidden="true" /> took at least twice as long as the run’s
          usual frame
        </span>
      </p>
      <div>
        {sides.map(([side, runs]) => (
          <div key={side} data-side={side}>
            <h3>{side}</h3>
            {runs.length === 0 && <p>No {side.toLowerCase()} runs yet.</p>}
            {runs.map((run, i) => (
              <Trace key={i} run={run} name={`Run ${i + 1}`} scale={scale} />
            ))}
            {runs.length > 0 && (
              <div className="labTime" aria-hidden="true">
                {marks(0, seconds, 3).map((value) => (
                  <span
                    key={value}
                    style={{ left: (100 * value) / seconds + "%" }}
                  >
                    {value} s
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
