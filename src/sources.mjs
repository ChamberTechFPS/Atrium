// @ts-check
// Where the claims in Atrium come from. sources.json holds the reading list and the videos; the
// native side only opens addresses that are in it or in windows.json.
import data from "./sources.json" with { type: "json" };

/**
 * @typedef {object} Source
 * @property {string} id
 * @property {string} title
 * @property {string} publisher
 * @property {string} url
 * @property {string} topic Where the Evidence library files it: an id in `topics`.
 * @property {"vendor" | "independent" | "method"} kind Vendor: the maker of the feature says so.
 *   Independent: someone else measured or explained it. Method: how to measure.
 * @property {string} shows One sentence: what it supports.
 * @property {string} [limits] One sentence: what it does not show.
 */
/**
 * @typedef {object} Video A test filmed by ChamberTech.
 * @property {string} title
 * @property {string} url
 * @property {string} [tested] Hardware and game, for example "RTX 4070 · Ryzen 7 7800X3D · CS2".
 * @property {string[]} settings Setting keys such as "windows/game-mode-on" or "cs2/setting.mat_vsync".
 */

/** @type {Source[]} */
export const sources = /** @type {any} */ (data.sources);
/** @type {Video[]} */
export const videos = data.videos;
/** @type {Record<string, string[]>} */
const bySetting = data.settings;

export const kinds = {
  vendor: "From the maker",
  independent: "Independent",
  method: "How to measure",
};

/** The Evidence library's chapters, in reading order. */
export const topics = [
  {
    id: "latency",
    name: "Input delay",
    about: "Reflex, Anti-Lag and the time from click to screen",
  },
  {
    id: "display",
    name: "Display and V-Sync",
    about: "Tearing, refresh rate, fullscreen and borderless",
  },
  {
    id: "windows",
    name: "Windows",
    about: "What helps, and popular tweaks that don’t",
  },
  {
    id: "graphics",
    name: "Graphics settings",
    about: "What shadows, textures and effects cost",
  },
  {
    id: "mouse",
    name: "Mouse and memory",
    about: "Acceleration, polling rate and memory speed",
  },
  {
    id: "measuring",
    name: "Reading a test",
    about: "Frame times, 1% lows and why one run isn’t enough",
  },
];

const publishers = /** @type {const} */ ({
  "learn.microsoft.com": "Microsoft Learn",
  "support.microsoft.com": "Microsoft Support",
  "devblogs.microsoft.com": "Microsoft",
  "blogs.windows.com": "Microsoft",
  "forums.tomshardware.com": "Tom’s Hardware",
  "www.tomshardware.com": "Tom’s Hardware",
  "www.bleepingcomputer.com": "BleepingComputer",
  "en.wikipedia.org": "Wikipedia",
  "support.riotgames.com": "Riot Games",
  "www.ea.com": "EA",
  "attack.mitre.org": "MITRE ATT&CK",
  "oofhours.com": "Out of Office Hours",
});

/** Who publishes an address. @param {string} url */
export function publisherOf(url) {
  const { hostname } = new URL(url);
  return (
    publishers[/** @type {keyof typeof publishers} */ (hostname)] ??
    hostname.replace(/^www\./, "")
  );
}

/**
 * Everything that backs one setting: ChamberTech's own tests, the reading list, then the page the
 * Windows catalog cites if the list doesn't have it.
 * @param {{ key: string, evidenceSource?: string | null }} setting `key` as in a profile's rules.
 */
export function proofOf({ key, evidenceSource }) {
  const listed = (bySetting[key] ?? []).flatMap(
    (id) => sources.find((source) => source.id === id) ?? [],
  );
  const cited =
    evidenceSource && !listed.some(({ url }) => url === evidenceSource)
      ? evidenceSource
      : null;
  return {
    videos: videos.filter((video) => video.settings.includes(key)),
    sources: listed,
    cited,
  };
}
