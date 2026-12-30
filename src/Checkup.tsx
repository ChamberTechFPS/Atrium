import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  ExternalLink,
  Info,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { stored } from "./app/storage.mjs";
import { findings } from "./checkup-model.mjs";
import type { Facts, Finding, Hardware } from "./checkup-model.mjs";
import "./checkup.css";

type Result = {
  found: Finding[];
  /** Everything that needed fixing since Atrium opened, so it can say when that's done. */
  problems: Set<string>;
};
type Open = (target: string) => void;

/** The result is undefined during the first check and null when the engine didn't answer. */
function useCheckup(hw: Hardware) {
  const [result, setResult] = useState<Result | null>();
  const check = useCallback(async () => {
    try {
      const found = findings(
        await invoke<Facts>("checkup"),
        hw,
        new Date(),
        stored.playbook.read()?.vbs === true,
      );
      const fixes = found.filter((f) => f.level === "fix").map((f) => f.id);
      setResult((last) => ({
        found,
        problems: new Set([...(last?.problems ?? []), ...fixes]),
      }));
    } catch {
      setResult(null);
    }
  }, [hw]);
  useEffect(() => {
    void check();
    // People come back here from Windows Settings, or after plugging in the charger.
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [check]);
  return { result, check };
}

const looks = {
  fix: { Icon: TriangleAlert, tag: "Fix" },
  consider: { Icon: Info, tag: "Optional" },
  good: { Icon: CircleCheck, tag: "Fixed" },
  unknown: { Icon: CircleDashed, tag: "" },
};

function Row({ finding, onOpen }: { finding: Finding; onOpen: Open }) {
  const [refused, setRefused] = useState(false);
  const { level, title, why, how, action } = finding;
  const { Icon, tag } = looks[level];
  function act() {
    if (!action) return;
    if ("open" in action) return onOpen(action.open);
    setRefused(false);
    invoke("open_settings", { page: action.settings }).catch(() =>
      setRefused(true),
    );
  }
  return (
    <details data-level={level} open={level === "fix"}>
      <summary>
        <Icon />
        <strong>{title}</strong>
        <small>{tag}</small>
        <ChevronRight />
      </summary>
      <div className="checkupBody">
        <div>
          <p>{why}</p>
          {how && <p>{how}</p>}
          {refused && (
            <p role="alert">
              Windows didn’t open Settings. Open it from the Start menu.
            </p>
          )}
        </div>
        {action && (
          <button onClick={act}>
            {action.label}
            {"settings" in action && <ExternalLink />}
          </button>
        )}
      </div>
    </details>
  );
}

const checks = (n: number) => `${n} ${n === 1 ? "check" : "checks"}`;

/** What needs no action, folded away: the checks that passed and the ones that couldn’t run. */
function Rest({ passed, unknown }: Record<"passed" | "unknown", Finding[]>) {
  if (!passed.length && !unknown.length) return null;
  const summary = !unknown.length
    ? `${checks(passed.length)} passed`
    : !passed.length
      ? `${checks(unknown.length)} couldn’t run`
      : `${checks(passed.length)} passed, ${unknown.length} couldn’t run`;
  return (
    <details>
      <summary>
        <Check />
        <span>{summary}</span>
        <ChevronRight />
      </summary>
      <ul>
        {[...passed, ...unknown].map(({ id, level, title, why, how }) => {
          const { Icon } = looks[level];
          return (
            <li key={id} data-level={level}>
              <Icon />
              <div>
                <strong>{title}</strong>
                <p>
                  {why} {how}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function headline(result: Result | null | undefined, fixes: number) {
  if (result === undefined)
    return { state: "checking", Icon: RefreshCw, status: "Checking your PC" };
  if (!result)
    return {
      state: "failed",
      Icon: CircleAlert,
      status: "Atrium couldn’t check this PC. Try again.",
    };
  if (fixes)
    return {
      state: "fix",
      Icon: TriangleAlert,
      status: `${fixes} ${fixes === 1 ? "thing" : "things"} to fix`,
    };
  return { state: "clear", Icon: CircleCheck, status: "Nothing to fix" };
}

/** Finds setup mistakes that hold a PC back more than any setting can win back. Read-only. */
export function Checkup({ hw, onOpen }: { hw: Hardware; onOpen: Open }) {
  const { result, check } = useCheckup(hw);
  const [checked, setChecked] = useState(false);
  const found = result?.found ?? [];
  const at = (level: Finding["level"]) =>
    found.filter((f) => f.level === level);
  const isSolved = (f: Finding) => !!result?.problems.has(f.id);
  const fixes = at("fix");
  const rows = [...fixes, ...at("good").filter(isSolved), ...at("consider")];
  const { state, Icon, status } = headline(result, fixes.length);

  async function checkAgain() {
    await check();
    setChecked(true);
    setTimeout(() => setChecked(false), 1600);
  }

  return (
    <section
      className="loungeSection checkup"
      aria-labelledby="checkup-title"
      aria-busy={state === "checking"}
      data-state={state}
    >
      <div>
        <h2 id="checkup-title">PC check-up</h2>
        <p role="status">
          <Icon />
          {status}
        </p>
        {state !== "checking" && (
          <button className="text" onClick={checkAgain}>
            {!result ? "Try again" : checked ? "Checked" : "Check again"}
          </button>
        )}
      </div>
      <div>
        {rows.map((f) => (
          <Row key={f.id + f.level} finding={f} onOpen={onOpen} />
        ))}
        <Rest
          passed={at("good").filter((f) => !isSolved(f))}
          unknown={at("unknown")}
        />
      </div>
    </section>
  );
}
