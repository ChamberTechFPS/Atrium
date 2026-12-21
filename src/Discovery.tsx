import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderSearch, ChevronDown } from "lucide-react";
import "./discovery.css";

type Library = {
  folders: string[];
  games: {
    name: string;
    slug: string;
    install?: string;
    paths: { path: string; id: string }[];
    choice?: string;
  }[];
};
export function Discovery({ refresh }: { refresh: () => Promise<void> }) {
  const [data, set] = useState<Library>(),
    [path, type] = useState(""),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  async function update(args?: Record<string, unknown>) {
    if (busy) return;
    wait(true);
    say("");
    try {
      const value = await invoke<Library>("library", args ?? {});
      set(value);
      if (args) {
        type("");
        await refresh();
        say("Library updated. Game files were left untouched.");
      }
    } catch (e) {
      say(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details
      className="discovery"
      onToggle={(e) => {
        if (e.currentTarget.open) void update();
      }}
    >
      <summary>
        <FolderSearch /> Library folders <ChevronDown />
      </summary>
      <p>
        Paste a local game or library folder. Atrium looks up to four levels
        deep for supported games. Custom folders are read-only discovery hints.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void update({ add: path });
        }}
      >
        <input
          aria-label="Library folder"
          placeholder="D:\Games"
          value={path}
          onChange={(e) => type(e.target.value)}
          disabled={busy}
        />
        <button className="primary" disabled={busy || !path.trim()}>
          Add folder
        </button>
      </form>
      <p role="status">{busy ? "Scanning folders…" : message}</p>
      {data?.folders.map((f, i) => (
        <div className="folderItem" key={f}>
          <code>{f}</code>
          <button disabled={busy} onClick={() => update({ remove: i })}>
            Forget folder
          </button>
        </div>
      ))}
      {data && (
        <>
          <h3>Installations and settings files</h3>
          <p>
            Choose an account when more than one file exists. Existing Recovery
            backups stay tied to the original file and can block edits to a
            different account.
          </p>
          {data.games.map((g) => (
            <section key={g.slug}>
              <strong>{g.name}</strong>
              <small>{g.install || "Installation path unavailable"}</small>
              {g.paths.length > 1 || g.choice ? (
                <select
                  disabled={busy}
                  aria-label={g.name + " settings file"}
                  value={g.choice || ""}
                  onChange={(e) =>
                    update({ slug: g.slug, choice: e.target.value })
                  }
                >
                  <option value="">
                    {g.paths.length > 1
                      ? "Choose a settings file"
                      : "Use automatic detection"}
                  </option>
                  {g.choice && !g.paths.some((p) => p.id === g.choice) && (
                    <option disabled value={g.choice}>
                      Selected file missing
                    </option>
                  )}
                  {g.paths.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.path}
                    </option>
                  ))}
                </select>
              ) : (
                <small>{g.paths[0]?.path || "No editable file detected"}</small>
              )}
            </section>
          ))}
        </>
      )}
    </details>
  );
}
