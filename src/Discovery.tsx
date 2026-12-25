import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, FolderSearch } from "lucide-react";
import { useState } from "react";
import { NoticeText } from "./app/Notices";
import { describeProblem } from "./app/problems.mjs";
import type { Notice } from "./app/types";
import type { Atrium } from "./app/useAtrium";
import "./discovery.css";

type InstalledGame = {
  name: string;
  slug: string;
  install?: string;
  paths: { path: string; id: string }[];
  choice?: string;
};
type Library = { folders: string[]; games: InstalledGame[] };
type LibraryChange =
  { add: string } | { remove: number } | { slug: string; choice: string };

export function Discovery({ app }: { app: Atrium }) {
  const [library, setLibrary] = useState<Library>();
  const [folder, setFolder] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const busy = loading || app.busy;

  async function load(change?: LibraryChange) {
    setLoading(true);
    setNotice(undefined);
    try {
      setLibrary(await invoke<Library>("library", { ...change }));
      if (!change) return;
      setFolder("");
      await app.rescan();
      setNotice({ message: "Library updated. No game files were changed." });
    } catch (error) {
      setNotice(describeProblem(error, "library"));
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="discovery"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>
        <FolderSearch /> Library folders <ChevronDown />
      </summary>
      <p>
        Add a game or library folder if a scan misses a game. Atrium looks up to
        four levels deep and only reads these folders.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load({ add: folder });
        }}
      >
        <input
          aria-label="Library folder"
          placeholder="D:\Games"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          disabled={busy}
        />
        <button className="primary" disabled={busy || !folder.trim()}>
          Add folder
        </button>
      </form>
      <div role="status">
        {loading ? (
          <p>Scanning folders…</p>
        ) : (
          notice && <NoticeText notice={notice} />
        )}
      </div>
      {library?.folders.map((path, i) => (
        <div className="folderItem" key={path}>
          <code>{path}</code>
          <button disabled={busy} onClick={() => load({ remove: i })}>
            Forget folder
          </button>
        </div>
      ))}
      {library && (
        <>
          <h3>Installations and settings files</h3>
          <p>
            If a game has more than one settings file, choose the one for your
            account. A backup belongs to the file it came from, so it can block
            edits to another one.
          </p>
          {library.games.map((game) => (
            <GameFile
              key={game.slug}
              game={game}
              busy={busy}
              choose={(choice) => load({ slug: game.slug, choice })}
            />
          ))}
        </>
      )}
    </details>
  );
}

function GameFile({
  game,
  busy,
  choose,
}: {
  game: InstalledGame;
  busy: boolean;
  choose: (id: string) => void;
}) {
  const { name, install, paths, choice } = game;
  const missing = choice && !paths.some(({ id }) => id === choice);
  return (
    <section>
      <strong>{name}</strong>
      <small>{install || "Installation folder unknown"}</small>
      {paths.length > 1 || choice ? (
        <select
          disabled={busy}
          aria-label={name + " settings file"}
          value={choice || ""}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">
            {paths.length > 1
              ? "Choose a settings file"
              : "Use automatic detection"}
          </option>
          {missing && (
            <option disabled value={choice}>
              Selected file missing
            </option>
          )}
          {paths.map(({ id, path }) => (
            <option key={id} value={id}>
              {path}
            </option>
          ))}
        </select>
      ) : (
        <small>{paths[0]?.path || "No settings file found"}</small>
      )}
    </section>
  );
}
