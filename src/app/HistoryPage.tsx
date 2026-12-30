import { History } from "lucide-react";
import { Trusted } from "../Trusted";
import { PageHeader, RouteTabs } from "./PageHeader";
import { NoticeText } from "./Notices";
import { describeProblem } from "./problems.mjs";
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
      <BlockedChanges app={app} data={data} />
      <SessionList app={app} sessions={data.history} full />
    </>
  );
}

/** Changes that would stop an undo, each with the reason and a way past it. */
function BlockedChanges({ app, data }: { app: Atrium; data: Data }) {
  if (!data.blocked?.length) return null;
  return (
    <section className="blockedChanges" aria-labelledby="blocked-title">
      <h2 id="blocked-title">Can’t be undone right now</h2>
      <p>
        These also stand in the way of older sessions. Fix the cause and undo
        again, or have Atrium forget the change and leave the setting as it is.
      </p>
      <div className="panel record">
        {data.blocked.map((change) => {
          const name = app.changeName(change.id);
          return (
            <div className="line" key={change.id}>
              <strong className="grow">{name}</strong>
              <button
                aria-label={"Forget this change: " + name}
                disabled={app.busy}
                onClick={() => app.open({ kind: "forget", change })}
              >
                Forget this change
              </button>
              <div className="reason">
                <NoticeText notice={describeProblem(change.why, "undo")} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
