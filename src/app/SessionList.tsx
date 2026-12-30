import { FolderClock } from "lucide-react";
import { PCDetails, type PCInfo } from "../PCSettings";
import { countChanges, explainStatus } from "./outcome.mjs";
import { formatValue, windowsCatalog } from "./settingText";
import type { ReportRow, Row, Session } from "./types";
import type { Atrium } from "./useAtrium";

function sessionTitle(session: Session) {
  const rows = session.report ?? [];
  if (!rows.length) return "Earlier session";
  const verified = rows.filter((row) => row.status === "Verified").length;
  return verified === rows.length
    ? countChanges(verified)
    : `${verified} of ${rows.length} changes verified`;
}

function ChangeRow({
  app,
  session,
  row,
  undo,
  restore,
}: {
  app: Atrium;
  session: Session;
  row: ReportRow;
  /** What to undo to take back only this row, if that is possible. */
  undo?: string;
  /** Whether the value from before Atrium's first change can come back from here. */
  restore?: boolean;
}) {
  const setting = windowsCatalog[row.id];
  const change = session.changes.find((c) => c.id === row.id);
  // Newer reports carry readable text. Older ones hold raw Windows values.
  const show = (value: string | null) =>
    setting && !row.label
      ? formatValue({ ...setting, id: row.id } as Row, value)
      : (value ?? "Not set");
  const verified = row.status === "Verified";
  const name = row.label ?? setting?.name ?? row.id;
  return (
    <div className="line">
      <strong>{name}</strong>
      <span>
        {show(row.before)} → {show(row.after)}
      </span>
      <small className={verified ? "good" : "attention"}>
        {row.status ?? "Not verified"}
      </small>
      {undo && (
        <button
          disabled={app.busy}
          onClick={() => app.open({ kind: "undo", target: { setting: undo } })}
        >
          Undo this change
        </button>
      )}
      {restore && <RestoreButton app={app} id={row.id} name={name} />}
      {!verified && (
        <p className="reason">{row.detail || explainStatus(row.status)}</p>
      )}
      {setting && change?.after !== undefined && (
        <PCDetails
          r={{
            ...(setting as PCInfo),
            now: change.before ?? null,
            want: change.after,
            supported: true,
          }}
        />
      )}
    </div>
  );
}

/** Puts back what one setting or game held before Atrium first changed it. */
function RestoreButton({
  app,
  id,
  name,
}: {
  app: Atrium;
  id: string;
  name: string;
}) {
  return (
    <button
      aria-label={"Restore original: " + name}
      disabled={app.busy}
      onClick={() => app.open({ kind: "undo", target: { restore: [id] } })}
    >
      Restore original
    </button>
  );
}

/** Saved sessions, newest first. The full list can also undo single changes. */
export function SessionList({
  app,
  sessions,
  full,
}: {
  app: Atrium;
  sessions: Session[];
  full?: boolean;
}) {
  if (!sessions.length)
    return full ? (
      <div className="panel">
        <div className="line">
          <FolderClock />
          <div className="grow">
            <strong>No changes yet</strong>
            <p>Backups appear here after your first change.</p>
          </div>
        </div>
      </div>
    ) : (
      <p>
        No changes yet. After you apply settings, compare or undo them here.
      </p>
    );
  const sessionScope = (session: Session) => {
    const names = session.changes.map(({ id }) =>
      windowsCatalog[id]
        ? "Windows"
        : (app.games.find((game) => game.slug === id)?.name ?? "Other game"),
    );
    return [...new Set(names)].join(" + ");
  };
  // Later sessions may have built on an older one, so from there only the original can come back.
  const restorable = (session: Session) =>
    full && session !== sessions[0]
      ? session.changes
          .map(({ id }) => id)
          .filter((id) => app.data?.original.includes(id))
      : [];
  // Only the newest session can be undone in parts.
  function undoTarget(session: Session, row: ReportRow) {
    if (!full || session !== sessions[0]) return;
    if (!session.changes.some(({ id }) => id === row.id)) return;
    return row.key ? row.id + "/" + row.key : row.id;
  }
  return (
    <div className="panel">
      {sessions.map((session, i) => (
        <details
          className="record"
          key={session.at + "-" + i}
          open={full && i === 0}
        >
          <summary>
            {sessionScope(session)} · {sessionTitle(session)}{" "}
            <small>{new Date(session.at * 1000).toLocaleString()}</small>
          </summary>
          {session.report?.length ? (
            session.report.map((row, j) => (
              <ChangeRow
                key={j}
                app={app}
                session={session}
                row={row}
                undo={undoTarget(session, row)}
                restore={!row.key && restorable(session).includes(row.id)}
              />
            ))
          ) : (
            <p>This older backup has no list of settings.</p>
          )}
          {/* A game's settings share one file and one original, so they go back together. */}
          {app.games
            .filter(({ slug }) => restorable(session).includes(slug))
            .map(({ slug, name }) => (
              <div className="line" key={slug}>
                <strong className="grow">All {name} settings</strong>
                <RestoreButton app={app} id={slug} name={name} />
              </div>
            ))}
        </details>
      ))}
    </div>
  );
}
