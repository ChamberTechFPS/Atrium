import { useState } from "react";
import type { Data } from "./main";
import { observe, compareFields } from "./trusted-model.mjs";
import { Bookmark, RefreshCw, Download } from "lucide-react";
import "./trusted.css";

type RecordEntry = {
  at: number;
  note: string;
  profile: string;
  fields: ReturnType<typeof observe>;
};
const key = "atrium.trusted.1";
const stamp = (at: number) => new Date(at).toLocaleString();
function read(): RecordEntry[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (
      Array.isArray(entries) &&
      entries.every(
        (e) =>
          Number.isFinite(e?.at) &&
          typeof e.note === "string" &&
          Array.isArray(e.fields),
      )
    )
      return entries;
  } catch {}
  return [];
}
export function lastTrusted(): string {
  const latest = read()[0];
  return latest ? stamp(latest.at) : "";
}

export function Trusted({
  data,
  profile,
  scheme,
  refresh,
}: {
  data: Data;
  profile: string;
  scheme: string;
  refresh: () => Promise<void>;
}) {
  const [entries, setEntries] = useState(read);
  const [note, setNote] = useState(""),
    [selected, select] = useState(0),
    [msg, say] = useState("");
  const [filter, limit] = useState("Different"),
    [group, scope] = useState("");
  const [busy, wait] = useState(false),
    [removing, ask] = useState(false);
  const current = observe(data, scheme),
    baseline = entries.find((e) => e.at === selected) ?? entries[0];
  const rows = compareFields(baseline?.fields ?? [], current);
  const groups = [...new Set(rows.map((r) => r.group))];
  const matches = rows.filter(
    (r) => (!group || r.group === group) && (!filter || r.status === filter),
  );
  function choose(at: number) {
    select(at);
    ask(false);
    scope("");
    limit("Different");
    say("");
  }
  function update(next: RecordEntry[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      say(
        "Local storage is full or unavailable. Export a record before freeing space.",
      );
      return;
    }
    setEntries(next);
    choose(0);
    say(
      next.length > entries.length
        ? "Trusted session saved locally."
        : "Session removed.",
    );
    window.dispatchEvent(new Event("atrium-trusted"));
  }
  async function scan() {
    wait(true);
    say("");
    try {
      await refresh();
      say("Scan updated.");
    } catch (e) {
      say("Could not refresh. " + String(e));
    } finally {
      wait(false);
    }
  }
  function download() {
    const content = {
      saved: baseline,
      comparedAt: Date.now(),
      current,
      comparison: rows,
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(content, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "Atrium-comparison-" + baseline.at + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <section className="trusted">
      <article className="panel">
        <h2>My last good match</h2>
        <p>
          Save the latest scan when your game feels right. Rescan first if
          anything changed. This local snapshot records actual settings
          independently of the profile and Recovery. It cannot restore your PC.
        </p>
        <div className="trustedActions">
          <input
            aria-label="Session note"
            placeholder="Game, scene or note (optional)"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button disabled={busy} onClick={scan}>
            <RefreshCw />
            Rescan now
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              update([
                {
                  at: Date.now(),
                  note: note.trim() || "Good match",
                  profile,
                  fields: current,
                },
                ...entries,
              ]);
              setNote("");
            }}
          >
            <Bookmark />
            Save trusted session
          </button>
        </div>
        <div role="status">{msg}</div>
      </article>
      {baseline && (
        <article className="panel">
          <h2>Compare with the latest scan</h2>
          <div className="trustedActions">
            <select
              aria-label="Trusted session"
              value={baseline.at}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {entries.map((e) => (
                <option key={e.at} value={e.at}>
                  {stamp(e.at)} · {e.note}
                </option>
              ))}
            </select>
            <button onClick={download}>
              <Download />
              Export comparison
            </button>
            {removing ? (
              <>
                <button
                  onClick={() =>
                    update(entries.filter((e) => e.at !== baseline.at))
                  }
                >
                  Confirm removal
                </button>
                <button onClick={() => ask(false)}>Cancel</button>
              </>
            ) : (
              <button className="text" onClick={() => ask(true)}>
                Remove session
              </button>
            )}
          </div>
          <p>
            {baseline.note} · Saved {stamp(baseline.at)} with {baseline.profile}{" "}
            selected. The export includes your note, hardware and settings.
            Review it before sharing.
          </p>
          <div className="trustedActions">
            {["Different", "Unknown", "Same", ""].map((f) => (
              <button
                aria-pressed={filter === f}
                key={f}
                onClick={() => limit(f)}
              >
                {f || "All"} ·{" "}
                {
                  rows.filter(
                    (r) =>
                      (!group || r.group === group) && (!f || r.status === f),
                  ).length
                }
              </button>
            ))}
            <select
              aria-label="Comparison group"
              value={group}
              onChange={(e) => scope(e.target.value)}
            >
              <option value="">All groups</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
          <p>
            Differences alone cannot identify the cause of a performance change.
            Unknown means at least one scan lacked a reading.
          </p>
          {matches.length ? (
            <table>
              <thead>
                <tr>
                  <th>Setting</th>
                  <th>Saved</th>
                  <th>Latest scan</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.label}
                      <small>
                        {r.group} · {r.status}
                      </small>
                    </td>
                    <td>{r.previous}</td>
                    <td className={r.status === "Different" ? "accent" : ""}>
                      {r.current}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No {filter.toLowerCase()} values in this selection.</p>
          )}
        </article>
      )}
    </section>
  );
}
