import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Download,
  FileCheck,
  ShieldCheck,
  RefreshCw,
  ClipboardList,
} from "lucide-react";
import type { Data } from "./main";
import { definitions, parseProfile, plan } from "./model.mjs";
import "./chamber.css";

type RecordInfo = {
  present: boolean;
  hasReport: boolean;
  different: boolean;
  receipt?: {
    schema?: unknown;
    version?: unknown;
    mode?: unknown;
    date?: unknown;
    options?: unknown;
  } | null;
  report?: {
    timestamp?: unknown;
    summary?: { total?: unknown; failed?: unknown; warnings?: unknown } | null;
    version?: unknown;
    manifest?: unknown;
  } | null;
};
type Choice = Data["windows"][number] & {
  key: string;
  mode: string;
  reason: string;
  ready: boolean;
  value: string;
  target?: string;
};
type Recipe = { name: string; rules: Record<string, string> };
function show(value: unknown) {
  return typeof value === "number" ||
    typeof value === "boolean" ||
    (typeof value === "string" && value.trim())
    ? String(value).slice(0, 140)
    : "Unknown";
}
function timestamp(value: unknown) {
  const d = new Date(show(value));
  return Number.isNaN(d.getTime()) ? "Date unknown" : d.toLocaleString();
}
function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}
export function Chamber({
  data,
  profile,
  onImport,
}: {
  data: Data;
  profile: string;
  onImport: (p: Recipe) => void;
}) {
  const [info, setInfo] = useState<RecordInfo>(),
    [loading, wait] = useState(false),
    [issue, warn] = useState("");
  const [hardware, includeHardware] = useState(true),
    [games, includeGames] = useState(false);
  const [recipe, stage] = useState<Recipe>(),
    [json, setJson] = useState<File>(),
    [sig, setSig] = useState<File>(),
    [checking, check] = useState(false),
    [message, say] = useState("");
  const [excluded, exclude] = useState<string[]>([]);
  async function read() {
    wait(true);
    warn("");
    setInfo(undefined);
    try {
      setInfo(await invoke<RecordInfo>("playbook"));
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void read();
  }, []);
  const rec = info?.receipt,
    report = info?.report,
    s = report?.summary;
  const failures = count(s?.failed),
    warnings = count(s?.warnings);
  const hw = data.hw;
  const output = JSON.stringify(
    {
      format: "atrium-support-1",
      version: "0.7.0",
      catalog: data.version,
      system: hardware
        ? {
            cpu: hw.cpu,
            graphics: hw.gpus.map((g) => ({ model: g.name, driver: g.driver })),
            ramGb: hw.ramGb,
            os: hw.os,
            build: hw.osVersion,
            display: [hw.width, hw.height, hw.refresh],
          }
        : undefined,
      playbook: info
        ? {
            receipt: info.present,
            report: info.hasReport,
            different: info.different,
            total: count(s?.total),
            failures,
            warnings,
          }
        : null,
      windows: {
        scanned: data.windows.length,
        unavailable: data.windows.filter((r) => !r.supported).length,
        changedBack: data.windows.filter((r) => r.reset).map((r) => r.id),
      },
      recentSessions: data.history.map((h) => ({
        changes: h.changes.length,
        verified: h.report?.filter((r) => r.status === "Verified").length,
      })),
      games: games
        ? data.games
            .filter((g) => g.found)
            .map((g) => ({
              id: g.slug,
              configIssue: !!g.issue,
              changedBack: g.rows.filter((r) => r.reset).length,
            }))
        : undefined,
    },
    null,
    2,
  );
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([output], { type: "application/json" }),
    );
    link.download = "Atrium-support.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function verify() {
    if (!json || !sig) return;
    stage(undefined);
    check(true);
    say("");
    exclude([]);
    try {
      if (json.size > 128000 || sig.size !== 512)
        throw Error("Choose a profile and its small detached signature file.");
      const bytes = async (f: File) =>
        Array.from(new Uint8Array(await f.arrayBuffer()));
      const result = await invoke<unknown>("verify_recipe", {
        content: await bytes(json),
        signature: await bytes(sig),
      });
      stage(
        parseProfile(
          typeof result === "string" ? JSON.parse(result) : result,
        ) as Recipe,
      );
    } catch (e) {
      say(e instanceof Error ? e.message : String(e));
    } finally {
      check(false);
    }
  }
  const checks: { name: string; items: Choice[] }[] = recipe
    ? [
        {
          name: "Windows",
          items: plan(
            data.windows.map((r) => ({ ...r, ...definitions[r.id] })),
            recipe.rules,
            "windows",
          ),
        },
        ...data.games.map((g) => ({
          name: g.name,
          items: plan(g.rows, recipe.rules, g.slug),
        })),
      ]
    : [];
  const known = new Set(checks.flatMap((g) => g.items.map((i) => i.key)));
  const missing = Object.keys(recipe?.rules ?? {}).filter((k) => !known.has(k));
  const details = checks.flatMap((g) =>
    g.items
      .filter(
        (i) => i.mode !== "protect" || Object.hasOwn(recipe!.rules, i.key),
      )
      .map((i) => ({ ...i, group: g.name })),
  );
  const options = rec?.options;
  return (
    <div className="chamberPage">
      <section className="panel">
        <div className="scope">
          <ClipboardList /> Playbook handoff{" "}
          <button className="text" disabled={loading} onClick={read}>
            <RefreshCw />
            Refresh records
          </button>
        </div>
        <h2>
          {loading
            ? "Checking local records…"
            : issue
              ? "Records unavailable"
              : !info?.present
                ? info?.hasReport
                  ? "Report without a receipt"
                  : "No Playbook receipt found"
                : rec?.schema !== 1 || !rec.version
                  ? "Unrecognized Playbook receipt"
                : info.hasReport && (failures === null || warnings === null || count(s?.total) === null)
                  ? "Verification report unreadable"
                : info.different
                  ? "Records differ"
                  : !info.hasReport
                    ? "Verification report missing"
                    : failures || warnings
                      ? "Review the verification report"
                      : "Installation records found"}
        </h2>
        <p>
          {issue ||
            (!info?.present
              ? "Atrium works on standard Windows too. Missing records cannot confirm how Windows was installed."
              : rec?.schema !== 1 || !rec.version || (info.hasReport && (failures === null || warnings === null || count(s?.total) === null))
                ? "Check the local deployment records and run Verify again. Atrium could not validate the format."
              : info.different
                ? "Review the installation and verification versions. Run Verify in ChamberTech PostInstall again before relying on these results."
                : !info.hasReport
                  ? "Run Verify in ChamberTech PostInstall, then refresh these records."
                  : "These results describe the last verification. Recheck after major Windows or driver updates.")}
        </p>
        {info?.present && (
          <p>
            Receipt · {show(rec?.version)} · {show(rec?.mode)} ·{" "}
            {timestamp(rec?.date)}
          </p>
        )}
        {info?.hasReport && (
          <>
            <p>
              Report · {show(report?.version)} · {timestamp(report?.timestamp)}
            </p>
            <div className="supportTotals">
              {[
                ["Checks", count(s?.total)],
                ["Failed", failures],
                ["Warnings", warnings],
              ].map(([label, n]) => (
                <div key={label}>
                  <strong>{n ?? "—"}</strong>
                  {label}
                </div>
              ))}
            </div>
            {(!!failures || !!warnings) && (
              <p>
                Open the original Verify report on this PC to inspect the
                affected items. Keep raw logs private because they can include
                device names.
              </p>
            )}
          </>
        )}
        {options != null && (
          <details>
            <summary>Installation options · local only</summary>
            <pre>{JSON.stringify(options, null, 2).slice(0, 12000)}</pre>
          </details>
        )}
      </section>
      <section className="panel">
        <div className="scope">
          <ShieldCheck /> Support report
        </div>
        <h2>Share only what you choose</h2>
        <p>
          The local profile “{profile}” stays private. This summary omits file
          paths, device names, account IDs, full logs and custom profile names.
          Hardware models can still identify a distinctive setup.
        </p>
        <div className="supportChoices">
          <label>
            <input
              type="checkbox"
              checked={hardware}
              onChange={(e) => includeHardware(e.target.checked)}
            />{" "}
            Hardware & drivers
          </label>
          <label>
            <input
              type="checkbox"
              checked={games}
              onChange={(e) => includeGames(e.target.checked)}
            />{" "}
            Detected games
          </label>
        </div>
        <details>
          <summary>Preview exported JSON</summary>
          <pre>{output}</pre>
        </details>
        <button className="primary" disabled={loading} onClick={download}>
          <Download /> Save local report
        </button>
        <p>
          Atrium sends nothing. Share the saved file with your technician only
          after reviewing it.
        </p>
      </section>
      <section className="panel">
        <div className="scope">
          <FileCheck /> Signed recommendation
        </div>
        <h2>Review a technician’s profile</h2>
        <p>
          Choose a ChamberTech profile and its corresponding signature.
          Verification checks the source. Review suitability for this PC
          separately.
        </p>
        <div className="supportChoices">
          {(["Profile JSON", "Signature"] as const).map((label, i) => (
            <label key={label}>
              {label}
              <input
                disabled={checking}
                type="file"
                accept={i ? ".sig" : ".json"}
                onChange={(e) => {
                  stage(undefined);
                  say("");
                  (i ? setSig : setJson)(e.target.files?.[0]);
                }}
              />
            </label>
          ))}
          <button disabled={checking || !json || !sig} onClick={verify}>
            {checking ? "Checking…" : "Verify & preview"}
          </button>
        </div>
        <p role="status">{message}</p>
        {recipe && (
          <>
            <h3>Verified source · {recipe.name}</h3>
            <p>
              Compare with scanned values. Defaults inherited from Atrium are
              included. Clear any choice to keep its current value. Unavailable
              and protected items stay out of the local copy.
            </p>
            {missing.length > 0 && (
              <p>
                {missing.length} unrecognized or missing choices will be left
                out.
              </p>
            )}
            <div className="recipeRows">
              {details.map((r) => (
                <label key={r.key}>
                  <input
                    type="checkbox"
                    disabled={!r.ready && r.reason !== "Already set"}
                    checked={
                      (r.ready || r.reason === "Already set") &&
                      !excluded.includes(r.key)
                    }
                    onChange={(e) =>
                      exclude(
                        e.target.checked
                          ? excluded.filter((k) => k !== r.key)
                          : [...excluded, r.key],
                      )
                    }
                  />
                  <span>
                    {r.group} · {r.name}
                    <small>
                      {r.reason}
                      {!Object.hasOwn(recipe.rules, r.key)
                        ? " · inherited"
                        : ""}
                    </small>
                  </span>
                  <span>
                    {r.values?.[r.now ?? ""] ?? r.now ?? "Unknown"}{" "}
                    {r.ready
                      ? " → " + (r.values?.[r.value] ?? r.target ?? r.value)
                      : ""}
                  </span>
                </label>
              ))}
            </div>
            <div className="supportChoices">
              <button
                className="primary"
                onClick={() => {
                  const rules = Object.fromEntries(
                    Object.entries(recipe.rules).filter(([key]) =>
                      known.has(key),
                    ),
                  );
                  for (const row of details) {
                    if (
                      excluded.includes(row.key) ||
                      (!row.ready && row.reason !== "Already set")
                    ) {
                      rules[row.key] = "protect";
                    }
                  }
                  onImport({ name: recipe.name, rules });
                  stage(undefined);
                  say(
                    "Profile handed off for review. No Windows or game settings were applied.",
                  );
                }}
              >
                Use as local profile
              </button>
              <button onClick={() => stage(undefined)}>Dismiss</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
