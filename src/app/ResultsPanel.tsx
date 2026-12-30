import { CircleCheck, History, RotateCw, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { TechnicalDetails } from "./Notices";
import type { Outcome } from "./types";
import type { Atrium } from "./useAtrium";

const nextSteps = {
  restart: "Restart Windows to finish.",
  "sign-out": "Sign out of Windows and back in to finish.",
};

function summarize({ kind, unverified, notes, details }: Outcome) {
  if (kind === "undo" && details && !notes.length)
    return "Not everything went back. Details says what is left.";
  if (kind === "undo")
    return notes.length
      ? "Everything else went back to its earlier value."
      : "The values from before are back in place.";
  return unverified.length
    ? "Atrium read every value back. These don’t match what you chose:"
    : "Atrium read every value back and they match what you chose.";
}

/** What an apply or undo really did, setting by setting. */
export function ResultsPanel({
  app,
  outcome,
}: {
  app: Atrium;
  outcome: Outcome;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [outcome]);
  const { title, unverified, notes, details, needs, canUndo } = outcome;
  const complete = !unverified.length && !notes.length && !details;
  return (
    <section
      className={"results panel " + (complete ? "complete" : "incomplete")}
      aria-labelledby="results-title"
    >
      {complete ? <CircleCheck /> : <TriangleAlert />}
      <div className="grow">
        <h2 id="results-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <p>{summarize(outcome)}</p>
        {unverified.length > 0 && (
          <ul>
            {unverified.map((row) => (
              <li key={row.name}>
                <strong>{row.name}</strong>
                <b>{row.status}</b>
                <p>{row.detail}</p>
              </li>
            ))}
          </ul>
        )}
        {notes.length > 0 && (
          <ul>
            {notes.map((note) => (
              <li key={note}>
                <p>{note}</p>
              </li>
            ))}
          </ul>
        )}
        {details && <TechnicalDetails text={details} />}
        {needs && (
          <p className="nextStep">
            <RotateCw /> {nextSteps[needs]}
          </p>
        )}
        <div className="actions">
          {canUndo && (
            <button
              disabled={app.busy}
              onClick={() => app.open({ kind: "undo", target: "session" })}
            >
              <History />
              Undo these changes
            </button>
          )}
          {outcome.kind === "apply" && (
            <button
              className="text"
              onClick={() => app.navigate({ page: "history" })}
            >
              View in History
            </button>
          )}
          <button className="text" onClick={app.dismissOutcome}>
            Dismiss results
          </button>
        </div>
      </div>
    </section>
  );
}
