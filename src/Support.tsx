import { invoke } from "@tauri-apps/api/core";
import { Download, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NoticeText } from "./app/Notices";
import { PageHeader } from "./app/PageHeader";
import { describeProblem, ReadableError } from "./app/problems.mjs";
import { saveJson } from "./app/saveJson";
import { windowsCatalog } from "./app/settingText";
import type { Data, ImportedProfile, Item, Notice } from "./app/types";
import type { Atrium } from "./app/useAtrium";
import { version } from "./app/version";
import { parseProfile, plan } from "./model.mjs";
import "./chamber.css";

/** What a ChamberTech Playbook installation left on this PC. Its fields are read as they are. */
type PlaybookRecords = {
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
  } | null;
};

export function Support({ app, data }: { app: Atrium; data: Data }) {
  const [records, setRecords] = useState<PlaybookRecords>();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<Notice>();
  async function readRecords() {
    setLoading(true);
    setProblem(undefined);
    setRecords(undefined);
    try {
      setRecords(await invoke<PlaybookRecords>("playbook"));
    } catch (error) {
      setProblem(describeProblem(error, "records"));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void readRecords();
  }, []);
  return (
    <>
      <PageHeader title="Support" />
      <div className="sheet supportPage">
        <SupportReport data={data} records={records} loading={loading} />
        <section>
          <div className="about">
            <h2>ChamberTech Playbook</h2>
            <p>The records a Playbook installation leaves on this PC.</p>
            <button className="text" disabled={loading} onClick={readRecords}>
              <RefreshCw />
              Refresh records
            </button>
          </div>
          <div>
            {records ? (
              <Playbook records={records} />
            ) : (
              <>
                <h3>
                  {loading ? "Checking local records…" : "Records unavailable"}
                </h3>
                {problem && <NoticeText notice={problem} />}
              </>
            )}
          </div>
        </section>
        <SignedRecommendation app={app} data={data} />
      </div>
    </>
  );
}

const wholeNumber = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;

/** The report's totals. Null marks a number that is missing or damaged. */
function reportTotals({ report }: PlaybookRecords) {
  return {
    total: wholeNumber(report?.summary?.total),
    failures: wholeNumber(report?.summary?.failed),
    warnings: wholeNumber(report?.summary?.warnings),
  };
}

function reportData(
  { hw, windows, games, history, version: catalog }: Data,
  records: PlaybookRecords | undefined,
  include: { hardware: boolean; games: boolean },
) {
  return {
    format: "atrium-support-1",
    version,
    catalog,
    system: include.hardware
      ? {
          cpu: hw.cpu,
          graphics: hw.gpus.map((gpu) => ({
            model: gpu.name,
            driver: gpu.driver,
          })),
          ramGb: hw.ramGb,
          os: hw.os,
          build: hw.osVersion,
          display: [hw.width, hw.height, hw.refresh],
        }
      : undefined,
    playbook: records
      ? {
          receipt: records.present,
          report: records.hasReport,
          different: records.different,
          ...reportTotals(records),
        }
      : null,
    windows: {
      scanned: windows.length,
      unavailable: windows.filter((row) => !row.supported).length,
      changedBack: windows.filter((row) => row.reset).map((row) => row.id),
    },
    recentSessions: history.map(({ changes, report }) => ({
      changes: changes.length,
      verified: report?.filter((row) => row.status === "Verified").length,
    })),
    games: include.games
      ? games
          .filter((game) => game.found)
          .map((game) => ({
            id: game.slug,
            configIssue: !!game.issue,
            changedBack: game.rows.filter((row) => row.reset).length,
          }))
      : undefined,
  };
}

function SupportReport({
  data,
  records,
  loading,
}: {
  data: Data;
  records?: PlaybookRecords;
  loading: boolean;
}) {
  const [hardware, setHardware] = useState(true);
  const [games, setGames] = useState(false);
  const report = reportData(data, records, { hardware, games });
  return (
    <section>
      <div className="about">
        <h2>Support report</h2>
        <p>
          A summary of this PC for your technician. It leaves out file paths,
          device names, account IDs, logs and your profile names. An unusual set
          of parts can still identify your PC.
        </p>
      </div>
      <div>
        <h3>Share only what you choose</h3>
        <div className="checks">
          <label>
            <input
              type="checkbox"
              checked={hardware}
              onChange={(e) => setHardware(e.target.checked)}
            />{" "}
            Hardware and drivers
          </label>
          <label>
            <input
              type="checkbox"
              checked={games}
              onChange={(e) => setGames(e.target.checked)}
            />{" "}
            Detected games
          </label>
        </div>
        <details>
          <summary>Preview the file</summary>
          <pre>{JSON.stringify(report, null, 2)}</pre>
        </details>
        <button
          className="primary"
          disabled={loading}
          onClick={() => saveJson("Atrium-support.json", report)}
        >
          <Download /> Save local report
        </button>
        <p className="afterword">
          Atrium sends nothing. Review the file, then share it yourself.
        </p>
      </div>
    </section>
  );
}

function playbookStatus(records: PlaybookRecords) {
  const { present, hasReport, different, receipt } = records;
  const { total, failures, warnings } = reportTotals(records);
  if (!present)
    return {
      title: hasReport
        ? "Report without a receipt"
        : "No Playbook installation found",
      advice:
        "This section is only for PCs set up with a ChamberTech Playbook. Atrium works the same without one.",
    };
  const unreadable =
    "Run Verify in ChamberTech PostInstall again. Atrium couldn’t read the records it left.";
  if (receipt?.schema !== 1 || !receipt.version)
    return { title: "Unrecognized Playbook receipt", advice: unreadable };
  if (!hasReport)
    return {
      title: "Verification report missing",
      advice:
        "Run Verify in ChamberTech PostInstall, then refresh these records.",
    };
  if (total === null || failures === null || warnings === null)
    return { title: "Verification report unreadable", advice: unreadable };
  if (different)
    return {
      title: "Records differ",
      advice:
        "The receipt and the report come from different versions. Run Verify in ChamberTech PostInstall again before you rely on them.",
    };
  return {
    title:
      failures || warnings
        ? "Review the verification report"
        : "Installation records found",
    advice:
      "These results describe the last verification. Run it again after a major Windows or driver update.",
  };
}

const showValue = (value: unknown) =>
  ["string", "number", "boolean"].includes(typeof value) && String(value).trim()
    ? String(value).slice(0, 140)
    : "Unknown";
function showDate(value: unknown) {
  const date = new Date(showValue(value));
  return Number.isNaN(date.getTime()) ? "Date unknown" : date.toLocaleString();
}

function Playbook({ records }: { records: PlaybookRecords }) {
  const { present, hasReport, receipt, report } = records;
  const { title, advice } = playbookStatus(records);
  const { total, failures, warnings } = reportTotals(records);
  return (
    <>
      <h3>{title}</h3>
      <p>{advice}</p>
      {hasReport && (
        <>
          <div className="supportTotals">
            {Object.entries({
              Checks: total,
              Failed: failures,
              Warnings: warnings,
            }).map(([label, count]) => (
              <div key={label}>
                <strong>{count ?? "Unknown"}</strong>
                {label}
              </div>
            ))}
          </div>
          {(!!failures || !!warnings) && (
            <p className="afterword">
              Open the original Verify report on this PC to see the affected
              items. Keep the raw logs private because they can include device
              names.
            </p>
          )}
        </>
      )}
      {(present || hasReport) && (
        <dl className="records">
          {present && (
            <>
              <dt>Receipt</dt>
              <dd>
                {showValue(receipt?.version)} · {showValue(receipt?.mode)} ·{" "}
                {showDate(receipt?.date)}
              </dd>
            </>
          )}
          {hasReport && (
            <>
              <dt>Report</dt>
              <dd>
                {showValue(report?.version)} · {showDate(report?.timestamp)}
              </dd>
            </>
          )}
        </dl>
      )}
      {receipt?.options != null && (
        <details>
          <summary>Installation options · local only</summary>
          <pre>{JSON.stringify(receipt.options, null, 2).slice(0, 12000)}</pre>
        </details>
      )}
    </>
  );
}

type RecommendedItem = Item & { group: string };
const canUse = (item: Item) => item.ready || item.reason === "Already set";

/** Every choice the recommendation makes, checked against this PC. */
function compareRecommendation(profile: ImportedProfile, data: Data) {
  const plans: { group: string; items: Item[] }[] = [
    {
      group: "Windows",
      items: plan(
        data.windows.map((row) => ({ ...row, ...windowsCatalog[row.id] })),
        profile.rules,
        "windows",
      ),
    },
    ...data.games.map((game) => ({
      group: game.name,
      items: plan(game.rows, profile.rules, game.slug),
    })),
  ];
  const all: RecommendedItem[] = plans.flatMap(({ group, items }) =>
    items.map((item) => ({ ...item, group })),
  );
  const known = new Set(all.map((item) => item.key));
  return {
    known,
    items: all.filter(
      (item) =>
        item.mode !== "protect" || Object.hasOwn(profile.rules, item.key),
    ),
    unknown: Object.keys(profile.rules).filter((key) => !known.has(key)).length,
  };
}

function SignedRecommendation({ app, data }: { app: Atrium; data: Data }) {
  const [file, setFile] = useState<File>();
  const [signature, setSignature] = useState<File>();
  const [profile, setProfile] = useState<ImportedProfile>();
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  function reset() {
    setProfile(undefined);
    setNotice(undefined);
  }
  async function verify(content: File, detached: File) {
    reset();
    setChecking(true);
    try {
      if (content.size > 128_000 || detached.size !== 512)
        throw new ReadableError({
          message:
            "Choose the profile and its .sig file. One of these is the wrong size.",
        });
      const bytes = async (source: File) =>
        Array.from(new Uint8Array(await source.arrayBuffer()));
      const verified = await invoke<unknown>("verify_recipe", {
        content: await bytes(content),
        signature: await bytes(detached),
      });
      setProfile(
        parseProfile(
          typeof verified === "string" ? JSON.parse(verified) : verified,
        ),
      );
    } catch (error) {
      setNotice(describeProblem(error, "recipe"));
    } finally {
      setChecking(false);
    }
  }
  return (
    <section>
      <div className="about">
        <h2>Signed recommendation</h2>
        <p>
          Choose the profile your ChamberTech technician sent and its signature.
          The signature proves who made it. You still decide what suits this PC.
        </p>
      </div>
      <div>
        <h3>Review a technician’s profile</h3>
        <div className="signedFiles">
          <label className="line">
            Profile
            <input
              type="file"
              accept=".json"
              disabled={checking}
              onChange={(e) => {
                reset();
                setFile(e.target.files?.[0]);
              }}
            />
          </label>
          <label className="line">
            Signature
            <input
              type="file"
              accept=".sig"
              disabled={checking}
              onChange={(e) => {
                reset();
                setSignature(e.target.files?.[0]);
              }}
            />
          </label>
        </div>
        <div className="actions">
          <button
            disabled={checking || !file || !signature}
            onClick={() => verify(file!, signature!)}
          >
            {checking ? "Checking…" : "Verify and preview"}
          </button>
        </div>
        <div role="status">{notice && <NoticeText notice={notice} />}</div>
        {profile && (
          <Recommendation
            profile={profile}
            data={data}
            use={(chosen) => {
              setProfile(undefined);
              app.open({ kind: "import", profile: chosen });
            }}
            dismiss={reset}
          />
        )}
      </div>
    </section>
  );
}

function Recommendation({
  profile,
  data,
  use,
  dismiss,
}: {
  profile: ImportedProfile;
  data: Data;
  use: (profile: ImportedProfile) => void;
  dismiss: () => void;
}) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const { items, known, unknown } = useMemo(
    () => compareRecommendation(profile, data),
    [profile, data],
  );
  const included = (item: Item) => canUse(item) && !excluded.includes(item.key);
  function chosenProfile(): ImportedProfile {
    const rules = Object.fromEntries(
      Object.entries(profile.rules).filter(([key]) => known.has(key)),
    );
    for (const item of items) if (!included(item)) rules[item.key] = "protect";
    // Security choices need their own yes, which the import dialog asks for next.
    return { ...profile, rules };
  }
  return (
    <div className="recommendation">
      <h3>Verified source · {profile.name}</h3>
      <p>
        Clear a choice to keep the current value. Unavailable and protected
        settings are left out.
        {unknown > 0 &&
          ` ${unknown === 1 ? "One choice" : unknown + " choices"} this version doesn’t know will be left out too.`}
      </p>
      <div className="rows recipeRows">
        {items.map((item) => (
          <label key={item.key}>
            <input
              type="checkbox"
              disabled={!canUse(item)}
              checked={included(item)}
              onChange={() =>
                setExcluded(
                  excluded.includes(item.key)
                    ? excluded.filter((key) => key !== item.key)
                    : [...excluded, item.key],
                )
              }
            />
            <span>
              {item.group} · {item.name}
              <small>
                {item.reason}
                {!Object.hasOwn(profile.rules, item.key) &&
                  " · Atrium’s default"}
              </small>
            </span>
            <span>
              {item.values[item.now ?? ""] ?? item.now ?? "Unknown"}
              {item.ready &&
                " → " + (item.values[item.value] ?? item.target ?? item.value)}
            </span>
          </label>
        ))}
      </div>
      <div className="actions">
        <button className="primary" onClick={() => use(chosenProfile())}>
          Use as local profile
        </button>
        <button onClick={dismiss}>Dismiss</button>
      </div>
    </div>
  );
}
