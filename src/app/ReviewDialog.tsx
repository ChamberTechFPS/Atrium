import { Check, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PCReview, type PCInfo } from "../PCSettings";
import { Modal } from "./Modal";
import { countChanges } from "./outcome.mjs";
import { Shift } from "./Inspector";
import { explainSetting, formatValue } from "./settingText";
import type { Item, Scope } from "./types";
import type { Atrium } from "./useAtrium";

/** The last stop before an apply: every change it will make, and what it asks of the user. */
export function ReviewDialog({
  app,
  scope,
  resetsOnly,
}: {
  app: Atrium;
  scope: Scope;
  resetsOnly?: boolean;
}) {
  const [accepted, setAccepted] = useState(false);
  const items = app.pendingItems(scope, resetsOnly);
  const forWindows = scope === "windows";
  const target = forWindows
    ? "Windows"
    : (app.games.find((g) => g.slug === scope.game)?.name ?? "this game");
  const count = countChanges(items.length);
  const needsConsent =
    forWindows && items.some((item) => item.impact === "Caution");
  const needsAdmin = forWindows && items.some((item) => item.admin);
  return (
    <Modal
      title={
        items.length
          ? `${resetsOnly ? "Re-apply" : "Apply"} ${count} to ${target}?`
          : `Nothing left to apply to ${target}`
      }
      className="review"
      close={app.closeDialog}
    >
      {resetsOnly && (
        <p>
          Something changed {items.length === 1 ? "this value" : "these values"}{" "}
          after Atrium applied {items.length === 1 ? "it" : "them"}.
        </p>
      )}
      <p>
        Profile: {app.profiles.active.name}.{" "}
        {forWindows
          ? "Game files stay untouched."
          : "Windows stays untouched. The game may look different."}{" "}
        Atrium saves the current values first, so you can undo this in History.
        {forWindows &&
          " It then reads each value back. A Windows policy or a driver can still override one later."}
      </p>
      {needsAdmin && (
        <p className="adminNote">
          <ShieldCheck />
          Windows will ask for administrator access. Some of these changes
          affect every account on this PC.
        </p>
      )}
      {forWindows ? (
        <PCReview rows={items as (Item & PCInfo)[]} />
      ) : (
        items.map((item) => (
          <div className="reviewPC" key={item.key}>
            <div className="reviewHead">
              <strong>{item.name}</strong>
              <span>
                <Shift
                  from={formatValue(item, item.now)}
                  to={formatValue(item, item.value)}
                />
              </span>
            </div>
            <p>{explainSetting(item)}</p>
          </div>
        ))
      )}
      {resetsOnly && items.length > 0 && (
        <details className="explain">
          <summary>Keep a current value instead</summary>
          <p>
            Your profile then leaves that setting alone.
            {app.profiles.isEsports && " Editing Esports creates a copy."}
          </p>
          {items.map((item) => (
            <button
              key={item.key}
              className="keepCurrent"
              onClick={() => app.setMode(item.key, "protect")}
            >
              Keep current · {item.name}
            </button>
          ))}
        </details>
      )}
      <div className="reviewFoot">
        {needsConsent && (
          <label className="pcConsent">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            I’ve reviewed the cautions and understand what might stop working.
          </label>
        )}
        <button
          className="primary"
          disabled={!items.length || app.busy || (needsConsent && !accepted)}
          onClick={() => app.apply(scope, items)}
        >
          Apply and verify <Check />
        </button>
      </div>
    </Modal>
  );
}
