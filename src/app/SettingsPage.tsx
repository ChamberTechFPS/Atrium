import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { FileButton } from "./FileButton";
import { PageHeader } from "./PageHeader";
import type { Data } from "./types";
import type { Atrium } from "./useAtrium";
import { version } from "./version";

export function SettingsPage({
  app,
  data,
  recording,
}: {
  app: Atrium;
  data: Data;
  recording: boolean;
}) {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="sheet">
        <Updates app={app} data={data} recording={recording} />
        <Section title="Look">
          <SettingsRow
            name="Appearance Studio"
            detail="Theme, accent color, animations and button sounds."
            open={() => app.open({ kind: "studio" })}
          />
        </Section>
        <Section title="Your PC">
          <SettingsRow
            name="Profiles"
            detail="Create, import, export or remove a profile."
            open={() => app.open({ kind: "profiles" })}
          />
          <SettingsRow
            name="Run setup again"
            detail="Rescan your hardware and build a new personalized profile. Your existing profiles are kept."
            open={app.startSetup}
            disabled={app.busy}
          />
        </Section>
        <Section title="Games">
          <button
            className="line"
            role="switch"
            aria-checked={app.detectGames}
            onClick={() => app.setDetectGames(!app.detectGames)}
          >
            <div className="grow">
              <strong>Automatic game detection</strong>
              <p>
                Checks for running games every seven seconds while you use
                Atrium. It stops when you switch to another window.
              </p>
            </div>
            <span className={app.detectGames ? "switch on" : "switch"}>
              {app.detectGames ? "On" : "Off"}
            </span>
          </button>
          <div className="line">
            <div className="grow">
              <strong>Import game settings from a file</strong>
              <p>
                For a PC without internet. Select catalog.json and its .sig file
                together. Atrium checks the signature before it installs.
              </p>
            </div>
            <FileButton
              accept=".json,.sig"
              multiple
              disabled={app.busy}
              onPick={app.installCatalog}
            >
              Import files
            </FileButton>
          </div>
        </Section>
        <Section title="About">
          <SettingsRow
            name="Evidence library"
            detail="The tests and documents behind Atrium’s claims."
            open={() => app.open({ kind: "sources" })}
          />
          <SettingsRow
            name="Privacy policy"
            detail="What Atrium reads and what stays on this PC."
            open={() => app.open({ kind: "privacy" })}
          />
          <p className="colophon">
            Atrium {version}
            <br />
            Created by ChamberTech
          </p>
        </Section>
      </div>
    </>
  );
}

/** A catalog's version is the moment it was made, in seconds since 1970. */
const catalogDate = (version: number) =>
  new Date(version * 1000).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Atrium itself and its game settings. Both come from GitHub and have to be signed. */
function Updates({
  app,
  data,
  recording,
}: {
  app: Atrium;
  data: Data;
  recording: boolean;
}) {
  const { offer, automatic, setAutomatic } = app.updates;
  return (
    <Section title="Updates">
      {offer && (
        <div className="line updateOffer">
          <div className="grow">
            <strong>Atrium {offer.version} is ready</strong>
            {offer.notes.length > 0 && (
              <ul>
                {offer.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            <p>
              {recording
                ? "A benchmark is running. You can update when it ends."
                : "Your settings, profiles and backups stay. Atrium closes, installs the update and opens again."}
            </p>
          </div>
          <button
            className="primary"
            disabled={app.busy || recording}
            onClick={() => app.installUpdate(offer)}
          >
            Install update
          </button>
        </div>
      )}
      <div className="line">
        <div className="grow">
          <strong>Atrium {version}</strong>
          <p>
            Looks on GitHub for a newer Atrium and newer game settings. Yours
            are from {catalogDate(data.version)}.
          </p>
        </div>
        <button
          className="quiet"
          disabled={app.busy}
          onClick={app.checkForUpdates}
        >
          Check for updates
        </button>
      </div>
      <button
        className="line"
        role="switch"
        aria-checked={automatic}
        onClick={() => setAutomatic(!automatic)}
      >
        <div className="grow">
          <strong>Look for a new version when Atrium starts</strong>
          <p>
            Asks GitHub once. Atrium sends nothing about you or this PC, and
            installs nothing until you say so.
          </p>
        </div>
        <span className={automatic ? "switch on" : "switch"}>
          {automatic ? "On" : "Off"}
        </span>
      </button>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="rows">{children}</div>
    </section>
  );
}

function SettingsRow({
  name,
  detail,
  open,
  disabled,
}: {
  name: string;
  detail: string;
  open: () => void;
  disabled?: boolean;
}) {
  return (
    <button className="line" onClick={open} disabled={disabled}>
      <div className="grow">
        <strong>{name}</strong>
        <p>{detail}</p>
      </div>
      <ChevronRight />
    </button>
  );
}
