import { useState } from "react";
import { ShieldCheck, ChevronDown, Copy } from "lucide-react";
import {
  featureRules,
  definitions,
  filteredRules,
  readProtections,
} from "./model.mjs";
import "./protection.css";

type Rules = Record<string, string>;
export function Protection({
  rules = {},
  onCopy,
}: { rules?: Rules; onCopy?: (rules: Rules) => void } = {}) {
  const [ids, setIds] = useState<string[]>(readProtections);
  const [error, fail] = useState("");
  const conflicts = new Set(
    featureRules
      .filter((f) => ids.includes(f.id))
      .flatMap((f) => f.settings)
      .filter(selected),
  );
  function selected(id: string) {
    const mode = rules["windows/" + id];
    return !!mode && mode !== "protect";
  }
  function toggle(id: string) {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    try {
      localStorage.setItem("protectedFeatures", JSON.stringify(next));
    } catch {
      fail(
        "Could not save this preference. Your previous protections still apply.",
      );
      return;
    }
    fail("");
    setIds(next);
    window.dispatchEvent(new Event("atrium-protection"));
  }
  return (
    <section className="featureGuard" aria-label="Protected features">
      <div className="guardTitle">
        <p>
          Atrium skips these Windows changes in every profile, including Esports
          and imports. Protections stay on this PC. Use History to undo earlier
          changes.
        </p>
        {onCopy && (
          <button
            disabled={!conflicts.size}
            title="A copy without the excluded settings, even if you turn protection off later. The original profile stays available."
            onClick={() => onCopy(filteredRules(rules, ids))}
          >
            <Copy />
            Save filtered copy
          </button>
        )}
      </div>
      <p className="guardStatus" aria-live="polite">
        {ids.length > 0 && !error && <ShieldCheck aria-hidden="true" />}
        {error ||
          (ids.length
            ? ids.length +
              " protected · " +
              conflicts.size +
              " active profile " +
              (conflicts.size === 1 ? "choice" : "choices") +
              " excluded"
            : "Choose what you want to keep. This won’t change Windows.")}
      </p>
      {featureRules.map((f) => {
        const active = ids.includes(f.id);
        return (
          <div className="guardRow" key={f.id}>
            <button
              type="button"
              role="switch"
              aria-checked={active}
              onClick={() => toggle(f.id)}
            >
              <strong>{f.name}</strong>
              <span className={active ? "switch on" : "switch"}>
                {active ? "Protected" : "Off"}
              </span>
            </button>
            <p>{f.detail}</p>
            <details>
              <summary>
                <ChevronDown aria-hidden="true" /> {f.settings.length} related
                settings
              </summary>
              <ul>
                {f.settings.map((id) => (
                  <li key={id}>
                    {definitions[id].name}
                    {selected(id) && (
                      <small>
                        {conflicts.has(id) ? "Excluded" : "In profile"}
                      </small>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        );
      })}
    </section>
  );
}
