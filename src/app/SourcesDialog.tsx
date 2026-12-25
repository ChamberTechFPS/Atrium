import { ArrowRight, ChevronDown } from "lucide-react";
import { SourceLink } from "../Proof";
import "../sources.css";
import { kinds, sources, topics, videos } from "../sources.mjs";
import { useTests } from "../useTests";
import { Modal } from "./Modal";
import type { Route } from "./types";
import type { Atrium } from "./useAtrium";

const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`;

/** Everything behind what Atrium says, strongest first: this PC, ChamberTech, then the reading. */
export function SourcesDialog({ app }: { app: Atrium }) {
  function leave(route: Route) {
    app.closeDialog();
    app.navigate(route);
  }
  return (
    <Modal
      title="Evidence library"
      className="utility sources"
      close={app.closeDialog}
    >
      <OwnTests leave={leave} />
      {videos.length > 0 && <Videos />}
      <section aria-labelledby="reading-title">
        <h3 id="reading-title">Reading list</h3>
        <p>
          {sources.length} pages that support a setting, or show where it stops
          helping. Links open in your browser.
        </p>
        <div className="topics">
          {topics.map((topic) => (
            <Topic key={topic.id} topic={topic} />
          ))}
        </div>
      </section>
    </Modal>
  );
}

/** A test on this PC outranks anything someone measured on another one. */
function OwnTests({ leave }: { leave: (route: Route) => void }) {
  const tests = useTests();
  const finished = tests.filter(({ result }) => result.state === "judged");
  return (
    <section className="yourPc" aria-labelledby="own-tests-title">
      <h3 id="own-tests-title">Your PC</h3>
      {finished.length > 0 ? (
        <p>
          <strong>
            {plural(finished.length, "finished before and after test")}.
          </strong>{" "}
          Your own result counts more than anything below.
        </p>
      ) : (
        <p>
          <strong>
            {tests.length
              ? "None of your tests is finished yet."
              : "The best evidence is your own."}
          </strong>{" "}
          Record three short runs before a change and three after, in the same
          scene.
        </p>
      )}
      <button
        className="text"
        onClick={() => leave({ page: tests.length ? "replay" : "benchmark" })}
      >
        {tests.length ? "Open Replay" : "Start a test"}
        <ArrowRight aria-hidden="true" />
      </button>
    </section>
  );
}

function Videos() {
  return (
    <section aria-labelledby="videos-title">
      <h3 id="videos-title">Tested by ChamberTech</h3>
      <ul className="library">
        {videos.map((video) => (
          <li key={video.url}>
            <SourceLink url={video.url}>{video.title}</SourceLink>
            {video.tested && <small>{video.tested}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Topic({ topic }: { topic: (typeof topics)[number] }) {
  const pages = sources.filter((source) => source.topic === topic.id);
  return (
    <details
      // A topic opened near the bottom would unfold out of sight.
      onToggle={({ currentTarget }) =>
        currentTarget.open && currentTarget.scrollIntoView({ block: "nearest" })
      }
    >
      <summary>
        <span>
          <strong>{topic.name}</strong>
          <small>{topic.about}</small>
        </span>
        <small className="count">{plural(pages.length, "page")}</small>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul className="library">
        {pages.map((source) => (
          <li key={source.id}>
            <SourceLink url={source.url}>{source.title}</SourceLink>
            <small>
              {source.publisher} · {kinds[source.kind]}
            </small>
            <p>{source.shows}</p>
            {source.limits && <p className="limits">{source.limits}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
