import { ArrowUpRight, Cpu } from "lucide-react";
import { PCSettings } from "../PCSettings";
import { Protection } from "../Protection";
import { esportsSummary } from "../recommend.mjs";
import { formatBytes } from "./format.mjs";
import { inTopic, topics } from "./navigation.mjs";
import { PageHeader, RouteTabs } from "./PageHeader";
import type { Data, Inventory, Route } from "./types";
import { powerPlan } from "./useBackend";
import type { Atrium } from "./useAtrium";

type WindowsRoute = Extract<Route, { page: "windows" }>;

export function WindowsPage({
  app,
  data,
  route,
}: {
  app: Atrium;
  data: Data;
  route: WindowsRoute;
}) {
  const { active } = app.profiles;
  const isProtected = route.view === "protected";
  return (
    <>
      <PageHeader title="Windows">
        <RouteTabs
          label="Windows views"
          open={app.navigate}
          current={isProtected ? "Protected features" : "Windows settings"}
          tabs={{
            "Windows settings": { page: "windows" },
            "Protected features": { page: "windows", view: "protected" },
          }}
        />
        <button className="text" onClick={() => app.open({ kind: "hardware" })}>
          <Cpu />
          System details
          <ArrowUpRight />
        </button>
      </PageHeader>
      {isProtected ? (
        <Protection
          rules={active.rules}
          onCopy={(rules) =>
            app.addProfile({ name: active.name + " filtered", rules })
          }
        />
      ) : (
        <WindowsSettings app={app} data={data} route={route} />
      )}
    </>
  );
}

function WindowsSettings({
  app,
  data,
  route,
}: {
  app: Atrium;
  data: Data;
  route: WindowsRoute;
}) {
  const topic = topics.find(({ id }) => id === route.topic);
  const note = topic && topicNotes[topic.id]?.(data, app.inventory);
  return (
    <>
      <div className="pcTopics">
        <RouteTabs
          chips
          label="Windows topics"
          open={app.navigate}
          current={topic?.name ?? "All topics"}
          tabs={{
            "All topics": { page: "windows" },
            ...Object.fromEntries(
              topics.map(({ id, name }) => [
                name,
                { page: "windows", topic: id },
              ]),
            ),
          }}
        />
      </div>
      {app.profiles.isEsports && <EsportsNote app={app} />}
      {note && (
        <p className="quietNote">
          <strong>{note[0]}</strong> {note[1]}
        </p>
      )}
      <PCSettings
        app={app}
        view={topic && ((row) => inTopic(topic, row))}
        searchTerm={route.search}
      />
    </>
  );
}

function EsportsNote({ app }: { app: Atrium }) {
  const screenRule =
    app.profiles.oled === "yes" &&
    "Your OLED screen turns off after five minutes.";
  return (
    <p className="quietNote">
      <strong>Esports preset</strong> {esportsSummary(app.data?.hw)}{" "}
      {screenRule} Unproven and risky tweaks stay out. Editing it creates a
      copy.{" "}
      <button
        className="inlineLink"
        onClick={app.startSetup}
        disabled={app.busy}
      >
        Personalize
      </button>
    </p>
  );
}

/** What this PC has that matters for a topic: a title and one line. */
const topicNotes: Record<
  string,
  (data: Data, inventory?: Inventory) => [title: string, detail: string]
> = {
  cpu: ({ hw }, inventory) => [
    hw.cpu || "Processor",
    [
      hw.cores && `${hw.cores} cores · ${hw.threads} threads`,
      powerPlan(inventory) && `${powerPlan(inventory)} power plan`,
    ]
      .filter(Boolean)
      .join(" · ") || "Details unavailable",
  ],
  graphics: ({ hw }, inventory) => [
    hw.gpus[0]?.name || "Graphics",
    [
      hw.width && `${hw.width} × ${hw.height}`,
      hw.refresh && `${hw.refresh} Hz`,
      inventory?.maxHz &&
        `Windows lists up to ${inventory.maxHz} Hz at this resolution`,
    ]
      .filter(Boolean)
      .join(" · ") || "Display details unavailable",
  ],
  storage: ({ hw }, inventory) => [
    hw.ramGb ? hw.ramGb + " GB memory" : "Memory",
    inventory?.disk
      ? `${formatBytes(inventory.disk[0])} free of ${formatBytes(inventory.disk[1])} on the Windows drive`
      : "Drive capacity unavailable",
  ],
  network: () => [
    "Network and Windows Update",
    "These settings change how Windows uses your connection. They can’t predict your ping to a game server.",
  ],
  input: () => [
    "Mouse, USB and controllers",
    "Check your aim and controller bindings in practice after a change. FPS doesn’t measure input delay.",
  ],
  services: (_, inventory) => [
    "Background activity",
    [
      inventory &&
        inventory.startup.length +
          (inventory.startup.length === 1
            ? " startup entry"
            : " startup entries"),
      "Service changes can affect every account on this PC.",
    ]
      .filter(Boolean)
      .join(" · "),
  ],
  privacy: () => [
    "Privacy and security",
    "These settings change protection, diagnostics and convenience. Don’t expect more FPS from them.",
  ],
  personalization: () => [
    "Windows desktop",
    "Choose your own shortcuts, visual effects, File Explorer and taskbar preferences.",
  ],
};
