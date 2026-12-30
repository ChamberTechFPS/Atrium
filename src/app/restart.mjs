// @ts-check
// Which of Atrium's changes Windows only picks up after a restart that hasn't happened yet.
import { definitions } from "../model.mjs";

/** @typedef {import("./types").Session} Session */
/** A setting that waits although the history no longer lists its change. @typedef {{ id: string, at: number }} Left */

const needsRestart = (/** @type {string} */ id) =>
  definitions[id]?.when === "Restart";

/**
 * The settings that wait for a restart, newest first.
 * @param {Session[]} history
 * @param {number | null | undefined} bootedAt When Windows started, in Unix seconds.
 * @param {number} now
 */
function waiting(history, bootedAt, now) {
  if (!bootedAt) return [];
  return (
    history
      // A time still to come was written with a wrong clock and can't be compared with the boot.
      .filter(({ at }) => at > bootedAt && at <= now + 60)
      .flatMap(({ at, changes, report }) =>
        changes
          .filter(({ id }) => needsRestart(id))
          .filter(
            ({ id }) =>
              report?.find((row) => row.id === id)?.status !== "Not changed",
          )
          .map(({ id }) => ({ id, at })),
      )
  );
}

/**
 * The names of the settings that wait for a restart. Unknown boot times mean no answer.
 * @param {Session[]} history
 * @param {number | null} [bootedAt]
 * @param {Left[]} [left]
 * @returns {string[]}
 */
export function awaitingRestart(
  history,
  bootedAt,
  left = [],
  now = Date.now() / 1000,
) {
  const undone = left.filter(
    ({ id, at }) =>
      bootedAt && at > bootedAt && at <= now + 60 && needsRestart(id),
  );
  const ids = [...waiting(history, bootedAt, now), ...undone].map(
    ({ id }) => id,
  );
  return [...new Set(ids)].map((id) => definitions[id].name);
}

/**
 * What an undo or a forgotten change leaves waiting. Undoing a change that Windows hadn't picked
 * up yet leaves nothing: the running value is the old one.
 * @typedef {{ history: Session[], windows: { id: string, now?: string | null }[], hw: { bootedAt?: number | null } }} Scan
 * @param {Scan} before @param {Scan} after
 * @returns {Left[]}
 */
export function leftWaiting(before, after, now = Date.now() / 1000) {
  const { bootedAt } = before.hw;
  if (!bootedAt) return [];
  const pending = waiting(before.history, bootedAt, now);
  const still = waiting(after.history, bootedAt, now);
  const nowOf = new Map(after.windows.map((row) => [row.id, row.now]));
  return before.windows
    .filter(({ id }) => needsRestart(id))
    .flatMap(({ id, now: old }) => {
      const applied = pending.find((change) => change.id === id);
      const changed = (nowOf.get(id) ?? null) !== (old ?? null);
      if (changed) return applied ? [] : [{ id, at: now }];
      // Forgotten: the value stays and still needs its restart.
      return applied && !still.some((change) => change.id === id)
        ? [applied]
        : [];
    });
}
