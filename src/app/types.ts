import type { PCInfo } from "../PCSettings";
import type { Field } from "../trusted-model.mjs";

export type Rules = Record<string, string>;
export type Profile = {
  name: string;
  rules: Rules;
  preset?: string;
  /** Windows choices made by hand in the Playbook profile. They outlast new answers. */
  edits?: Rules;
};
/** A profile read from a file. `security` lists the Windows protections it asks to switch. */
export type ImportedProfile = Profile & { security: string[] };

/** One scanned setting. Windows rows also carry their catalog text. */
export type Row = Partial<PCInfo> & {
  id: string;
  name: string;
  now: string | null;
  want: string;
  values: Record<string, string>;
  supported: boolean;
  why: string;
  source?: string;
  /** Atrium applied this value and something has since changed it back. */
  reset?: boolean;
};
/** A scanned setting plus what the active profile wants to do with it. */
export type Item = Row & {
  key: string;
  mode: string;
  value: string;
  ready: boolean;
  reason: string;
};
export type Game = {
  slug: string;
  name: string;
  running: boolean;
  found: boolean;
  manual: { label: string; why: string; value: string }[];
  issue?: string;
  rows: Row[];
};
export type Hardware = {
  device?: string;
  cpu: string;
  gpus: { name: string; vramGb: number; driver: string }[];
  cores: number;
  threads: number;
  width: number;
  height: number;
  refresh: number;
  board: string;
  os: string;
  ramGb: number;
  osVersion: string;
  /** When Windows last started, in Unix seconds. */
  bootedAt?: number | null;
};
export type ReportRow = {
  id: string;
  label?: string;
  /** The setting inside a game's file. Windows rows are identified by `id` alone. */
  key?: string;
  before: string | null;
  after: string;
  status?: string;
  /** One sentence whenever the status isn't "Verified". */
  detail?: string;
};
/** One apply, as the recovery journal recorded it. */
export type Session = {
  /** Unix time in seconds. */
  at: number;
  report?: ReportRow[];
  changes: { id: string; before?: string | null; after?: string }[];
};
/** A change Atrium can't undo as things are, and what it saved from before. */
export type Blocked = { id: string; why: string; saved: string[] };
/** Everything one scan returns. */
export type Data = {
  hw: Hardware;
  windows: Row[];
  version: number;
  games: Game[];
  history: Session[];
  /** Ids of the settings and games whose original values are saved. */
  original: string[];
  /** Changes that can't be undone right now. */
  blocked: Blocked[];
  /** Something the engine has to tell the user once, such as a damaged change history. */
  notice?: string | null;
};
export type Inventory = {
  apps: [name: string, version: string, vendor: string][];
  drivers: [name: string, version: string, category: string, vendor: string][];
  startup: [name: string, scope: "PC" | "User"][];
  restart: boolean;
  /** The active power plan's GUID. Empty when unknown. */
  scheme: string;
  /** Known recording, chat and overlay apps that were running. */
  helpers: string[];
  maxHz: number | null;
  disk: [free: number, total: number] | null;
};
/** A saved scan the user trusts, for finding out later what changed. */
export type TrustedSession = {
  /** Unix time in milliseconds. */
  at: number;
  note: string;
  profile: string;
  fields: Field[];
};
export type Telemetry = {
  gpu: number | null;
  cpu: number | null;
  memory: number | null;
  free: number;
  total: number;
  source: string;
};

/** The Playbook's apps and browsers on this PC. */
export type Programs = {
  apps: string[];
  browsers: string[];
  /** Whether Windows can install a browser. */
  winget: boolean;
};
/** A newer version of Atrium. */
export type Update = { version: string; size: number; notes: string[] };

export type PageId =
  | "home"
  | "playbook"
  | "games"
  | "windows"
  | "replay"
  | "benchmark"
  | "match"
  | "monitor"
  | "history"
  | "support"
  | "settings";
export type Route =
  | { page: "playbook" | "match" | "support" | "settings" }
  | { page: "home"; section?: "checkup" }
  | { page: "games"; game?: string }
  | { page: "windows"; view?: "protected"; topic?: string; search?: string }
  /** `test` is the id of the test to open. */
  | { page: "replay"; test?: string }
  /** `exe` is the game to have ready in the recorder. */
  | { page: "benchmark"; section?: "history"; exe?: string }
  | { page: "monitor"; view?: "applications" | "drivers" }
  | { page: "history"; view?: "trusted" };

/** What a review or an apply covers. Windows and games never mix. */
export type Scope = "windows" | { game: string };
/** `setting` is a Windows setting's id, or "game/key" for one setting of a game. */
export type UndoTarget =
  | "session"
  | "originals"
  | { setting: string }
  /** Original values of these settings, whichever session changed them. */
  | { restore: string[] };
export type Dialog =
  | { kind: "review"; scope: Scope; resetsOnly?: boolean }
  | { kind: "undo"; target: UndoTarget }
  | { kind: "forget"; change: Blocked }
  | { kind: "import"; profile: ImportedProfile }
  | { kind: "remove-apps"; ids: string[] }
  | {
      kind:
        | "profiles"
        | "new-profile"
        | "studio"
        | "hardware"
        | "restart"
        | "sources"
        | "privacy";
    };
export type Destination = {
  name: string;
  /** The page it lives on, when that has a different name. */
  parent?: string;
  /** Other words people search for, including names from earlier versions. */
  aliases?: string[];
  open: Route | Dialog;
};

export type Notice = {
  /** One sentence for people: what happened and, if something failed, what to do next. */
  message: string;
  /** The engine's own words, only when the message can't stand in for them. */
  details?: string;
};
/** The result of one apply or undo. */
export type Outcome = {
  kind: "apply" | "undo";
  title: string;
  verified: number;
  total: number;
  unverified: { name: string; status: string; detail: string }[];
  notes: string[];
  details?: string;
  needs?: "restart" | "sign-out";
  canUndo: boolean;
};
