import { Check, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PageId } from "./app/types";
import "./studio.css";

/** The light in each room: accent, secondary and background. */
const rooms = {
  lounge: ["#ebcd97", "#916c45", "#141a19"],
  studio: ["#e5bddc", "#7d5478", "#1a151f"],
  replay: ["#a2e4cc", "#3f7f78", "#0d1f20"],
};
type Room = keyof typeof rooms;
const roomOf: Record<PageId, Room> = {
  home: "lounge",
  playbook: "studio",
  games: "studio",
  windows: "studio",
  replay: "replay",
  benchmark: "replay",
  match: "lounge",
  monitor: "replay",
  history: "replay",
  support: "lounge",
  settings: "lounge",
};

/** Saved by position, so new themes go last. The last one takes its colours from the room. */
const themes = [
  ["Aurora", "#c3affb", "#81baff", "#101014"],
  ["Obsidian", "#eeeeef", "#888888", "#070708"],
  ["Glacier", "#93dcff", "#7bf4ea", "#09131d"],
  ["Ember", "#ffa16c", "#ff5644", "#170f0d"],
  ["Sakura", "#ffb4d5", "#df90ff", "#181219"],
  ["Titanium", "#bed0de", "#8398b9", "#13161a"],
  ["Atrium", ...rooms.lounge],
];
const ATRIUM = themes.length - 1;
const defaults = {
  theme: ATRIUM,
  /** Replaces the theme's accent. Empty keeps it. */
  color: "",
  glow: 45,
  glass: 14,
  motion: true,
  sound: false,
};
type Appearance = typeof defaults;
export type AppearanceState = {
  appearance: Appearance;
  update: (changes: Partial<Appearance>) => void;
};

const storageKey = "atrium.appearance";
const migratedKey = "atrium.appearance.rooms";
/**
 * Aurora was the look before 0.8. People who never chose another one get the new look, once.
 * Its background intensity was 55 until someone moved the slider.
 */
function migrate(saved: Appearance): Appearance {
  if (localStorage.getItem(migratedKey)) return saved;
  localStorage.setItem(migratedKey, "true");
  return saved.theme === 0 && !saved.color
    ? {
        ...saved,
        theme: ATRIUM,
        glow: saved.glow === 55 ? defaults.glow : saved.glow,
      }
    : saved;
}
export function readAppearance(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (
      saved &&
      Number.isInteger(saved.theme) &&
      themes[saved.theme] &&
      /^(#[a-f0-9]{6})?$/i.test(saved.color) &&
      [saved.glow, saved.glass].every(
        (n) => Number.isFinite(n) && n >= 0 && n <= 100,
      ) &&
      typeof saved.motion === "boolean" &&
      typeof saved.sound === "boolean"
    )
      return migrate(saved);
    localStorage.setItem(migratedKey, "true");
  } catch {}
  return defaults;
}
function saveAppearance(appearance: Appearance) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(appearance));
  } catch {
    // The look still applies. It just won't be there after a restart.
  }
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const motionAllowed = ({ motion }: Appearance) =>
  motion && !reducedMotion.matches;

let audio: AudioContext | undefined;
let playing = 0;
function playClick() {
  try {
    const context = (audio ??= new AudioContext());
    void context.resume().catch(() => {});
    const tone = context.createOscillator();
    const volume = context.createGain();
    const start = context.currentTime;
    tone.frequency.value = 640;
    tone.frequency.exponentialRampToValueAtTime(450, start + 0.07);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.035, start + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
    tone.connect(volume).connect(context.destination);
    playing++;
    // An idle audio context keeps the sound device awake.
    tone.onended = () => {
      if (!--playing) void context.suspend().catch(() => {});
    };
    tone.start();
    tone.stop(start + 0.1);
  } catch {}
}

/** Cards that light up under the pointer. studio.css draws the light at --spot. */
const litCards = ".station .chart";
function followPointer(e: PointerEvent) {
  const card =
    e.target instanceof Element && e.target.closest<HTMLElement>(litCards);
  if (!card || reducedMotion.matches) return;
  const { left, top } = card.getBoundingClientRect();
  card.style.setProperty(
    "--spot",
    `${e.clientX - left}px ${e.clientY - top}px`,
  );
}
function clickSound(e: MouseEvent) {
  if (e.target instanceof Element && e.target.closest("button:enabled"))
    playClick();
}

/** Applies the saved look and motion to the whole window. `visit` changes with every page. */
export function useAppearance(visit: number, page: PageId): AppearanceState {
  const [appearance, setAppearance] = useState(readAppearance);
  const { motion, sound } = appearance;
  useLayoutEffect(() => {
    const [accent, secondary, background] =
      appearance.theme === ATRIUM
        ? rooms[roomOf[page]]
        : themes[appearance.theme].slice(1);
    const { dataset, style } = document.body;
    dataset.motion = motion ? "on" : "off";
    const variables = {
      // A dark pick is lightened, so text, buttons and bars in it stay readable on every background.
      accent: appearance.color
        ? `oklch(from ${appearance.color} max(l, 0.72) c h)`
        : accent,
      secondary,
      bg: background,
      glow: appearance.glow + "%",
      glass: appearance.glass + "%",
    };
    for (const [name, value] of Object.entries(variables))
      style.setProperty("--" + name, value);
  }, [appearance, page]);
  useEffect(() => saveAppearance(appearance), [appearance]);
  useEffect(() => {
    if (!motion) return;
    document.addEventListener("pointermove", followPointer);
    return () => document.removeEventListener("pointermove", followPointer);
  }, [motion]);
  useEffect(() => {
    if (!sound) return;
    document.addEventListener("click", clickSound, true);
    return () => document.removeEventListener("click", clickSound, true);
  }, [sound]);
  useLayoutEffect(() => {
    if (!motionAllowed(appearance)) return;
    const entrance = document.querySelector("main")?.animate(
      [
        { opacity: 0.55, translate: "0 5px" },
        { opacity: 1, translate: "0 0" },
      ],
      { duration: 210, easing: "ease-out" },
    );
    return () => entrance?.cancel();
  }, [visit, motion]);
  return {
    appearance,
    update: (changes) => setAppearance({ ...appearance, ...changes }),
  };
}

export function AppearanceStudio({ appearance, update }: AppearanceState) {
  const [, themeAccent] = themes[appearance.theme];
  return (
    <div className="studioControls">
      <div className="swatches">
        {[ATRIUM, ...themes.keys()].slice(0, themes.length).map((i) => {
          const [name, accent, secondary, background] = themes[i];
          return (
            <button
              key={name}
              aria-pressed={i === appearance.theme}
              style={{
                background: `linear-gradient(120deg,${background} 30%,${secondary}44)`,
              }}
              onClick={() => update({ theme: i, color: "" })}
            >
              {i === ATRIUM ? (
                <>
                  <span className="rooms">
                    {Object.entries(rooms).map(([room, [light]]) => (
                      <i key={room} style={{ background: light }} />
                    ))}
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small>Changes with the room you’re in.</small>
                  </span>
                </>
              ) : (
                <>
                  <i style={{ background: accent }} />
                  {name}
                </>
              )}
              {i === appearance.theme && <Check />}
            </button>
          );
        })}
      </div>
      <label>
        Accent color
        <input
          type="color"
          value={appearance.color || themeAccent}
          onChange={(e) => update({ color: e.target.value })}
        />
      </label>
      <label>
        Background intensity
        <input
          type="range"
          min="0"
          max="100"
          value={appearance.glow}
          onChange={(e) => update({ glow: Number(e.target.value) })}
        />
        <output>{appearance.glow}%</output>
      </label>
      <label>
        Panel transparency
        <input
          type="range"
          min="0"
          max="80"
          value={appearance.glass}
          onChange={(e) => update({ glass: Number(e.target.value) })}
        />
        <output>{appearance.glass}%</output>
      </label>
      <label>
        Interface animations
        <input
          type="checkbox"
          checked={appearance.motion}
          onChange={(e) => update({ motion: e.target.checked })}
        />
      </label>
      <label>
        Button sounds
        <input
          type="checkbox"
          checked={appearance.sound}
          onChange={(e) => {
            if (e.target.checked) playClick();
            update({ sound: e.target.checked });
          }}
        />
      </label>
      <button onClick={() => update(defaults)}>
        <RotateCcw />
        Reset appearance
      </button>
    </div>
  );
}

/** A percentage that counts to its new value, or jumps to it while another window is in use. */
export function Percent({ value }: { value?: number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const start = parseFloat(el.textContent || "");
    const end = value == null ? "—" : Math.round(value) + "%";
    // Writing the same text again would still cost a layout.
    const show = (text: string) => {
      if (el.textContent !== text) el.textContent = text;
    };
    if (
      value == null ||
      !isFinite(start) ||
      !document.hasFocus() ||
      document.body.dataset.motion === "off" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      show(end);
      return;
    }
    let frame = 0;
    const t = performance.now();
    function tick(now: number) {
      const f = Math.min(1, Math.max(0, (now - t) / 340));
      show(Math.round(start + (value! - start) * (1 - (1 - f) ** 3)) + "%");
      // The curve never turns back, so nothing changes once the last number is up.
      if (f < 1 && el.textContent !== end) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref} style={{ fontVariantNumeric: "tabular-nums" }} />;
}
