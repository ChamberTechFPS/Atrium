import { ArrowRight, Search, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { searchDestinations } from "./navigation.mjs";
import { windowsCatalog } from "./settingText";
import type { Atrium } from "./useAtrium";

type Hit = { name: string; hint: string; open: () => void };

function findHits(app: Atrium, term: string): Hit[] {
  const matches = (name?: string) => name?.toLowerCase().includes(term);
  const searchWindows = (search: string) => () =>
    app.navigate({ page: "windows", search });
  return [
    ...searchDestinations(term).map(({ destination, alias }) => ({
      name: destination.name,
      hint:
        alias ??
        destination.parent ??
        ("page" in destination.open ? "Page" : ""),
      open: () => app.open(destination.open),
    })),
    ...app.games
      .filter((game) => matches(game.name))
      .map((game) => ({
        name: game.name,
        hint: "Game",
        open: () => app.openGame(game),
      })),
    ...Object.values(windowsCatalog)
      .filter((setting) => matches(setting.name))
      .map((setting) => ({
        name: setting.name!,
        hint: setting.category!,
        open: searchWindows(setting.name!),
      })),
  ].slice(0, 7);
}

/** Ctrl+K search over every page, game and Windows setting. */
export function Finder({ app }: { app: Atrium }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key.toLowerCase() !== "k") return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  const term = text.trim().toLowerCase();
  const hits: Hit[] = term
    ? [
        ...findHits(app, term),
        {
          name: `Search Windows settings for “${text.trim()}”`,
          hint: "",
          open: () => app.navigate({ page: "windows", search: text.trim() }),
        },
      ]
    : [];
  function search(next: string) {
    setText(next);
    setActive(0);
  }
  function choose(hit: Hit) {
    search("");
    input.current?.blur();
    hit.open();
  }
  function handleKey(e: ReactKeyboardEvent) {
    if (e.key === "Escape") search("");
    if (!hits.length) return;
    if (e.key === "Enter") {
      // Otherwise the same key press reaches the Close button of a dialog that opens.
      e.preventDefault();
      choose(hits[active]);
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      setActive((active + step + hits.length) % hits.length);
    }
  }
  return (
    <div
      className="finder"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) search("");
      }}
    >
      <Search />
      <input
        ref={input}
        role="combobox"
        aria-label="Search Atrium"
        aria-autocomplete="list"
        aria-expanded={hits.length > 0}
        aria-controls={id}
        aria-activedescendant={hits.length ? id + active : undefined}
        placeholder="Search settings, games and tools"
        value={text}
        onChange={(e) => search(e.target.value)}
        onKeyDown={handleKey}
      />
      {text ? (
        <button aria-label="Clear search" onClick={() => search("")}>
          <X />
        </button>
      ) : (
        <kbd>Ctrl K</kbd>
      )}
      <div
        id={id}
        role="listbox"
        aria-label="Search results"
        className="hits"
        hidden={!hits.length}
      >
        {hits.map((hit, i) => (
          <button
            key={i}
            id={id + i}
            role="option"
            aria-selected={i === active}
            tabIndex={-1}
            onPointerMove={() => setActive(i)}
            onClick={() => choose(hit)}
          >
            {hit.name}
            {hit.hint ? <small>{hit.hint}</small> : <ArrowRight />}
          </button>
        ))}
      </div>
    </div>
  );
}
