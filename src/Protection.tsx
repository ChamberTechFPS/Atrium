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
        <div>
          <h2>
            <ShieldCheck /> Protected features
          </h2>
          <p>
            Skip these Windows changes across all profiles, including Esports
            and imports. Protections stay on this PC. Use Recovery to undo
            earlier changes.
          </p>
        </div>
        {onCopy && (
          <button
            className="quiet"
            disabled={!conflicts.size}
            onClick={() => onCopy(filteredRules(rules, ids))}
          >
            <Copy />
            Save filtered copy
          </button>
        )}
      </div>
      <p aria-live="polite">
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
      <div className="guardGrid">
        {featureRules.map((f) => {
          const active = ids.includes(f.id);
          return (
            <article className="panel" key={f.id}>
              <button
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => toggle(f.id)}
              >
                <strong>{f.name}</strong>
                <span>{active ? "Protected" : "Off"}</span>
              </button>
              <p>{f.detail}</p>
              <details>
                <summary>
                  <ChevronDown /> {f.settings.length} related settings
                </summary>
                {f.settings.map((id) => (
                  <div key={id}>
                    {definitions[id].name}
                    {selected(id) && (
                      <small>
                        {conflicts.has(id) ? "Excluded" : "In profile"}
                      </small>
                    )}
                  </div>
                ))}
              </details>
            </article>
          );
        })}
      </div>
      {onCopy && (
        <p>
          A filtered copy leaves the excluded settings out even if you turn
          protection off later. The original profile stays available.
        </p>
      )}
    </section>
  );
}
