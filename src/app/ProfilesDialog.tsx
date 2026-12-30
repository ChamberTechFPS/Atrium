import { Download, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { esportsSummary } from "../recommend.mjs";
import { FileButton } from "./FileButton";
import { Modal } from "./Modal";
import { NoticeText } from "./Notices";
import { saveJson } from "./saveJson";
import type { Hardware, Notice, Profile } from "./types";
import type { Atrium } from "./useAtrium";

function describeProfile({ name, preset }: Profile, hw?: Hardware) {
  if (preset === "esports")
    return esportsSummary(hw) + " It ignores your setup answers.";
  if (preset === "personal")
    return "Built from your hardware and setup answers.";
  if (preset === "playbook") return "Built from your Playbook answers.";
  if (name === "Competitive")
    return "A lightweight starting point with a few Windows choices.";
  return "Your own choices.";
}

export function ProfilesDialog({ app }: { app: Atrium }) {
  const { profiles, active, activeIndex, select, remove } = app.profiles;
  const [removing, setRemoving] = useState<number>();
  const [problem, setProblem] = useState<Notice>();
  return (
    <Modal
      title="Profiles"
      className="utility profiles"
      close={app.closeDialog}
    >
      <p>
        A profile holds your Windows and game choices. Selecting or importing
        one changes nothing on this PC until you review and apply it.
      </p>
      <div className="bar">
        <button
          className="primary"
          onClick={app.startSetup}
          disabled={app.busy}
        >
          <Sparkles />
          Personalize
        </button>
        <button onClick={() => app.open({ kind: "new-profile" })}>
          <Plus />
          New profile
        </button>
        <button
          onClick={() =>
            saveJson(active.name + ".atrium.json", {
              format: 1,
              name: active.name,
              rules: Object.entries(active.rules),
            })
          }
        >
          <Download />
          Export
        </button>
        <FileButton
          accept=".json"
          onPick={async ([file]) => setProblem(await app.readProfile(file))}
        >
          <Upload />
          Import
        </FileButton>
      </div>
      <div role="status">{problem && <NoticeText notice={problem} />}</div>
      <div className="panel">
        {profiles.map((profile, i) => (
          <div className="line" key={i}>
            <div className="grow">
              <strong>{profile.name}</strong>
              <p>{describeProfile(profile, app.data?.hw)}</p>
            </div>
            {removing === i ? (
              <>
                <button
                  onClick={() => {
                    remove(i);
                    setRemoving(undefined);
                  }}
                >
                  Remove profile
                </button>
                <button onClick={() => setRemoving(undefined)}>Cancel</button>
              </>
            ) : (
              <>
                {profile.preset !== "esports" && (
                  <button
                    className="text"
                    aria-label={"Remove " + profile.name}
                    title="Remove"
                    onClick={() => setRemoving(i)}
                  >
                    <Trash2 />
                  </button>
                )}
                {i === activeIndex ? (
                  <small>Active</small>
                ) : (
                  <button
                    aria-label={"Use " + profile.name}
                    onClick={() => {
                      select(i);
                      app.closeDialog();
                    }}
                  >
                    Use
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
