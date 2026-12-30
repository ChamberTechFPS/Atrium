// @ts-check
// Turns whatever a failed call threw into one sentence and a next step.

/** @typedef {import("./types").Notice} Notice */
/** @typedef {keyof typeof unfinished} Action */

// Shown when the cause is unknown. The technical text goes behind "Details".
const unfinished = {
  scan: "Atrium couldn’t finish the scan. Try again.",
  apply:
    "Atrium couldn’t finish applying your changes. Check what is set now, then try again.",
  undo: "Atrium couldn’t finish restoring your settings. Check what is set now, then try again.",
  forget: "Atrium couldn’t update its change history. Try again.",
  profile: "Atrium couldn’t read that profile. Export it again, then retry.",
  catalog:
    "Atrium couldn’t install that catalog. Download both files again, then retry.",
  recipe:
    "Atrium couldn’t check that profile. Ask your technician for both files again.",
  session: "Atrium couldn’t start the session. Try again.",
  gateway: "The network check didn’t finish. Try again.",
  library: "Atrium couldn’t update the library folders. Try again.",
  records: "Atrium couldn’t read the local records. Refresh to try again.",
  update: "Atrium couldn’t finish the update. Nothing was changed. Try again.",
  updateCheck: "Atrium couldn’t check for updates. Try again later.",
  programs: "Atrium couldn’t read which apps are installed. Try again.",
  remove:
    "Atrium couldn’t finish removing those apps. Check what is left, then try again.",
  browser: "Atrium couldn’t install the browser. Try again.",
  settingsPage:
    "Windows didn’t open Settings. Open it from the Start menu instead.",
  game: "Atrium can’t read this game’s settings file. Start the game once, close it, then rescan.",
  setting: "Windows couldn’t verify this setting.",
};

const damagedBackup =
  "A saved backup failed its integrity check, so Atrium didn’t use it.";
const unknownFormat =
  "Windows stores this setting in a form Atrium doesn’t know, so it was left alone.";
const noTask = "This scheduled task isn’t available on this PC.";
const noTcp = "Windows didn’t report its TCP settings.";
const planChanged = "The active power plan changed. Rescan, then review again.";
const notAProfile =
  "That file isn’t a valid Atrium profile. Choose one exported from Atrium.";

/**
 * Text the engine in src-tauri returns, and what to tell people instead. The first match wins.
 * @type {[RegExp, string | ((match: RegExpMatchArray) => string)][]}
 */
const known = [
  // The PC changed between the scan and the write.
  [
    /^(File|Game configuration) changed\. Scan again|^Setting missing/,
    "The game’s settings file changed since the last scan. Rescan, then review again.",
  ],
  [
    /^Windows changed during review|^Machine settings changed/,
    "Windows settings changed since the last scan. Rescan, then review again.",
  ],
  [
    /^(.+) changed\. Scan again\.$/,
    (m) =>
      `${m[1] === "Catalog" ? "The game catalog" : m[1]} changed since the last scan. Rescan, then review again.`,
  ],
  [/power plan changed/i, planChanged],
  [
    /^No applicable changes/,
    "Everything in this review is already set. Rescan to refresh the list.",
  ],

  // Administrator access.
  [
    /said no at the Windows permission prompt/,
    "You declined the Windows permission prompt, so the administrator changes were not made. Apply again and choose Yes to make them.",
  ],
  [
    /refused some of the changes that need administrator rights/,
    "Windows refused some administrator changes. A Windows policy or security app can block them.",
  ],

  // Game files.
  [
    /^Close (.+?) before applying/,
    (m) =>
      `Close ${m[1]}, then try again. Its settings can’t change while it runs.`,
  ],
  [
    /^Launch the game once to create/,
    "This game has no settings file yet. Start it, change a video setting, close it, then rescan.",
  ],
  [
    /^Settings file is read-only/,
    "The game’s settings file is read-only. Clear Read-only in the file’s properties, then rescan.",
  ],
  [
    /^Select a settings file in Games/,
    "This game has several settings files. Choose yours in Games → Library folders.",
  ],
  [
    /^Recovery is linked to another settings file/,
    "The backup belongs to another settings file. Choose the original one in Games → Library folders, or forget that change in History.",
  ],
  [
    /^Selected file missing|^Rescan to choose an existing file/,
    "The settings file you chose is gone. Choose another one in Games → Library folders.",
  ],
  [
    /^Game path changed/,
    "The game’s settings file moved. Rescan, then try again.",
  ],
  [
    /^Game file changed after optimization/,
    "The game’s settings changed after Atrium edited them, so the newer values were kept.",
  ],
  [
    /^Unexpected file size/,
    "The game’s settings file is far larger than expected, so Atrium left it alone.",
  ],
  [
    /^Unsupported file path/,
    "This game’s settings file is in a place Atrium won’t edit.",
  ],
  [
    /^Needs manual configuration/,
    "Atrium has no settings file to edit for this game. Use its own menu.",
  ],
  [
    /^Unrecognized value for (.+)$/,
    (m) =>
      `${m[1]} has a value Atrium doesn’t know, so nothing was written. Set it once in the game, then rescan.`,
  ],
  [
    /^Up to eight folders/,
    "Atrium searches up to eight folders. Forget one, then add this one.",
  ],
  [/^Folder list changed/, "The folder list changed. Open it again."],

  // Windows settings.
  [
    /^Restore the previous display timeout/,
    "Undo the other display timeout first.",
  ],
  [
    /^Switch back to the power plan/,
    "Switch back to the power plan that was active when Atrium made its backup.",
  ],
  [
    /^Select just one display timeout/,
    "Choose only one display timeout, then review again.",
  ],
  [/^Requires at least 8 GB/, "Needs at least 8 GB of memory."],
  [
    /core parking policy/,
    "This processor relies on core parking, so Atrium leaves it alone.",
  ],
  [/^Task missing|^Task settings|scheduled task state$/, noTask],
  [/TCP (settings|policy)/, noTcp],
  [/^Windows refused the TCP change/, "Windows refused the change."],
  [
    /^Explorer is not running/,
    "The Windows taskbar isn’t running. Restart Windows Explorer, then rescan.",
  ],
  [/^Windows did not keep this choice/, "Windows didn’t keep the new value."],
  [/^Missing system value/, "Not present on this version of Windows."],
  [
    /^Unexpected (registry type|size|text encoding|visual)|DirectX|^Unsupported startup type/,
    unknownFormat,
  ],

  // Undo.
  [/^No recent changes/, "There is nothing to undo."],
  [
    /^Change not found in the latest session/,
    "That change is no longer in the latest session. Rescan to refresh the list.",
  ],
  [
    /^Individual undo requires/,
    "Only a session with Windows changes alone can be undone one by one. Undo the whole session instead.",
  ],
  [
    /^The saved target for (.+) changed/,
    (m) =>
      `${m[1]} changed after Atrium set it, so its current value was kept.`,
  ],
  [
    /^Could not verify restoration of (.+)\.$/,
    (m) =>
      `Windows didn’t confirm that ${m[1]} was restored. Rescan to see its current value.`,
  ],
  [
    /^(Bad|Missing) backup|^Backup |recovery snapshot|machine backup/,
    damagedBackup,
  ],

  // Match Ready.
  [
    /^Start the selected game first/,
    "Start the game first, then start the session.",
  ],
  [
    /^Windows declined the temporary sleep request/,
    "Windows refused to stay awake for this session. Try again.",
  ],
  [
    /^Could not identify an active private IPv4 gateway/,
    "No local IPv4 gateway was found. Check your connection, then try again.",
  ],

  // Files people import.
  [
    /^This catalog is already installed/,
    "You already have this catalog or a newer one.",
  ],
  [
    /^Invalid catalog package|^The config catalog/,
    "The signature doesn’t match this catalog, so it wasn’t installed. Download both files again from the same release.",
  ],
  [
    /signature did not verify/,
    "The signature doesn’t match this profile. Ask your technician for both files again.",
  ],
  [
    /^Expected a signed/,
    "That file isn’t a signed ChamberTech recommendation. Choose the profile your technician sent.",
  ],
  [/^Invalid profile rule/, notAProfile],
];

/** Windows errors that explain themselves. @type {[RegExp, string][]} */
const system = [
  [
    /os error 5\b/,
    "Windows denied access. A Windows policy or security app can block this.",
  ],
  [
    /os error (32|33)\b/,
    "Another app is using a file Atrium needs. Close the game and its launcher, then try again.",
  ],
  [
    /os error (39|112)\b/,
    "The drive is full. Free some space, then try again.",
  ],
];

const drivePath = /\b[A-Z]:\\(?:[^\\\n]+\\)*[^\\\s]+/g;

/** True for engine text written for people, which can be shown as it is. @param {string} text */
export function isPlainSentence(text) {
  const words = text.replace(drivePath, "file");
  return (
    /^[A-Z“][^\n]{8,600}[.!?]$/.test(words) &&
    words.split(" ").length > 2 &&
    !/os error|[\\{}<>|=]|::|\b0x|\bHK(LM|CU|EY)|\w\(\)/i.test(words)
  );
}

/** An error whose own text is safe to show, for callers that print what they catch. */
export class ReadableError extends Error {
  /** @param {Notice} problem */
  constructor(problem) {
    super(problem.message);
    this.problem = problem;
  }
  toString() {
    return this.message;
  }
}

/** @param {unknown} error */
export const errorText = (error) =>
  (error instanceof Error ? error.message : String(error ?? "")).trim();

/**
 * @param {unknown} error
 * @param {Action} action What Atrium was doing.
 * @returns {Notice}
 */
export function describeProblem(error, action) {
  if (error instanceof ReadableError) return error.problem;
  if (error instanceof SyntaxError && action === "profile")
    return { message: notAProfile };
  const text = errorText(error);
  for (const [pattern, answer] of known) {
    const match = text.match(pattern);
    if (match)
      return { message: typeof answer === "string" ? answer : answer(match) };
  }
  for (const [pattern, message] of system)
    if (pattern.test(text)) return { message, details: text };
  if (isPlainSentence(text)) return { message: text };
  return { message: unfinished[action], ...(text && { details: text }) };
}

/** Why a scanned Windows setting is unavailable, without a next step. @param {string} [issue] */
export function describeIssue(issue) {
  if (/os error (2|3)\b/.test(issue ?? ""))
    return "Not present on this version of Windows.";
  return describeProblem(issue, "setting").message;
}
