import { invoke } from "@tauri-apps/api/core";
import { Cpu, Gpu, MemoryStick } from "lucide-react";
import { useEffect, useState } from "react";
import { Percent } from "../Studio";
import { chartSegments } from "./chart.mjs";
import { formatBytes } from "./format.mjs";
import { InventoryList } from "./InventoryList";
import { PageHeader, RouteTabs } from "./PageHeader";
import type { Inventory, Route, Telemetry } from "./types";
import { powerPlan } from "./useBackend";
import type { Atrium } from "./useAtrium";
import { usePolling, useWindowVisible } from "./useWindowActivity";

type MonitorRoute = Extract<Route, { page: "monitor" }>;

export function Monitor({
  app,
  view,
}: {
  app: Atrium;
  view: MonitorRoute["view"];
}) {
  const names = { applications: "Applications", drivers: "Drivers" };
  return (
    <>
      <PageHeader title="Monitor" />
      <RouteTabs
        label="Monitor views"
        open={app.navigate}
        current={view ? names[view] : "Live readings"}
        tabs={{
          "Live readings": { page: "monitor" },
          Applications: { page: "monitor", view: "applications" },
          Drivers: { page: "monitor", view: "drivers" },
        }}
      />
      {view ? (
        <InventoryList
          kind={view}
          inventory={app.inventory}
          failed={app.inventoryFailed}
        />
      ) : (
        <LiveReadings inventory={app.inventory} />
      )}
    </>
  );
}

const samples = 60;
const charts = [
  { key: "cpu", name: "CPU load", icon: Cpu },
  { key: "memory", name: "Memory in use", icon: MemoryStick },
  { key: "gpu", name: "Busiest GPU engine", icon: Gpu },
] as const;

function LiveReadings({ inventory }: { inventory?: Inventory }) {
  // One entry per second. A failed reading is undefined and a pause is null. Both break the line.
  const [series, setSeries] = useState<(Telemetry | undefined | null)[]>([]);
  const [paused, setPaused] = useState(false);
  const reading = useWindowVisible() && !paused;
  const append = (sample: Telemetry | undefined | null) =>
    setSeries((old) => [...old.slice(1 - samples), sample]);
  usePolling(reading, 1000, () => invoke<Telemetry>("telemetry"), append);
  useEffect(() => {
    if (!reading) append(null);
  }, [reading]);

  const failed = reading && series.length > 0 && series.at(-1) === undefined;
  const latest = failed ? undefined : series.filter((sample) => sample).at(-1);
  return (
    <div className="station">
      <div className="workNote">
        <span>
          <strong>
            {failed
              ? "Readings unavailable"
              : paused
                ? "Paused"
                : "System activity"}
          </strong>
          <p>
            One reading a second, last {samples} shown ·{" "}
            {latest?.source || "Power source unknown"}
          </p>
        </span>
        <button onClick={() => setPaused(!paused)}>
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
      <div className="charts">
        {charts.map(({ key, name, icon: Icon }) => (
          <Chart
            key={key}
            name={name}
            icon={<Icon />}
            values={series.map((sample) => sample?.[key])}
            latest={latest?.[key]}
            note={
              key === "memory" && latest?.total
                ? `${formatBytes(latest.free)} available of ${formatBytes(latest.total)}`
                : undefined
            }
          />
        ))}
      </div>
      <h2>Last scan</h2>
      <div className="rows">
        {[
          ["Power plan", powerPlan(inventory) ?? "Unknown"],
          [
            "Windows drive",
            inventory?.disk
              ? formatBytes(inventory.disk[0]) + " free"
              : "Unknown",
          ],
          [
            "Companion apps running",
            !inventory
              ? "Unknown"
              : inventory.helpers.join(", ") || "None found",
          ],
        ].map(([name, value]) => (
          <div key={name} className="line">
            <strong>{name}</strong>
            <span>{value}</span>
          </div>
        ))}
      </div>
      <p>
        These readings cover the whole PC. Use Benchmark for frame times in one
        game. High CPU or memory use alone doesn’t show what limits your FPS.
      </p>
    </div>
  );
}

function Chart({
  name,
  icon,
  values,
  latest,
  note,
}: {
  name: string;
  icon: React.ReactNode;
  values: (number | null | undefined)[];
  latest?: number | null;
  note?: string;
}) {
  const known = values.filter((value) => value != null);
  return (
    <div className="chart">
      <div className="scope">
        {icon}
        {name}
      </div>
      <strong>
        <Percent value={latest} />
      </strong>
      <svg viewBox="0 0 590 140" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 35H590 M0 70H590 M0 105H590"
          stroke="currentColor"
          opacity=".12"
          vectorEffect="non-scaling-stroke"
        />
        {chartSegments(values, samples).map((points) => (
          <polyline
            key={points}
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <p>
        {note ??
          (known.length
            ? `Peak ${Math.min(100, Math.max(...known)).toFixed(0)}%`
            : "No readings yet")}
      </p>
    </div>
  );
}
