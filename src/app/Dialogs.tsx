import { useState } from "react";
import { acceptSecurity } from "../model.mjs";
import { appNames } from "../playbook.mjs";
import { AppearanceStudio, type AppearanceState } from "../Studio";
import { hardwareParts } from "./hardware";
import { Modal } from "./Modal";
import { Privacy } from "./Privacy";
import { ProfilesDialog } from "./ProfilesDialog";
import { ReviewDialog } from "./ReviewDialog";
import { windowsCatalog } from "./settingText";
import { SourcesDialog } from "./SourcesDialog";
import type { Blocked, ImportedProfile, UndoTarget } from "./types";
import type { Atrium } from "./useAtrium";

/** Whichever dialog is open. */
export function Dialogs({
  app,
  appearance,
}: {
  app: Atrium;
  appearance: AppearanceState;
}) {
  const { dialog, closeDialog } = app;
  switch (dialog?.kind) {
    case "review":
      return (
        <ReviewDialog
          app={app}
          scope={dialog.scope}
          resetsOnly={dialog.resetsOnly}
        />
      );
    case "undo":
      return <UndoDialog app={app} target={dialog.target} />;
    case "forget":
      return <ForgetDialog app={app} change={dialog.change} />;
    case "profiles":
      return <ProfilesDialog app={app} />;
    case "new-profile":
      return <NewProfileDialog app={app} />;
    case "remove-apps":
      return <RemoveAppsDialog app={app} ids={dialog.ids} />;
    case "import":
      return <ImportDialog app={app} profile={dialog.profile} />;
    case "hardware":
      return <HardwareDialog app={app} />;
    case "restart":
      return <RestartDialog app={app} />;
    case "studio":
      return (
        <Modal
          title="Appearance Studio"
          className="utility studio"
          close={closeDialog}
        >
          <AppearanceStudio {...appearance} />
        </Modal>
      );
    case "sources":
      return <SourcesDialog app={app} />;
    case "privacy":
      return (
        <Modal title="Privacy policy" close={closeDialog}>
          <Privacy />
        </Modal>
      );
  }
}

function UndoDialog({ app, target }: { app: Atrium; target: UndoTarget }) {
  const names = app.undoSubjects(target).map(({ name }) => name);
  const subject =
    target === "session"
      ? "last session"
      : target === "originals"
        ? "original settings"
        : names.length === 1
          ? names[0]
          : names.length + " settings";
  const listed = names.slice(0, 6).join(", ");
  return (
    <Modal title={`Restore ${subject}?`} close={app.closeDialog}>
      {names.length > 1 && (
        <p>
          This covers {listed}
          {names.length > 6 && ` and ${names.length - 6} more`}.
        </p>
      )}
      {typeof target === "object" && "restore" in target && (
        <p>
          This goes back to the values from before Atrium’s first change, not
          only the latest one.
        </p>
      )}
      <p>
        Close your games first. Atrium keeps any value that something else has
        changed since, and tells you which.
      </p>
      <button className="primary" onClick={() => app.undo(target)}>
        Restore
      </button>
    </Modal>
  );
}

/** What waits for a restart. The restart itself stays with the person at the PC. */
function RestartDialog({ app }: { app: Atrium }) {
  const names = app.awaitingRestart;
  return (
    <Modal title="Restart to finish" close={app.closeDialog}>
      <p>
        Atrium wrote {names.length === 1 ? "this setting" : "these settings"},
        but Windows only starts using {names.length === 1 ? "it" : "them"} after
        a restart. Restart before you test a game.
      </p>
      <ul className="removeList">
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <p>
        Save your work, then choose Restart in the Start menu. Shut down isn’t
        enough while Fast Startup is on.
      </p>
    </Modal>
  );
}

function ForgetDialog({ app, change }: { app: Atrium; change: Blocked }) {
  return (
    <Modal
      title={`Forget the change to ${app.changeName(change.id)}?`}
      close={app.closeDialog}
    >
      <p>
        Nothing on this PC changes. Atrium deletes the values it saved for this,
        so it can’t undo the change later.
      </p>
      {change.saved.length > 0 && (
        <>
          <p>Before Atrium changed it. Note this down if you may need it:</p>
          <ul className="removeList">
            {change.saved.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </>
      )}
      <button
        className="primary"
        disabled={app.busy}
        onClick={() => app.forget(change.id)}
      >
        Forget this change
      </button>
    </Modal>
  );
}

function RemoveAppsDialog({ app, ids }: { app: Atrium; ids: string[] }) {
  return (
    <Modal
      title={
        ids.length === 1
          ? `Remove ${appNames[ids[0]]}?`
          : `Remove ${ids.length} apps?`
      }
      close={app.closeDialog}
    >
      <ul className="removeList">
        {ids.map((id) => (
          <li key={id}>{appNames[id]}</li>
        ))}
      </ul>
      <p>
        Atrium can’t undo this. Data that only exists in an app goes with it.
        You can install most of them again from the Microsoft Store.
      </p>
      <button
        className="primary"
        disabled={app.busy}
        onClick={() => app.removeApps(ids)}
      >
        Remove
      </button>
    </Modal>
  );
}

function NewProfileDialog({ app }: { app: Atrium }) {
  const [name, setName] = useState("");
  const { active } = app.profiles;
  return (
    <Modal title="New profile" close={app.closeDialog}>
      <p>
        Starts as a copy of {active.name}. Then change Windows and each game
        separately.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          app.addProfile({ name: name.trim(), rules: { ...active.rules } });
        }}
      >
        <input
          data-autofocus
          maxLength={50}
          placeholder="Profile name"
          aria-label="Profile name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary" disabled={!name.trim()}>
          Create profile
        </button>
      </form>
    </Modal>
  );
}

function ImportDialog({
  app,
  profile: { security, ...profile },
}: {
  app: Atrium;
  profile: ImportedProfile;
}) {
  const [accepted, setAccepted] = useState<string[]>([]);
  return (
    <Modal title={`Import ${profile.name}?`} close={app.closeDialog}>
      <p>
        Automatic choices adapt to this PC and protected settings stay
        untouched. Settings this version doesn’t know are ignored. Review the
        changes before you apply them.
      </p>
      {security.length > 0 && (
        <fieldset className="importSecurity">
          <legend>This profile also asks to change Windows security</legend>
          <p>
            Only allow what you understand and trust the sender with. Anything
            you leave clear stays as it is.
          </p>
          {security.map((id) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={accepted.includes(id)}
                onChange={(e) =>
                  setAccepted(
                    e.target.checked
                      ? [...accepted, id]
                      : accepted.filter((other) => other !== id),
                  )
                }
              />
              <span>
                <strong>{windowsCatalog[id]?.name ?? id}</strong>
                <small>{windowsCatalog[id]?.why}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <button
        className="primary"
        onClick={() =>
          app.addProfile({
            ...profile,
            rules: acceptSecurity(profile.rules, accepted),
          })
        }
      >
        Import profile
      </button>
    </Modal>
  );
}

function HardwareDialog({ app }: { app: Atrium }) {
  if (!app.data) return null;
  const { hw } = app.data;
  const details = [
    ["Windows", hw.os],
    ["Build", hw.osVersion],
    [
      "Device type",
      { laptop: "Laptop", desktop: "Desktop" }[hw.device ?? ""] ?? "Unknown",
    ],
    ["Motherboard", hw.board],
    ...hw.gpus
      .slice(1)
      .map((gpu) => [
        gpu.name,
        gpu.driver ? "Driver " + gpu.driver : "Unknown driver",
      ]),
  ];
  return (
    <Modal
      title="System details"
      className="utility hardware"
      close={app.closeDialog}
    >
      <p>Scanned {app.scannedAt}. Rescan after a hardware or driver change.</p>
      <dl className="facts">
        {hardwareParts(hw).map(({ label, value, detail }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value || "Unavailable"}
              {detail && <small>{detail}</small>}
            </dd>
          </div>
        ))}
        {details.map(([name, value], i) => (
          <div key={i}>
            <dt>{name}</dt>
            <dd>{value || "Unknown"}</dd>
          </div>
        ))}
      </dl>
      <p>The display shows the resolution and refresh rate Windows uses now.</p>
    </Modal>
  );
}
