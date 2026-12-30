// @ts-check
// Turns the newest recovery session into what people see after an apply or undo. Only a row the
// engine read back as "Verified" counts as done.
import { describeProblem } from "./problems.mjs";

/** @typedef {import("./types").Item} Item */
/** @typedef {import("./types").Session} Session */
/** @typedef {import("./types").Outcome} Outcome */

/** @param {number} count */
export const countChanges = (count) =>
  count === 1 ? "1 change" : count + " changes";

/** What an unverified row means when the session didn't record a reason. @param {string} [status] */
export function explainStatus(status) {
  if (status === "Not changed") return "The previous value is still in place.";
  if (status === "Restored")
    return "The change failed, so Atrium put the previous value back.";
  return "Atrium couldn’t confirm the new value. The backup was kept.";
}

/** @param {{ when?: string }[]} items @returns {Outcome["needs"]} */
function nextStep(items) {
  if (items.some((item) => item.when === "Restart")) return "restart";
  if (items.some((item) => item.when === "Sign out")) return "sign-out";
}

/** Splits engine messages into sentences to show and technical text for "Details". @param {string[]} messages */
function sortMessages(messages) {
  const problems = messages.map((text) => describeProblem(text, "apply"));
  const details = problems.flatMap((problem) => problem.details ?? []);
  return {
    notes: problems.filter((p) => !p.details).map((p) => p.message),
    ...(details.length && { details: details.join("\n") }),
  };
}

/**
 * @param {object} result
 * @param {Pick<Item, "id" | "name" | "when">[]} result.items What the user asked to change.
 * @param {Session} [result.session] The session this apply added to the journal, if any.
 * @param {string[]} result.warnings
 * @returns {Outcome}
 */
export function applyOutcome({ items, session, warnings }) {
  const report = session?.report ?? [];
  const written = [];
  /** @type {Outcome["unverified"]} */
  const unverified = [];
  for (const item of items) {
    const row = report.find((r) => (r.key ?? r.id) === item.id);
    if (row && row.status !== "Not changed") written.push(item);
    if (row?.status === "Verified") continue;
    const status = row ? (row.status ?? "Check settings") : "Not changed";
    unverified.push({
      name: item.name,
      status,
      detail: row?.detail || explainStatus(status),
    });
  }
  const total = items.length;
  const verified = total - unverified.length;
  // Each unverified row already explains itself, so drop the warning that repeats it.
  const repeated = (/** @type {string} */ warning) =>
    unverified.some(
      (row) =>
        warning.includes(row.name) ||
        row.detail.includes(warning) ||
        // A game's warning is the same sentence with the game's name in front.
        warning.endsWith(row.detail),
    );
  return {
    kind: "apply",
    title: !verified
      ? total === 1
        ? "The change wasn’t verified"
        : `None of the ${total} changes were verified`
      : unverified.length
        ? `${verified} of ${total} changes verified`
        : total === 1
          ? "1 change verified"
          : `All ${total} changes verified`,
    verified,
    total,
    unverified,
    ...sortMessages(warnings.filter((warning) => !repeated(warning))),
    needs: nextStep(written),
    canUndo: !!session?.changes.length,
  };
}

/**
 * @param {object} result
 * @param {{ name: string, when?: string }[]} result.restored What the undo covered.
 * @param {string[] | null | undefined} result.notes Kept or skipped items. Versions before 0.8 return null.
 * @returns {Outcome}
 */
export function undoOutcome({ restored, notes }) {
  const messages = sortMessages(notes ?? []);
  const complete = !notes?.length;
  return {
    kind: "undo",
    title: !complete
      ? "Undo finished, with exceptions"
      : restored.length === 1
        ? restored[0].name + " restored"
        : "Previous settings restored",
    verified: 0,
    total: 0,
    unverified: [],
    ...messages,
    needs: nextStep(restored),
    canUndo: false,
  };
}
