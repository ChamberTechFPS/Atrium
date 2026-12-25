import { ChevronRight } from "lucide-react";
import type { Game } from "./types";
import type { Atrium } from "./useAtrium";

const initials: Record<string, string> = {
  "call-of-duty": "CoD",
  cs2: "CS2",
  fortnite: "FN",
  "rocket-league": "RL",
  valorant: "V",
};

export function GameRow({ app, game }: { app: Atrium; game: Game }) {
  return (
    <button className="line game" onClick={() => app.openGame(game)}>
      <i className={game.slug} aria-hidden="true">
        {initials[game.slug] ?? game.name.slice(0, 2)}
      </i>
      <strong>{game.name}</strong>
      <small className={game.found ? "good" : ""}>{app.gameStatus(game)}</small>
      <ChevronRight />
    </button>
  );
}
