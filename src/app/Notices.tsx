import { Copy, RefreshCw, X } from "lucide-react";
import { useState } from "react";
import type { Notice } from "./types";

/** Engine text for support, folded away until someone asks for it. */
export function TechnicalDetails({ text }: { text: string }) {
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  return (
    <details className="technical">
      <summary>Details</summary>
      <pre>{text}</pre>
      <button
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => setCopy("done"),
            () => setCopy("failed"),
          )
        }
      >
        <Copy />
        {copy === "done" ? "Copied" : "Copy details"}
      </button>
      {copy === "failed" && (
        <small>Copying failed. Select the text above instead.</small>
      )}
    </details>
  );
}

export function NoticeText({ notice }: { notice: Notice }) {
  return (
    <div className="noticeText">
      <p>{notice.message}</p>
      {notice.details && <TechnicalDetails text={notice.details} />}
    </div>
  );
}

/** Stays in the page while empty, so screen readers announce what appears in it. */
export function NoticeBar({
  notice,
  dismiss,
}: {
  notice?: Notice;
  dismiss: () => void;
}) {
  return (
    <div role="status">
      {notice && (
        <div className="notice">
          <NoticeText notice={notice} />
          <button className="text" aria-label="Dismiss" onClick={dismiss}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}

/** What Atrium is doing during an apply or undo. */
export function ProgressPanel({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <section className="results panel" role="status">
      <RefreshCw className="spin" />
      <div className="grow">
        <h2>{title}</h2>
        <p>{detail}</p>
      </div>
    </section>
  );
}
