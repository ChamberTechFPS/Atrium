// How much is known about what a setting does for games. The app lists settings in this order.
export const evidenceLevels = [
  {
    id: "proven",
    label: "Proven",
    detail: "A measured or documented benefit in games.",
  },
  {
    id: "situational",
    label: "Situational",
    detail: "Helps certain hardware or fixes a specific problem.",
  },
  {
    id: "preference",
    label: "Preference",
    detail: "Taste, privacy or convenience. Do not expect higher FPS.",
  },
  {
    id: "unproven",
    label: "Unproven",
    detail:
      "No credible evidence, or Windows already does it. Never part of a preset.",
  },
];
const order = evidenceLevels.map((level) => level.id);

/** @param {{ evidence?: string }} a @param {{ evidence?: string }} b */
export const byEvidence = (a, b) =>
  order.indexOf(a.evidence ?? "") - order.indexOf(b.evidence ?? "");

/** @param {{ evidence?: string }[]} rows */
export const countEvidence = (rows) =>
  evidenceLevels.map(({ id, label }) => ({
    id,
    label,
    count: rows.filter((row) => row.evidence === id).length,
  }));
