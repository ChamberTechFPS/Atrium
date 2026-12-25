import { History } from "lucide-react";
import { Trusted } from "../Trusted";
import { PageHeader, RouteTabs } from "./PageHeader";
import { SessionList } from "./SessionList";
import type { Data, Route } from "./types";
import type { Atrium } from "./useAtrium";

type HistoryRoute = Extract<Route, { page: "history" }>;

export function HistoryPage({
  app,
  data,
  view,
}: {
  app: Atrium;
  data: Data;
  view: HistoryRoute["view"];
}) {
  return (
    <>
      <PageHeader title="History" />
      <RouteTabs
        label="History views"
        open={app.navigate}
        current={view === "trusted" ? "Trusted sessions" : "Recovery"}
        tabs={{
          Recovery: { page: "history" },
          "Trusted sessions": { page: "history", view: "trusted" },
        }}
      />
      {view === "trusted" ? (
        <Trusted app={app} data={data} />
      ) : (
        <Recovery app={app} data={data} />
      )}
    </>
  );
}

function Recovery({ app, data }: { app: Atrium; data: Data }) {
  return (
    <>
      <p>
        Atrium saves your original settings and the last ten sessions. Close a
        game before you restore its settings.
      </p>
      <div className="bar">
        <button
          disabled={!data.history.length || app.busy}
          onClick={() => app.open({ kind: "undo", target: "session" })}
        >
          <History />
          Undo last session
        </button>
        <button
          disabled={!data.original.length || app.busy}
          onClick={() => app.open({ kind: "undo", target: "originals" })}
        >
          Restore originals
        </button>
      </div>
      <SessionList app={app} sessions={data.history} full />
    </>
  );
}
