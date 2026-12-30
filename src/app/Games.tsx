import { ArrowLeft, ArrowRight, Pin, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Discovery } from "../Discovery";
import "../playbook.css";
import { Explain } from "../Proof";
import { stillComing } from "../upcoming.mjs";
import { GameRow } from "./GameRow";
import {
  Answers,
  Inspector,
  OwnTests,
  Proof,
  SettingList,
  Shift,
  Transition,
  Workbench,
  type ListedSetting,
} from "./Inspector";
import { NoticeText } from "./Notices";
import { countChanges } from "./outcome.mjs";
import { PageHeader } from "./PageHeader";
import { describeProblem } from "./problems.mjs";
import { ProfileSelect } from "./ProfileSelect";
import { explainSetting, formatValue } from "./settingText";
import type { Game, Item } from "./types";
import type { Atrium } from "./useAtrium";

export function Games({ app, slug }: { app: Atrium; slug?: string }) {
  const game = app.games.find((g) => g.slug === slug);
  return game ? <GamePage app={app} game={game} /> : <GameList app={app} />;
}

function GameList({ app }: { app: Atrium }) {
  const installed = app.games.filter((game) => game.found);
  const others = app.games.filter((game) => !game.found);
  const coming = stillComing(app.games);
  const rows = (games: Game[]) => (
    <div className="gameShelf">
      {games.map((game) => (
        <GameRow key={game.slug} app={app} game={game} />
      ))}
    </div>
  );
  return (
    <>
      <PageHeader title="Games" />
      {installed.length > 0 && (
        <>
          <h2 className="shelfTitle">On this PC</h2>
          {rows(installed)}
        </>
      )}
      {others.length > 0 && (
        <>
          <h2 className="shelfTitle">Other supported games</h2>
          {rows(others)}
          <p>Missing a game? Launch it once, close it, then rescan.</p>
        </>
      )}
      {coming.length > 0 && (
        <>
          <h2 className="shelfTitle">Coming soon</h2>
          <ul className="gameShelf comingShelf" aria-label="Coming soon">
            {coming.map(({ slug, name }) => (
              <li key={slug} className="line">
                <strong>{name}</strong>
                <span className="soon">Coming soon</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Discovery app={app} />
    </>
  );
}

function GamePage({ app, game }: { app: Atrium; game: Game }) {
  const pinned = app.pinnedGames.includes(game.slug);
  return (
    <>
      <button
        className="text backLink"
        onClick={() => app.navigate({ page: "games" })}
      >
        <ArrowLeft />
        All games
      </button>
      <PageHeader title={game.name}>
        <select
          className="gameSelect"
          aria-label="Game"
          value={game.slug}
          onChange={(e) =>
            app.openGame(app.games.find((g) => g.slug === e.target.value)!)
          }
        >
          {app.games.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.name}
            </option>
          ))}
        </select>
        <button
          className="text"
          aria-pressed={pinned}
          onClick={() => app.togglePin(game)}
        >
          <Pin />
          {pinned ? "Unpin from Home" : "Pin to Home"}
        </button>
      </PageHeader>
      <GameContent app={app} game={game} />
    </>
  );
}

function GameContent({ app, game }: { app: Atrium; game: Game }) {
  if (game.manual.length) return <Checklist game={game} />;
  if (app.isRunning(game))
    return (
      <div className="nothing">
        <p>{game.name} is running.</p>
        <span>Close {game.name} and rescan to edit settings.</span>
      </div>
    );
  if (game.issue)
    return (
      <div className="notice">
        <NoticeText notice={describeProblem(game.issue, "game")} />
      </div>
    );
  if (!game.found)
    return (
      <div className="nothing">
        <p>Not on this PC yet.</p>
        <span>
          Atrium found no installation or settings file for this game. Launch
          it, save a video setting, close it, then rescan. If it lives in a
          custom library, add that folder in Games → Library folders.
        </span>
      </div>
    );
  return <GameSettings app={app} game={game} />;
}

/**
 * When a kind of setting helps and what it costs, by the name the game gives it. These describe
 * what the setting does; only a test on this PC says whether it made a difference.
 */
const tradeOffs: [name: RegExp, helps: string, costs: string][] = [
  [
    /v-sync/i,
    "When you want the shortest delay between your mouse and the screen.",
    "The picture can tear when you turn quickly. With G-SYNC, V-Sync on together with Reflex avoids that for slightly more delay.",
  ],
  [
    /reflex/i,
    "On NVIDIA cards, most when the graphics card is working at its limit.",
    "Boost can use more power and cost a little frame rate.",
  ],
  [
    /frame rate limit/i,
    "When your FPS jumps around above your screen’s refresh rate.",
    "Any FPS above the limit.",
  ],
  [
    /rendering mode/i,
    "When the graphics card holds the game back.",
    "Simpler lighting, shadows and materials than the DirectX modes.",
  ],
  [
    /graphics api/i,
    "Together with Performance mode.",
    "The first matches after a change can stutter while the game prepares its shaders.",
  ],
  [
    /display mode/i,
    "When you play on one screen and rarely switch windows.",
    "Switching to another window takes longer.",
  ],
  [
    /ray tracing/i,
    "On any graphics card, unless you play for the visuals.",
    "Less realistic light and reflections.",
  ],
  [
    /^(render |3d |dynamic )?resolution$|super resolution/i,
    "When distant players have to stay sharp.",
    "A sharper picture is more work for the graphics card.",
  ],
  [
    /refresh rate/i,
    "On any screen that runs above 60 Hz.",
    "Nothing, as long as your screen supports it.",
  ],
  [
    /worker threads/i,
    "On CPUs with many cores.",
    "The best value differs from CPU to CPU, so it’s worth a test.",
  ],
  [
    /keep these settings|quality preset/i,
    "Whenever you use your own graphics settings.",
    "The game stops choosing a preset for your hardware.",
  ],
  [
    /view distance|player contrast|global shadow/i,
    "When seeing players early matters more than a few frames.",
    "It can cost some FPS.",
  ],
  [
    /texture filter/i,
    "When your graphics card can’t keep up with your screen.",
    "Floors and walls look blurrier at an angle and in the distance.",
  ],
  [
    /texture streaming/i,
    "When the game hitches while it loads textures.",
    "Some textures stay less detailed.",
  ],
  [
    /texture/i,
    "When your graphics card is short on video memory.",
    "Surfaces look blurrier up close.",
  ],
  [
    /anti-aliasing/i,
    "When you want players to stand out clearly at a distance.",
    "Edges look rougher than in the heavier modes.",
  ],
  [
    /blur|depth of field|vignette|bloom|flares|distortion|post processing|clarity/i,
    "When you follow fast movement.",
    "The picture looks plainer.",
  ],
  [
    /multithreaded/i,
    "When your CPU holds the game back.",
    "Nothing you would see on screen.",
  ],
  [
    /./,
    "When your graphics card can’t keep up with your screen.",
    "The game looks a little plainer.",
  ],
];
function tradeOffOf(name: string) {
  const [, helps, costs] = tradeOffs.find(([kind]) => kind.test(name))!;
  return { helps, costs };
}

/** For games whose settings Atrium can't edit: the same view, but the player makes the change. */
function Checklist({ game }: { game: Game }) {
  const [selected, select] = useState(game.manual[0].label);
  const step = game.manual.find(({ label }) => label === selected)!;
  const key = game.slug + "/" + step.label;
  return (
    <>
      <p className="quietNote">
        <strong>In-game checklist</strong>{" "}
        {!game.found && "Atrium didn’t find this game on this PC. "}
        Set these options inside {game.name}. Atrium leaves its files untouched.
      </p>
      <Workbench
        inspector={
          <Inspector key={key} name={step.label} context={game.name}>
            <Transition now={step.value} caption={"Set this in " + game.name} />
            <Answers changes={step.why} {...tradeOffOf(step.label)} />
            <Proof setting={{ key }} />
          </Inspector>
        }
      >
        <SettingList
          label={game.name + " checklist"}
          selected={selected}
          select={select}
          items={game.manual.map(({ label, value }) => ({
            key: label,
            name: label,
            state: value,
            tone: "plan",
          }))}
        />
      </Workbench>
    </>
  );
}

function GameSettings({ app, game }: { app: Atrium; game: Game }) {
  const [pendingOnly, setPendingOnly] = useState(false);
  const [selected, select] = useState<string>();
  const items = app.planFor(game);
  const pending = items.filter((item) => item.ready).length;
  // The setting in the panel stays listed, also when a new choice means it’s no longer pending.
  const shown = pendingOnly
    ? items.filter((item) => item.ready || item.key === selected)
    : items;
  const inspected =
    shown.find(({ key }) => key === selected) ??
    shown.find(({ ready }) => ready) ??
    shown[0];
  function togglePending() {
    if (!pendingOnly && !items.find(({ key }) => key === selected)?.ready)
      select(undefined);
    setPendingOnly(!pendingOnly);
  }
  return (
    <section className="pc">
      <div className="pcBar">
        <ProfileSelect app={app} />
        {(pending < items.length || pendingOnly) && (
          <button
            className="text"
            aria-pressed={pendingOnly}
            onClick={togglePending}
          >
            {pendingOnly ? "Show all settings" : "Show pending only"}
          </button>
        )}
        <Explain
          className="barHelp"
          tip="Automatic follows your profile’s recommendation. A custom value stays across compatible updates. Keep current leaves a setting alone. Nothing changes on your PC until you confirm."
        >
          How choices work
        </Explain>
        <button
          className="primary"
          disabled={!pending || app.busy}
          onClick={() =>
            app.open({ kind: "review", scope: { game: game.slug } })
          }
        >
          {pending ? "Review " + countChanges(pending) : "No pending changes"}
          {pending > 0 && <ArrowRight aria-hidden="true" />}
        </button>
      </div>
      {!inspected ? (
        <div className="nothing">
          <p>Nothing pending.</p>
          <span>
            Show all settings to see the ones you keep or already use.
          </span>
        </div>
      ) : (
        <Workbench
          inspector={
            <GameInspector
              key={inspected.key}
              app={app}
              game={game}
              item={inspected}
              setMode={(mode) => {
                select(inspected.key);
                app.setMode(inspected.key, mode);
              }}
            />
          }
        >
          <SettingList
            label={game.name + " settings"}
            selected={inspected.key}
            select={select}
            items={shown.map((item) => ({
              key: item.key,
              name: item.name,
              ...rowState(item),
            }))}
          />
        </Workbench>
      )}
    </section>
  );
}

function rowState(item: Item): Pick<ListedSetting, "state" | "tone"> {
  if (item.ready && item.reset)
    return {
      state: (
        <>
          <RotateCcw aria-hidden="true" /> Changed back
        </>
      ),
      tone: "warn",
    };
  if (item.ready)
    return {
      state: (
        <Shift
          from={formatValue(item, item.now)}
          to={formatValue(item, item.value)}
        />
      ),
      tone: "plan",
    };
  if (item.mode === "protect") return { state: "Kept" };
  return { state: item.reason };
}

function GameInspector({
  app,
  game,
  item,
  setMode,
}: {
  app: Atrium;
  game: Game;
  item: Item;
  setMode: (mode: string) => void;
}) {
  // Settings from another source only accept the recommended value.
  const choices = Object.entries(item.values).filter(
    ([value]) => !item.source || value === item.want,
  );
  const listed =
    item.mode === "auto" ||
    item.mode === "protect" ||
    choices.some(([value]) => value === item.mode);
  const blocked = !item.supported || item.reason === "Incompatible choice";
  const recommended = item.value === item.want;
  return (
    <Inspector name={item.name} context={game.name}>
      {item.ready ? (
        <Transition
          now={formatValue(item, item.now)}
          after={formatValue(item, item.value)}
          caption="After you apply"
        />
      ) : (
        <Transition
          now={item.supported ? formatValue(item, item.now) : "Unavailable"}
          caption={
            !item.supported
              ? "On this PC"
              : item.reason === "Incompatible choice"
                ? "Now"
                : item.mode === "protect"
                  ? "Kept as it is"
                  : recommended
                    ? item.reason
                    : "Your choice"
          }
        />
      )}
      {blocked && <p className="standing">{explainSetting(item)}</p>}
      {item.ready && item.reset && (
        <p className="standing warn">
          <RotateCcw aria-hidden="true" />
          Changed back. Something changed it after Atrium applied it.
        </p>
      )}
      <div className="control">
        <select
          aria-label={item.name}
          value={item.mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="auto">Automatic</option>
          <option value="protect">Keep current</option>
          {choices.map(([value, name]) => (
            <option key={value} value={value}>
              Custom · {name}
            </option>
          ))}
          {!listed && <option value={item.mode}>Unavailable</option>}
        </select>
        <p>
          {item.want && (
            <>
              Atrium recommends {formatValue(item, item.want)}.
              <br />
            </>
          )}
          Only {game.name} changes.
        </p>
      </div>
      <Answers
        changes={blocked || !recommended ? item.why : explainSetting(item)}
        {...(recommended ? tradeOffOf(item.name) : {})}
      />
      <Proof setting={{ key: item.key }} />
      <OwnTests app={app} settingKey={item.key} invite={item.supported} />
    </Inspector>
  );
}
