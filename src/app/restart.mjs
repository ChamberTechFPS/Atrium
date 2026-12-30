// @ts-check
// Which of Atrium's changes Windows only picks up after a restart that hasn't happened yet.
import { definitions } from "../model.mjs";

/** @typedef {import("./types").Session} Session */

/**
 * The names of the settings that wait for a restart, newest first. Undoing a change takes it out
 * of the history, so it stops counting by itself.
 * @param {Session[]} history
 * @param {number | null} [bootedAt] When Windows started, in Unix seconds. Unknown means no answer.
 * @returns {string[]}
 */
export function awaitingRestart(history, bootedAt) {
  if (!bootedAt) return [];
  const names = history
    .filter(({ at }) => at > bootedAt)
    .flatMap(({ changes, report }) =>
      changes
        .filter(({ id }) => definitions[id]?.when === "Restart")
        .filter(
          ({ id }) =>
            report?.find((row) => row.id === id)?.status !== "Not changed",
        )
        .map(({ id }) => definitions[id].name),
    );
  return [...new Set(names)];
}
