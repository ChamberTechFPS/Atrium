import { useEffect, useState } from "react";
import { motionAllowed, readAppearance } from "../Studio";
import { Mark } from "./Mark";

/** Owner's choice: how long the lights stay up, in ms, when Home is ready early. 1050 always plays them in full. */
const SHORTEST = 300;
const LONGEST = 1050;
// The matching animations are in portal.css.
const FULL_FADE_FROM = 780;
const EARLY_FADE = 170;

const READY = "atrium-home-ready";
export const homeReady = () => window.dispatchEvent(new Event(READY));

/** The lights come up when Atrium starts. They go when Home is ready, and any key or click skips them. */
export function Arrival() {
  const [open, setOpen] = useState(() => motionAllowed(readAppearance()));
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    const started = performance.now();
    const shown = () => performance.now() - started;
    const close = () => setOpen(false);
    const timers = [setTimeout(close, LONGEST)];
    const leave = () => {
      // The full fade is already under way. Starting over would flash.
      if (shown() >= FULL_FADE_FROM) return;
      setLeaving(true);
      timers.push(setTimeout(close, EARLY_FADE));
    };
    const ready = () => timers.push(setTimeout(leave, SHORTEST - shown()));
    window.addEventListener("keydown", close);
    window.addEventListener(READY, ready, { once: true });
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("keydown", close);
      window.removeEventListener(READY, ready);
    };
  }, [open]);
  if (!open) return null;
  return (
    <button
      className={leaving ? "arrival leaving" : "arrival"}
      aria-label="Skip startup animation"
      onClick={() => setOpen(false)}
    >
      <Mark />
      <strong>Atrium</strong>
    </button>
  );
}
