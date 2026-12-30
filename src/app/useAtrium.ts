import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  parseProfile,
  picks,
  plan,
  protectedBy,
  readProtections,
} from "../model.mjs";
import { currentHardware } from "../checkup-model.mjs";
import { appNames } from "../playbook.mjs";
import type { SetupResult } from "../Setup";
import { findDestination } from "./navigation.mjs";
import { applyOutcome, countChanges, undoOutcome } from "./outcome.mjs";
import {
  describeIssue,
  describeProblem,
  errorText,
  ReadableError,
} from "./problems.mjs";
import { awaitingRestart, leftWaiting } from "./restart.mjs";
import { countSettings, windowsCatalog } from "./settingText";
import { stored } from "./storage.mjs";
import type {
  Data,
  Dialog,
  Game,
  Item,
  Notice,
  Outcome,
  Profile,
  Route,
  Rules,
  Scope,
  UndoTarget,
  Update,
} from "./types";
import { useAwakeSession, useFacts, useInventory } from "./useBackend";
import { useProfiles } from "./useProfiles";
import { useUpdates } from "./useUpdates";
import { usePolling, useWindowInFront } from "./useWindowActivity";

type Action = Parameters<typeof describeProblem>[1];
export type Atrium = ReturnType<typeof useAtrium>;

const native = isTauri();
const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);
const readBytes = async (file: File) =>
  Array.from(new Uint8Array(await file.arrayBuffer()));

/** State that is saved every time it changes. */
function useStored<T>(entry: { read: () => T; write: (value: T) => boolean }) {
  const [value, setValue] = useState(entry.read);
  function update(next: T) {
    setValue(next);
    entry.write(next);
  }
  return [value, update] as const;
}

/** The app's state and everything its pages can do with it. */
export function useAtrium() {
  const [data, setData] = useState<Data>();
  const [scans, setScans] = useState(0);
  const [scannedAt, setScannedAt] = useState("");
  const [running, setRunning] = useState<string[]>([]);
  const [setup, setSetup] = useState<"first" | "again" | null>(
    stored.setupComplete.read() ? null : "first",
  );
  const [route, setRoute] = useState<Route>({ page: "home" });
  // Counts page openings. Pages use it as a key, so opening one always starts it fresh.
  const [visit, setVisit] = useState(0);
  const [dialog, setDialog] = useState<Dialog>();
  const [notice, setNotice] = useState<Notice>();
  // What a scan had to say about the engine itself. It stays until someone dismisses it.
  const [scanNotice, setScanNotice] = useState<Notice>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [progress, setProgress] = useState<{ title: string; detail: string }>();
  const [busy, setBusy] = useState(false);
  const [remindLater, setRemindLater] = useState(false);
  const [practice, setPractice] = useState<{ game?: string; done: string[] }>({
    done: [],
  });
  // Where someone left the Playbook questions. A new launch starts at the first one again.
  const [playbookStep, setPlaybookStep] = useState(0);
  const [protections, setProtections] = useState<string[]>(readProtections);
  const [selectedGame, setSelectedGame] = useStored(stored.selectedGame);
  const [pinnedGames, setPinnedGames] = useStored(stored.pinnedGames);
  const [detectGames, setDetectGames] = useStored(stored.detectGames);
  const [restartLeft, setRestartLeft] = useStored(stored.restartLeft);
  const profiles = useProfiles(data?.hw, () =>
    setNotice({
      message:
        "Atrium couldn’t save your profiles because its local storage is full. Export a profile to keep it.",
    }),
  );
  const {
    inventory,
    failed: inventoryFailed,
    refresh: refreshInventory,
  } = useInventory(scans);
  // The main screen as the first light read after a scan found it.
  const scannedScreen = useRef<string>(undefined);
  const { facts, read: readFacts } = useFacts(!!data && !busy, (found) => {
    setData((old) => {
      const hw = old && currentHardware(old.hw, found);
      return hw === old?.hw ? old : { ...old!, hw: hw! };
    });
    refreshInventory(found);
    // Game values follow the main screen, so another one needs a new scan.
    const { width, height, maxRefresh } = found.display ?? {};
    const shown = [width, height, maxRefresh].join();
    scannedScreen.current ??= shown;
    if (scannedScreen.current !== shown) void exclusively(scan).catch(() => {});
  });
  const session = useAwakeSession(!!data);
  const inFront = useWindowInFront();
  const updates = useUpdates(native && !!data && !setup);

  const { rules } = profiles.active;
  const windows = useMemo<Item[]>(
    () =>
      plan(
        (data?.windows ?? []).map((row) => ({
          ...row,
          ...windowsCatalog[row.id],
          issue: row.supported ? undefined : describeIssue(row.issue),
        })),
        rules,
        "windows",
        protections,
      ),
    [data, rules, protections],
  );
  const gamePlans = useMemo(
    () =>
      new Map<string, Item[]>(
        data?.games.map((game) => [
          game.slug,
          plan(game.rows, rules, game.slug, protections),
        ]),
      ),
    [data, rules, protections],
  );

  const games = data?.games ?? [];
  const game =
    games.find((g) => g.slug === selectedGame) ??
    games.find((g) => g.found) ??
    games[0];
  const isRunning = (g: Game) => running.includes(g.slug);
  const canEdit = (g: Game) => !isRunning(g) && !g.issue && !g.manual.length;
  const planFor = (g: Game) => gamePlans.get(g.slug) ?? [];

  /** What an apply would change now. */
  function pendingItems(scope: Scope, resetsOnly = false): Item[] {
    const target =
      scope !== "windows" && games.find((g) => g.slug === scope.game);
    const items =
      scope === "windows"
        ? windows
        : target && canEdit(target)
          ? planFor(target)
          : [];
    return items.filter((r) => r.ready && (!resetsOnly || r.reset));
  }
  const windowsResets = pendingItems("windows", true).length;
  const gameResets = games
    .filter((g) => g.found)
    .map((g) => ({
      game: g,
      count: pendingItems({ game: g.slug }, true).length,
    }))
    .filter(({ count }) => count > 0);

  function gameStatus(g: Game) {
    if (isRunning(g)) return "Running";
    if (!g.found) return "Not detected";
    if (g.manual.length) return "Manual guide";
    if (g.issue) return "Review needed";
    const pending = planFor(g).filter((r) => r.ready);
    const resets = pending.filter((r) => r.reset).length;
    if (resets) return countSettings(resets) + " changed back";
    if (pending.length) return countChanges(pending.length) + " to review";
    return "No pending changes";
  }

  function navigate(next: Route) {
    setNotice(undefined);
    setOutcome(undefined);
    setRoute(next);
    setVisit((count) => count + 1);
    window.scrollTo(0, 0);
  }
  const open = (target: Route | Dialog) =>
    "page" in target ? navigate(target) : setDialog(target);
  /** Opens a page, topic, older name or Windows setting that another page refers to by name. */
  function openNamed(target: string) {
    const destination = findDestination(target);
    if (destination) open(destination.open);
    else
      navigate({
        page: "windows",
        search: windowsCatalog[target]?.name ?? target,
      });
  }
  function openGame(g: Game) {
    setSelectedGame(g.slug);
    navigate({ page: "games", game: g.slug });
  }

  async function scan(): Promise<Data> {
    if (!native)
      throw new ReadableError({
        message:
          "Open Atrium.exe to scan your PC. This browser has no access to Windows settings.",
      });
    const result = await invoke<Data>("scan");
    scannedScreen.current = undefined;
    // Always a new object, so everything derived from the scan is worked out again.
    setData({ ...result });
    setScans((count) => count + 1);
    if (result.notice) setScanNotice({ message: result.notice });
    setRemindLater(false);
    setScannedAt(
      new Date().toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
    );
    setRunning(result.games.filter((g) => g.running).map((g) => g.slug));
    return result;
  }

  // A scan during an apply would show half-written values, so jobs never overlap.
  const jobRunning = useRef(false);
  async function exclusively<T>(job: () => Promise<T>): Promise<T> {
    if (jobRunning.current)
      throw new ReadableError({
        message: "Atrium is still working. Try again when it finishes.",
      });
    jobRunning.current = true;
    setBusy(true);
    try {
      return await job();
    } finally {
      jobRunning.current = false;
      setBusy(false);
      setProgress(undefined);
    }
  }
  /** Runs a job and shows its failure as a notice. */
  async function run(action: Action, job: () => Promise<unknown>) {
    if (jobRunning.current) return;
    setNotice(undefined);
    setOutcome(undefined);
    await exclusively(job).catch((error) =>
      setNotice(describeProblem(error, action)),
    );
  }
  const setupOpen = useRef(false);
  useEffect(() => {
    setupOpen.current = !!setup;
  }, [setup]);
  /** Rescans for a page that shows failures itself. Rejects with text that is safe to print. */
  async function rescan() {
    try {
      await exclusively(scan);
    } catch (error) {
      const problem = describeProblem(error, "scan");
      // Setup can be left through the logo while it scans, and then it can't show this any more.
      if (setup && !setupOpen.current) setNotice(problem);
      throw new ReadableError(problem);
    }
  }
  const rescanWithNotice = () =>
    run("scan", async () => {
      await scan();
      setNotice({ message: "Scan complete." });
    });

  async function apply(scope: Scope, items: Item[]) {
    if (!data || !items.length || jobRunning.current) return;
    setDialog(undefined);
    const forWindows = scope === "windows";
    const current = readProtections();
    if (forWindows && items.some((r) => protectedBy(r.id, current).length)) {
      setProtections(current);
      setNotice({
        message: "A protected feature changed. Review the updated plan.",
      });
      return;
    }
    const lastSession = data.history[0]?.at;
    await run("apply", async () => {
      setProgress({
        title: "Applying " + countChanges(items.length),
        detail: items.some((r) => r.admin)
          ? "Approve the Windows permission prompt. Atrium then reads every value back."
          : "Atrium reads every value back to check it.",
      });
      let warnings: string[] = [];
      let failure: unknown;
      try {
        warnings = await invoke<string[]>("apply", {
          slug: forWindows ? "" : scope.game,
          windows: forWindows ? picks(items) : [],
          game: forWindows ? [] : picks(items),
          version: data.version,
        });
      } catch (error) {
        failure = error ?? "";
        warnings = [errorText(error)];
      }
      // Rescan after a failure too. Some values may have been written before it.
      const fresh = await scan().catch((error) => {
        throw failure ?? error;
      });
      const newest = fresh.history[0];
      const session = newest?.at === lastSession ? undefined : newest;
      if (failure !== undefined && !session) throw failure;
      // Someone who already uses Atrium doesn't need the first-run welcome again.
      if (session) {
        stored.setupComplete.write(true);
        stored.startTipDone.write(true);
      }
      setOutcome(applyOutcome({ items, session, warnings }));
    });
  }

  /** The settings and games an undo puts back. */
  function undoSubjects(target: UndoTarget) {
    const lastSession = data?.history[0]?.changes.map((change) => change.id);
    const ids =
      typeof target === "object"
        ? "restore" in target
          ? target.restore
          : [target.setting]
        : ((target === "originals" ? data?.original : lastSession) ?? []);
    return ids.map((id) => {
      const setting = windowsCatalog[id];
      if (setting) return { name: setting.name!, when: setting.when };
      const [slug, ...key] = id.split("/");
      const saved = games.find((g) => g.slug === slug);
      const row = saved?.rows.find((r) => r.id === key.join("/"));
      return {
        name: row?.name ?? (saved?.name ?? "Game") + " settings",
        when: undefined,
      };
    });
  }
  /** Keeps the restart reminder for what the history no longer lists. */
  function rememberRestart(fresh: Data) {
    if (!data) return;
    const added = leftWaiting(data, fresh);
    const { bootedAt } = fresh.hw;
    const old = restartLeft.filter(
      ({ id, at }) =>
        at > (bootedAt ?? 0) && !added.some((other) => other.id === id),
    );
    setRestartLeft([...added, ...old]);
  }
  async function undo(target: UndoTarget) {
    const restored = undoSubjects(target);
    setDialog(undefined);
    await run("undo", async () => {
      setProgress({
        title: "Restoring previous settings",
        detail:
          "Windows may ask for permission to restore settings that affect all users.",
      });
      let notes: string[] | null;
      try {
        notes = await invoke<string[] | null>("undo", {
          original: target === "originals",
          only:
            typeof target === "object" && "setting" in target
              ? target.setting
              : null,
          settings:
            typeof target === "object" && "restore" in target
              ? target.restore
              : null,
        });
      } catch (error) {
        // An undo can stop partway, so show what is set now next to the reason.
        await scan().then(rememberRestart, () => {});
        throw error;
      }
      rememberRestart(await scan());
      setOutcome(undoOutcome({ restored, notes }));
    });
  }
  /** What to call a changed setting or game. A newer or older version may not know it. */
  const changeName = (id: string) =>
    windowsCatalog[id]?.name ?? games.find((g) => g.slug === id)?.name ?? id;
  /** Takes a change that can't be undone out of the history. Nothing on the PC changes. */
  async function forget(id: string) {
    const name = changeName(id);
    setDialog(undefined);
    await run("forget", async () => {
      await invoke("forget", { id });
      rememberRestart(await scan());
      setNotice({
        message: `Atrium forgot its change to ${name}. The setting stays as it is now.`,
      });
    });
  }

  function setMode(key: string, mode: string) {
    const copy = profiles.setMode(key, mode);
    if (copy)
      setNotice({
        message: `Saved your changes to ${copy}. The Esports preset stays available.`,
      });
  }
  function addProfile(profile: Profile) {
    const name = profiles.add(profile);
    setDialog(undefined);
    setNotice({
      message: `${name} is now the active profile. Nothing changes on this PC until you review and apply it.`,
    });
  }
  /**
   * Opens the review of a profile file. Returns what is wrong with a file it can't read, so the
   * dialog that asked can show it. It touches nothing on the PC, so it also works during a job.
   */
  async function readProfile(file: File): Promise<Notice | undefined> {
    try {
      if (file.size > 100_000)
        throw new ReadableError({
          message:
            "That file is too large to be an Atrium profile. Choose one exported from Atrium.",
        });
      const profile = parseProfile(JSON.parse(await file.text()));
      setDialog({ kind: "import", profile });
    } catch (error) {
      return describeProblem(error, "profile");
    }
  }
  const installCatalog = (files: File[]) =>
    run("catalog", async () => {
      const content = files.find((file) => file.name.endsWith(".json"));
      const signature = files.find((file) => file.name.endsWith(".sig"));
      if (
        !content ||
        !signature ||
        content.size > 1_900_000 ||
        signature.size !== 512
      )
        throw new ReadableError({
          message: "Choose catalog.json and its matching .sig file together.",
        });
      const message = await invoke<string>("install", {
        content: await readBytes(content),
        signature: await readBytes(signature),
      });
      await scan();
      setNotice({ message });
    });

  /** Looks for a newer Atrium and newer game settings, and says what it found. */
  const checkForUpdates = () =>
    run("updateCheck", async () => {
      const [offer, games] = await Promise.allSettled([
        updates.check(),
        invoke<{ version: number; updated: boolean }>("update_games"),
      ]);
      const gamesUpdated = games.status === "fulfilled" && games.value.updated;
      if (gamesUpdated) await scan();
      const failure = [offer, games].find((r) => r.status === "rejected");
      const news = gamesUpdated
        ? "Your game settings were updated. Review them on the Games page."
        : "";
      if (failure) {
        const problem = describeProblem(failure.reason, "updateCheck");
        setNotice({
          ...problem,
          message: [news, problem.message].filter(Boolean).join(" "),
        });
      } else if (offer.status === "fulfilled" && offer.value)
        setNotice(news ? { message: news } : undefined);
      else
        setNotice({
          message:
            news || "You have the newest Atrium and the newest game settings.",
        });
    });
  const installUpdate = (update: Update) =>
    run("update", async () => {
      const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);
      const show = (received: number) =>
        setProgress({
          title: "Updating to Atrium " + update.version,
          detail: `Downloaded ${megabytes(received)} of ${megabytes(update.size)} MB. Atrium then closes, installs the update and opens again.`,
        });
      show(0);
      const progress = new Channel<number>();
      progress.onmessage = show;
      await invoke("install_update", { progress });
    });

  const openSettings = (page: string) =>
    invoke("open_settings", { page }).catch((error) =>
      setNotice(describeProblem(error, "settingsPage")),
    );
  async function removeApps(ids: string[]) {
    setDialog(undefined);
    // Progress and results appear at the top of the page.
    window.scrollTo(0, 0);
    await run("remove", async () => {
      setProgress({
        title: `Removing ${ids.length === 1 ? appNames[ids[0]] : ids.length + " apps"}`,
        detail: "Windows removes them from your account. This takes a moment.",
      });
      const results = await invoke<
        { id: string; removed: boolean; detail: string | null }[]
      >("remove_apps", { ids });
      const gone = results.filter((r) => r.removed).map((r) => appNames[r.id]);
      if (gone.length) stored.setupComplete.write(true);
      const kept = results.flatMap((r) => (r.removed ? [] : (r.detail ?? "")));
      setNotice({
        message: [gone.length && `Removed ${gone.join(", ")}.`, ...kept]
          .filter(Boolean)
          .join(" "),
      });
    });
  }
  function installBrowser(id: string, name: string) {
    window.scrollTo(0, 0);
    return run("browser", async () => {
      setProgress({
        title: "Installing " + name,
        detail:
          "Windows downloads it from its maker. It may ask for permission.",
      });
      await invoke("install_browser", { id });
      stored.setupComplete.write(true);
      setNotice({ message: name + " is installed." });
    });
  }
  /** Saves the Playbook answers as a profile and opens the review of what it would change. */
  function reviewPlaybook(rules: Rules) {
    profiles.savePlaybook(rules);
    stored.setupComplete.write(true);
    setDialog({ kind: "review", scope: "windows" });
  }

  function startSetup() {
    if (jobRunning.current) return;
    setDialog(undefined);
    setSetup("again");
    window.scrollTo(0, 0);
  }
  function finishSetup(result: SetupResult) {
    profiles.saveSetup(result);
    setDetectGames(result.detect);
    stored.setupAnswers.write(result.answers);
    stored.setupComplete.write(true);
    setSetup(null);
    navigate({ page: result.review ? "windows" : "home" });
    if (result.review) setDialog({ kind: "review", scope: "windows" });
  }
  function goHome() {
    setSetup(null);
    // Before the first scan there is no Home yet, only the scan's progress or its problem.
    if (data) navigate({ page: "home" });
  }

  useEffect(() => {
    if (!setup && !data) void run("scan", scan);
  }, [setup]);
  useEffect(() => {
    const reload = () => setProtections(readProtections());
    window.addEventListener("atrium-protection", reload);
    return () => window.removeEventListener("atrium-protection", reload);
  }, []);
  usePolling(
    native && inFront && detectGames && !setup && !!data,
    7000,
    () => invoke<string[]>("running"),
    (found) =>
      found && setRunning((old) => (sameList(old, found) ? old : found)),
  );

  return {
    data,
    scannedAt,
    busy,
    progress,
    notice,
    scanNotice,
    outcome,
    dismissNotice: () => setNotice(undefined),
    dismissScanNotice: () => setScanNotice(undefined),
    dismissOutcome: () => setOutcome(undefined),

    route,
    visit,
    navigate,
    open,
    openNamed,
    openGame,
    goHome,
    dialog,
    closeDialog: () => setDialog(undefined),

    profiles,
    setMode,
    addProfile,
    readProfile,
    protections,

    windows,
    planFor,
    pendingItems,
    windowsResets,
    gameResets,
    resetCount: gameResets.reduce(
      (total, { count }) => total + count,
      windowsResets,
    ),
    remindLater,
    setRemindLater,

    awaitingRestart: useMemo(
      () =>
        awaitingRestart(data?.history ?? [], data?.hw.bootedAt, restartLeft),
      [data, restartLeft],
    ),

    games,
    game,
    isRunning,
    canEdit,
    gameStatus,
    selectGame: (g: Game) => setSelectedGame(g.slug),
    pinnedGames,
    togglePin: (g: Game) =>
      setPinnedGames(
        pinnedGames.includes(g.slug)
          ? pinnedGames.filter((slug) => slug !== g.slug)
          : [g.slug, ...pinnedGames],
      ),
    detectGames,
    setDetectGames,
    practiceDone: practice.game === game?.slug ? practice.done : [],
    setPracticeDone: (done: string[]) =>
      setPractice({ game: game?.slug, done }),

    playbookStep,
    setPlaybookStep,

    inventory,
    inventoryFailed,
    facts,
    readFacts,
    session,

    rescan,
    rescanWithNotice,
    apply,
    undo,
    undoSubjects,
    changeName,
    forget,
    installCatalog,
    updates,
    checkForUpdates,
    installUpdate,
    openSettings,
    removeApps,
    installBrowser,
    reviewPlaybook,

    setup,
    startSetup,
    cancelSetup: () => setSetup(null),
    finishSetup,
  };
}
