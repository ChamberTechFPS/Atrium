// The games the recorder knows, by process name.

/** @type {Record<string, { name: string, slug: string, scene: string }>} */
export const games = {
  "cs2.exe": {
    name: "Counter-Strike 2",
    slug: "cs2",
    scene: "Replay the same demo from the same tick and camera.",
  },
  "cod.exe": {
    name: "Call of Duty",
    slug: "call-of-duty",
    scene: "Use the same section of the built-in benchmark where available.",
  },
  "FortniteClient-Win64-Shipping.exe": {
    name: "Fortnite",
    slug: "fortnite",
    scene: "Repeat a route in a private Creative island after assets load.",
  },
  "RocketLeague.exe": {
    name: "Rocket League",
    slug: "rocket-league",
    scene: "Replay the same goal from the same player camera.",
  },
  "VALORANT-Win64-Shipping.exe": {
    name: "VALORANT",
    slug: "valorant",
    scene: "Walk the same practice range route with the same bot settings.",
  },
};

/** Runs are stored by lowercase name. Gives back the name the recorder uses. @param {string} exe */
export const knownExe = (exe) =>
  Object.keys(games).find((key) => key.toLowerCase() === exe.toLowerCase()) ??
  exe;
/** @param {string} exe */
export const gameName = (exe) => games[knownExe(exe)]?.name ?? exe;
/** @param {string} slug */
export const exeOf = (slug) =>
  Object.keys(games).find((key) => games[key].slug === slug);
