import { ArrowRight, ChevronRight, TriangleAlert } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { EvidenceIcon } from "../EvidenceTag";
import { evidenceLevels } from "../evidence.mjs";
import "../inspector.css";
import { Explain, ProofList } from "../Proof";
import { settingsBetween } from "../replay-model.mjs";
import { proofOf } from "../sources.mjs";
import { exeOf, gameName } from "../tested-games.mjs";
import { useTests, type Test } from "../useTests";
import type { Session } from "./types";
import type { Atrium } from "./useAtrium";

/** Up, Down, Home and End walk through every visible row, across groups. */
function moveSelection(event: KeyboardEvent<HTMLElement>) {
  const current = event.target as HTMLElement;
  if (!current.matches(".rowPick")) return;
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(".rowPick"),
  ].filter((row) => row.checkVisibility());
  const index = rows.indexOf(current);
  const next = {
    ArrowDown: rows[index + 1],
    ArrowUp: rows[index - 1],
    Home: rows[0],
    End: rows.at(-1),
  }[event.key];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}

/** The two halves of a settings page: a list, and the one setting being looked at. */
export function Workbench({
  children,
  inspector,
}: {
  children: ReactNode;
  inspector: ReactNode;
}) {
  return (
    <div className="workbench">
      <div className="workList" onKeyDown={moveSelection}>
        {children}
      </div>
      {inspector}
    </div>
  );
}

export type ListedSetting = {
  key: string;
  name: string;
  state: ReactNode;
  /** Plan: this will change. Warn: something needs a look. */
  tone?: "plan" | "warn";
  level?: string;
  /** A control next to the row, such as the profile toggle. */
  toggle?: (tabIndex: number) => ReactNode;
};

export const Shift = ({ from, to }: { from: string; to: string }) => (
  <>
    {from} <ArrowRight aria-hidden="true" />
    <span className="visuallyHidden"> to </span> {to}
  </>
);

/** Rows that choose what the inspector shows. Tab enters the list once, arrow keys move in it. */
export function SettingList({
  label,
  items,
  selected,
  select,
}: {
  label: string;
  items: ListedSetting[];
  selected?: string;
  select: (key: string) => void;
}) {
  const tabStop = items.some(({ key }) => key === selected)
    ? selected
    : items[0]?.key;
  return (
    <ul className="pcCards" aria-label={label}>
      {items.map(({ key, name, state, tone, level, toggle }) => {
        const evidence = evidenceLevels.find(({ id }) => id === level);
        const tabIndex = key === tabStop ? 0 : -1;
        return (
          <li className="pcCard" key={key}>
            <button
              type="button"
              className="rowPick"
              aria-current={key === selected || undefined}
              tabIndex={tabIndex}
              onClick={() => select(key)}
            >
              {evidence && (
                <span className="rowLevel" title={evidence.label}>
                  <EvidenceIcon level={evidence.id} />
                  <span className="visuallyHidden">{evidence.label}:</span>
                </span>
              )}
              <strong>{name}</strong>
              <span className={"rowState " + (tone ?? "")}>{state}</span>
            </button>
            {toggle?.(tabIndex)}
          </li>
        );
      })}
    </ul>
  );
}

/** Everything about one setting. `id` changes with the setting, so it always opens at the top. */
export function Inspector({
  name,
  context,
  children,
}: {
  name: string;
  /** Where the setting belongs, for example its category. */
  context: string;
  children: ReactNode;
}) {
  return (
    <section className="inspector" aria-label={"About " + name}>
      <h2>{name}</h2>
      <p className="context">{context}</p>
      {children}
    </section>
  );
}

/** What it is now and what it would become. With only one value, `caption` says why. */
export function Transition({
  now,
  after,
  caption,
}: {
  now?: string;
  after?: string;
  caption: string;
}) {
  const long = Math.max(now?.length ?? 0, after?.length ?? 0) > 13;
  const stacks = (now ?? "").length + (after ?? "").length > 24;
  return (
    <div
      className={
        "transition" + (long ? " long" : "") + (stacks ? " stacks" : "")
      }
    >
      {now !== undefined && (
        <div>
          <small>{after === undefined ? caption : "Now"}</small>
          <span>{now}</span>
        </div>
      )}
      {now !== undefined && after !== undefined && (
        <ArrowRight aria-hidden="true" />
      )}
      {after !== undefined && (
        <div>
          <small>{caption}</small>
          <b>{after}</b>
        </div>
      )}
    </div>
  );
}

/** The three questions every setting answers. An answer nobody can give is left out. */
export function Answers({
  changes,
  helps,
  costs,
  level,
  caution,
}: {
  changes: string;
  helps?: string;
  costs?: string;
  level?: string;
  caution?: boolean;
}) {
  const evidence = evidenceLevels.find(({ id }) => id === level);
  return (
    <dl className="answers">
      <div>
        <dt>What it changes</dt>
        <dd>{changes}</dd>
      </div>
      {helps && (
        <div>
          <dt>When it helps</dt>
          <dd>
            {evidence && (
              <Explain tip={evidence.detail} className="answerLevel">
                <EvidenceIcon level={evidence.id} />
                {evidence.label}
              </Explain>
            )}
            {helps}
          </dd>
        </div>
      )}
      {costs && (
        <div>
          <dt>What you give up</dt>
          <dd>
            {caution && (
              <span className="cautionMark">
                <TriangleAlert aria-hidden="true" />
                Caution
              </span>
            )}
            {costs}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** The published reasons behind a setting, or one line that says there are none. */
export function Proof({
  setting,
}: {
  setting: { key: string; evidence?: string; evidenceSource?: string | null };
}) {
  const { videos, sources, cited } = proofOf(setting);
  const backed = videos.length > 0 || sources.length > 0 || !!cited;
  // A matter of taste needs no proof, and no test could give it.
  if (!backed && setting.evidence === "preference") return null;
  return (
    <section>
      <h3>Proof</h3>
      {backed ? (
        <ProofList setting={setting} />
      ) : (
        <p>
          Atrium has no published source for this one. Only a test on your PC
          can show what it does.
        </p>
      )}
    </section>
  );
}

/**
 * The judged tests with this setting among the changes made between their before and after runs.
 * `key` names it the way a profile does.
 */
function testsOfSetting(key: string, tests: Test[], history: Session[]) {
  return tests.flatMap((test) => {
    if (test.result.state !== "judged") return [];
    const { gap, unlisted, settings } = settingsBetween(test, history);
    const included = settings.some(
      (row) =>
        row.status === "Verified" &&
        (row.key ? `${row.id}/${row.key}` : "windows/" + row.id) === key,
    );
    return included
      ? [{ test, others: settings.length - 1, complete: !gap && !unlisted }]
      : [];
  });
}

function creditFor(others: number, complete: boolean) {
  if (others)
    return `${others === 1 ? "Another setting" : others + " other settings"} changed at the same time, so this one can’t take the credit.`;
  return complete
    ? "The only setting Atrium changed between these runs."
    : "Atrium’s history doesn’t go back far enough to rule out other changes.";
}

/** The player's own before-and-after tests that included this setting. */
export function OwnTests({
  app,
  settingKey,
  invite,
}: {
  app: Atrium;
  settingKey: string;
  /** Whether a benchmark could show what this setting does. */
  invite: boolean;
}) {
  const found = testsOfSetting(settingKey, useTests(), app.data?.history ?? []);
  if (!found.length && !invite) return null;
  return (
    <section>
      <h3>Your tests</h3>
      {found.length ? (
        <ul className="ownTests">
          {found.map(({ test, others, complete }) => (
            <li key={test.id}>
              <button
                type="button"
                onClick={() => app.navigate({ page: "replay", test: test.id })}
              >
                <small>
                  {gameName(test.exe)}
                  {test.at &&
                    " · " +
                      new Date(test.at).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      })}
                </small>
                <strong>{test.result.headline}</strong>
                <span>{creditFor(others, complete)}</span>
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No finished test on this PC includes this change yet.{" "}
          <button
            type="button"
            className="inlineLink"
            onClick={() =>
              app.navigate({
                page: "benchmark",
                exe: exeOf(settingKey.split("/")[0]),
              })
            }
          >
            Test it in Benchmark
          </button>
        </p>
      )}
    </section>
  );
}
