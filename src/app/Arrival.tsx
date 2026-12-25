import { useEffect, useState } from "react";
import { motionAllowed, readAppearance } from "../Studio";
import { Mark } from "./Mark";

/** The lights come up when Atrium starts. Any key or click skips it. */
export function Arrival() {
  const [open, setOpen] = useState(() => motionAllowed(readAppearance()));
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const timer = setTimeout(close, 1050);
    window.addEventListener("keydown", close);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  if (!open) return null;
  return (
    <button
      className="arrival"
      aria-label="Skip startup animation"
      onClick={() => setOpen(false)}
    >
      <Mark />
      <strong>Atrium</strong>
    </button>
  );
}
