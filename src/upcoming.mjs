// @ts-check
// Games whose settings are still being tested. They stay out of the signed catalog until then,
// and one that arrives through a catalog update disappears from this list by itself.
export const upcomingGames = [
  { slug: "apex-legends", name: "Apex Legends" },
  { slug: "arc-raiders", name: "ARC Raiders" },
  { slug: "battlefield-6", name: "Battlefield 6" },
  { slug: "deadlock", name: "Deadlock" },
  { slug: "delta-force", name: "Delta Force" },
  { slug: "dota-2", name: "Dota 2" },
  { slug: "escape-from-tarkov", name: "Escape from Tarkov" },
  { slug: "marvel-rivals", name: "Marvel Rivals" },
  { slug: "overwatch-2", name: "Overwatch 2" },
  { slug: "pubg", name: "PUBG: Battlegrounds" },
  { slug: "rainbow-six-siege", name: "Rainbow Six Siege" },
  { slug: "rust", name: "Rust" },
  { slug: "the-finals", name: "THE FINALS" },
  { slug: "wardogs", name: "WARDOGS" },
];

/** @param {{ slug: string }[]} available */
export const stillComing = (available) =>
  upcomingGames.filter(
    ({ slug }) => !available.some((game) => game.slug === slug),
  );
