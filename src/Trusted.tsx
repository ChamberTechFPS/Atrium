import { Bookmark, Download, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { NoticeText } from "./app/Notices";
import { describeProblem } from "./app/problems.mjs";
import { saveJson } from "./app/saveJson";
import { stored } from "./app/storage.mjs";
import type { Data, Notice, TrustedSession } from "./app/types";
import { powerPlan } from "./app/useBackend";
import type { Atrium } from "./app/useAtrium";
import { compareFields, observe } from "./trusted-model.mjs";
import "./trusted.css";

const formatTime = (at: number) => new Date(at).toLocaleString();

/** When the newest trusted session was saved, or "" if there is none. */
export function lastTrusted(): string {
  const [latest] = stored.trustedSessions.read();
  return latest ? formatTime(latest.at) : "";
}

export function Trusted({ app, data }: { app: Atrium; data: Data }) {
  const [sessions, setSessions] = useState(stored.trustedSessions.read);
  const [selected, setSelected] = useState<number>();
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const plan = powerPlan(app.inventory);
  const current = useMemo(() => observe(data, plan), [data, plan]);
  const baseline = sessions.find(({ at }) => at === selected) ?? sessions[0];

  function save(next: TrustedSession[], message: string) {
    if (!stored.trustedSessions.write(next)) {
      setNotice({
        message:
          "Atrium’s local storage is full, so nothing was saved. Export and remove an older session, then try again.",
      });
      return;
    }
    setSessions(next);
    setSelected(undefined);
    setNotice({ message });
  }
  function saveCurrent() {
    const session = {
      at: Date.now(),
      note: note.trim() || "Good match",
      profile: app.profiles.active.name,
      fields: current,
    };
    save([session, ...sessions], "Trusted session saved locally.");
    setNote("");
  }
  async function rescan() {
    setNotice(undefined);
    try {
      await app.rescan();
      setNotice({ message: "Scan updated." });
    } catch (error) {
      setNotice(describeProblem(error, "scan"));
    }
  }
  return (
    <section className="trusted">
      <article className="panel">
        <h2>Save this scan</h2>
        <p>
          Save the latest scan after a match that felt right, then compare it
          when something feels off. Rescan first if you changed anything. A
          trusted session records settings. It can’t restore them.
        </p>
        <div className="trustedActions">
          <input
            aria-label="Session note"
            placeholder="Game, scene or note (optional)"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button disabled={app.busy} onClick={rescan}>
            <RefreshCw />
            Rescan now
          </button>
          <button className="primary" disabled={app.busy} onClick={saveCurrent}>
            <Bookmark />
            Save trusted session
          </button>
        </div>
        <div role="status">{notice && <NoticeText notice={notice} />}</div>
      </article>
      {baseline && (
        <Comparison
          key={baseline.at}
          sessions={sessions}
          baseline={baseline}
          current={current}
          select={setSelected}
          remove={() =>
            save(
              sessions.filter(({ at }) => at !== baseline.at),
              "Session removed.",
            )
          }
        />
      )}
    </section>
  );
}

const statuses = ["Different", "Unknown", "Same", "All"] as const;

function Comparison({
  sessions,
  baseline,
  current,
  select,
  remove,
}: {
  sessions: TrustedSession[];
  baseline: TrustedSession;
  current: TrustedSession["fields"];
  select: (at: number) => void;
  remove: () => void;
}) {
  const [status, setStatus] = useState<(typeof statuses)[number]>("Different");
  const [group, setGroup] = useState("");
  const [removing, setRemoving] = useState(false);
  const rows = useMemo(
    () => compareFields(baseline.fields, current),
    [baseline, current],
  );
  const groups = [...new Set(rows.map((row) => row.group))];
  const inGroup = rows.filter((row) => !group || row.group === group);
  const withStatus = (wanted: string) =>
    inGroup.filter((row) => wanted === "All" || row.status === wanted);
  const shown = withStatus(status);
  return (
    <article className="panel">
      <h2>Compare with the latest scan</h2>
      <div className="trustedActions">
        <select
          aria-label="Trusted session"
          value={baseline.at}
          onChange={(e) => select(Number(e.target.value))}
        >
          {sessions.map(({ at, note }) => (
            <option key={at} value={at}>
              {formatTime(at)} · {note}
            </option>
          ))}
        </select>
        <button
          onClick={() =>
            saveJson(`Atrium-comparison-${baseline.at}.json`, {
              saved: baseline,
              comparedAt: Date.now(),
              current,
              comparison: rows,
            })
          }
        >
          <Download />
          Export comparison
        </button>
        {removing ? (
          <>
            <button onClick={remove}>Confirm removal</button>
            <button onClick={() => setRemoving(false)}>Cancel</button>
          </>
        ) : (
          <button className="text" onClick={() => setRemoving(true)}>
            Remove session
          </button>
        )}
      </div>
      <p>
        {baseline.note} · Saved {formatTime(baseline.at)} with{" "}
        {baseline.profile} selected. The export includes your note, hardware and
        settings. Review it before you share it.
      </p>
      <div className="trustedActions">
        {statuses.map((name) => (
          <button
            key={name}
            aria-pressed={status === name}
            onClick={() => setStatus(name)}
          >
            {name} · {withStatus(name).length}
          </button>
        ))}
        <select
          aria-label="Comparison group"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="">All groups</option>
          {groups.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <p>
        A difference alone doesn’t prove it caused a problem. Unknown means one
        of the two scans had no reading.
      </p>
      {shown.length ? (
        <table>
          <thead>
            <tr>
              <th>Setting</th>
              <th>Saved</th>
              <th>Latest scan</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.label}
                  <small>
                    {row.group} · {row.status}
                  </small>
                </td>
                <td>{row.previous}</td>
                <td className={row.status === "Different" ? "accent" : ""}>
                  {row.current}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>
          {status === "Different"
            ? "Nothing differs from the saved session."
            : "Nothing to show here."}
        </p>
      )}
    </article>
  );
}
