import { invoke } from "@tauri-apps/api/core";
import { BookOpen, ExternalLink, Play } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { kinds, proofOf, publisherOf } from "./sources.mjs";
import "./proof.css";

/** A page that opens in the browser. If Windows refuses, the address appears so it can be copied. */
export function SourceLink({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  const [refused, setRefused] = useState(false);
  return (
    <span className="sourceLink">
      <button
        className="text"
        title={url}
        onClick={() => {
          setRefused(false);
          invoke("open_source", { url }).catch(() => setRefused(true));
        }}
      >
        {children}
        <ExternalLink aria-hidden="true" />
      </button>
      {refused && (
        <small role="alert">
          Your browser didn’t open. Copy the address: <code>{url}</code>
        </small>
      )}
    </span>
  );
}

/** What backs one setting. ChamberTech's own tests come first. Renders nothing without any. */
export function ProofList({
  setting,
}: {
  setting: { key: string; evidenceSource?: string | null };
}) {
  const { videos, sources, cited } = proofOf(setting);
  if (!videos.length && !sources.length && !cited) return null;
  return (
    <ul className="proofList">
      {videos.map((video) => (
        <li key={video.url}>
          <Play aria-hidden="true" />
          <div>
            <small>Tested by ChamberTech</small>
            <SourceLink url={video.url}>{video.title}</SourceLink>
            {video.tested && <p>{video.tested}</p>}
          </div>
        </li>
      ))}
      {sources.map((source) => (
        <li key={source.id}>
          <BookOpen aria-hidden="true" />
          <div>
            <small>
              {source.publisher} · {kinds[source.kind]}
            </small>
            <SourceLink url={source.url}>{source.title}</SourceLink>
            <p>
              {source.shows} {source.limits}
            </p>
          </div>
        </li>
      ))}
      {cited && (
        <li>
          <BookOpen aria-hidden="true" />
          <div>
            <small>{publisherOf(cited)}</small>
            <SourceLink url={cited}>Read the page this is based on</SourceLink>
          </div>
        </li>
      )}
    </ul>
  );
}

/**
 * A word or number that explains itself: on hover, on keyboard focus and on click. The bubble stays
 * open while the pointer is inside it, and Escape closes it.
 */
export function Explain({
  children,
  tip,
  className = "",
}: {
  children: ReactNode;
  tip: ReactNode;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const [above, setAbove] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  // On the window, because a bubble opened with the mouse doesn’t have the keyboard focus.
  useEffect(() => {
    if (!open) return;
    function close(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    }
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  }, [open]);
  function show() {
    const { left, bottom, top } = root.current!.getBoundingClientRect();
    // 300px wide with a 16px margin to the window's edge.
    setShift(Math.min(0, innerWidth - left - 316));
    setAbove(innerHeight - bottom < 190 && top > 190);
    setOpen(true);
  }
  return (
    <span
      ref={root}
      className={"explainer " + className}
      data-open={open || undefined}
      data-above={above || undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        onFocus={show}
        onClick={show}
      >
        {children}
      </button>
      {open && (
        <span role="tooltip" id={id} className="bubble" style={{ left: shift }}>
          <span>{tip}</span>
        </span>
      )}
    </span>
  );
}
