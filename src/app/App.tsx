import { RefreshCw, RotateCw } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Benchmark } from "../Benchmark";
import { Replay } from "../Replay";
import { Setup } from "../Setup";
import { useAppearance } from "../Studio";
import { Support } from "../Support";
import { gameName } from "../tested-games.mjs";
import { useRecorder, type Recorder } from "../useRecorder";
import { homeReady } from "./Arrival";
import { Dialogs } from "./Dialogs";
import { Finder } from "./Finder";
import { Games } from "./Games";
import { HistoryPage } from "./HistoryPage";
import { Home } from "./Home";
import { Mark } from "./Mark";
import { MatchReady } from "./MatchReady";
import { Monitor } from "./Monitor";
import { NoticeBar, NoticeText, ProgressPanel } from "./Notices";
import { PageHeader } from "./PageHeader";
import { PlaybookPage } from "./PlaybookPage";
import { ResultsPanel } from "./ResultsPanel";
import { SettingsPage } from "./SettingsPage";
import { Sidebar } from "./Sidebar";
import { stored } from "./storage.mjs";
import type { Data, Route } from "./types";
import { useAtrium, type Atrium } from "./useAtrium";
import { WindowsPage } from "./WindowsPage";

/** Every visit builds the page again, so the button that led here is gone. Its heading takes over. */
function useHeadingFocus(visit: number) {
  const seen = useRef(visit);
  useEffect(() => {
    if (seen.current === visit) return;
    seen.current = visit;
    // Tabs, results and dialogs have already placed the focus themselves.
    if (document.activeElement !== document.body) return;
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [visit]);
}

/** True where the sidebar would take too much room, for example at 200% zoom. */
function useNarrow() {
  const query = "(max-width: 800px)";
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
}

export function App() {
  const app = useAtrium();
  const recorder = useRecorder(app.profiles.active.name, app.data?.hw);
  const appearance = useAppearance(
    app.visit,
    app.setup ? "home" : app.route.page,
  );
  useHeadingFocus(app.visit);
  const dialogs = <Dialogs app={app} appearance={appearance} />;
  const brand = (
    <button
      type="button"
      className="brand"
      aria-label="Atrium home"
      title={app.setup ? "Go to Home without saving setup" : "Home"}
      onClick={app.goHome}
    >
      <Mark />
      Atrium
    </button>
  );
  if (app.setup)
    return (
      <>
        <Setup
          explore={app.goHome}
          data={app.data}
          brand={brand}
          scan={app.rescan}
          finish={app.finishSetup}
          privacy={() => app.open({ kind: "privacy" })}
          cancel={app.setup === "again" ? app.cancelSetup : undefined}
          detect={app.detectGames}
          oled={app.profiles.oled}
          startEsports={app.setup === "again" && app.profiles.isEsports}
        />
        {dialogs}
      </>
    );
  if (!app.data) return <FirstScan app={app} brand={brand} />;
  return (
    <>
      <Shell app={app} data={app.data} brand={brand} recorder={recorder} />
      {dialogs}
    </>
  );
}

function FirstScan({ app, brand }: { app: Atrium; brand: ReactNode }) {
  return (
    <div className="welcome">
      {brand}
      <div className="intro">
        {app.notice ? (
          <>
            <h1>Scan paused</h1>
            <NoticeText notice={app.notice} />
            <button className="primary" onClick={app.rescanWithNotice}>
              Retry scan
            </button>
          </>
        ) : (
          <>
            <h1>Reading your PC…</h1>
            <p>Checking your hardware, games and Windows settings locally.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Shell({
  app,
  data,
  brand,
  recorder,
}: {
  app: Atrium;
  data: Data;
  brand: ReactNode;
  recorder: Recorder;
}) {
  const [wideCompact, setWideCompact] = useState(stored.compactSidebar.read);
  const [narrowCompact, setNarrowCompact] = useState(true);
  const narrow = useNarrow();
  const compact = narrow ? narrowCompact : wideCompact;
  useEffect(() => void homeReady(), []);
  return (
    <div className={compact ? "desktop compact" : "desktop"}>
      <Sidebar
        brand={brand}
        page={app.route.page}
        open={(page) => app.navigate({ page })}
        compact={compact}
        setCompact={(next) => {
          if (narrow) return setNarrowCompact(next);
          setWideCompact(next);
          stored.compactSidebar.write(next);
        }}
      />
      <div className="deskbar">
        <Finder app={app} />
        {app.session.slug && (
          <button
            className="liveChip"
            onClick={() => app.navigate({ page: "match" })}
          >
            Awake session on
          </button>
        )}
        {app.awaitingRestart.length > 0 && (
          <button
            className="restartChip"
            onClick={() => app.open({ kind: "restart" })}
          >
            <RotateCw aria-hidden="true" />
            <span>Restart to finish</span>
          </button>
        )}
        <RecorderChip app={app} recorder={recorder} />
        {app.updates.offer && (
          <button
            className="updateChip"
            onClick={() => app.navigate({ page: "settings" })}
          >
            Atrium {app.updates.offer.version} is ready
          </button>
        )}
        <small>{app.scannedAt && "Scanned " + app.scannedAt}</small>
        <button
          className="rescan"
          aria-label="Rescan"
          title="Rescan this PC"
          disabled={app.busy}
          onClick={app.rescanWithNotice}
        >
          <RefreshCw className={app.busy ? "spin" : ""} />
          {app.busy ? "Working…" : "Rescan"}
        </button>
      </div>
      <main>
        {app.progress && <ProgressPanel {...app.progress} />}
        {app.outcome && <ResultsPanel app={app} outcome={app.outcome} />}
        <NoticeBar notice={app.scanNotice} dismiss={app.dismissScanNotice} />
        <NoticeBar notice={app.notice} dismiss={app.dismissNotice} />
        <Page key={app.visit} app={app} data={data} recorder={recorder} />
      </main>
    </div>
  );
}

/** What the recorder is doing, on every page, and then how it went. Benchmark itself says more. */
function RecorderChip({ app, recorder }: { app: Atrium; recorder: Recorder }) {
  const { step, result, dismissResult } = recorder;
  const here = app.route.page === "benchmark";
  useEffect(() => {
    if (here && result) dismissResult();
  }, [here, result]);
  const game = gameName(recorder.exe);
  const text = step
    ? step.phase === "pause"
      ? "Next recording soon"
      : (step.phase === "switch" ? "Switch to " : "Recording ") + game
    : !here && result?.text;
  return (
    <span className="recorderChip" role={here ? undefined : "status"}>
      {text && (
        <button
          className="liveChip"
          data-failed={(!step && result?.failed) || undefined}
          onClick={() => app.navigate({ page: "benchmark" })}
        >
          {text}
        </button>
      )}
    </span>
  );
}

function Page({
  app,
  data,
  recorder,
}: {
  app: Atrium;
  data: Data;
  recorder: Recorder;
}) {
  const { route } = app;
  switch (route.page) {
    case "home":
      return <Home app={app} data={data} />;
    case "playbook":
      return <PlaybookPage app={app} data={data} />;
    case "games":
      return <Games app={app} slug={route.game} />;
    case "windows":
      return <WindowsPage app={app} data={data} route={route} />;
    case "match":
      return <MatchReady app={app} data={data} />;
    case "monitor":
      return <Monitor app={app} view={route.view} />;
    case "history":
      return <HistoryPage app={app} data={data} view={route.view} />;
    case "support":
      return <Support app={app} data={data} />;
    case "settings":
      return (
        <SettingsPage app={app} data={data} recording={recorder.busy} />
      );
    case "replay":
      return <Replay app={app} data={data} selected={route.test} />;
    case "benchmark":
      return <BenchmarkPage app={app} route={route} recorder={recorder} />;
  }
}

function BenchmarkPage({
  app,
  route,
  recorder,
}: {
  app: Atrium;
  route: Extract<Route, { page: "benchmark" }>;
  recorder: Recorder;
}) {
  // Every visit builds the page again, so this runs once per visit.
  useEffect(() => {
    void recorder.checkAccess();
    if (route.exe) recorder.openGame(route.exe);
    if (route.section === "history")
      document.getElementById("lab-history")?.scrollIntoView();
  }, []);
  return (
    <>
      <PageHeader title="Benchmark">
        <button
          className="text"
          onClick={() =>
            app.navigate({ page: "benchmark", section: "history" })
          }
        >
          Run history
        </button>
      </PageHeader>
      <Benchmark
        recorder={recorder}
        seeReplay={(test) => app.navigate({ page: "replay", test })}
      />
    </>
  );
}
