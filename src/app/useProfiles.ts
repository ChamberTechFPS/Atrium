import { useEffect, useMemo, useState } from "react";
import { setRule } from "../model.mjs";
import { esportsRules, uniqueName, withEsports } from "../recommend.mjs";
import type { SetupResult } from "../Setup";
import { stored } from "./storage.mjs";
import type { Hardware, Profile, Rules } from "./types";

const sameRules = (a: Rules, b: Rules) => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
};

/** The saved profiles and which one is active. `onSaveFailure` runs when storage is full. */
export function useProfiles(
  hw: Hardware | undefined,
  onSaveFailure: () => void,
) {
  const [profiles, setProfiles] = useState<Profile[]>(() =>
    withEsports(stored.profiles.read()),
  );
  const [chosen, setChosen] = useState(stored.activeProfile.read);
  const [oled, setOled] = useState(stored.oled.read);

  const activeIndex = profiles[chosen] ? chosen : 0;
  const saved = profiles[activeIndex];
  const isEsports = saved.preset === "esports";
  // The Esports preset has no stored rules. They follow the catalog, this PC and the display type.
  const active = useMemo<Profile>(
    () => (isEsports ? { ...saved, rules: esportsRules(oled, hw) } : saved),
    [saved, isEsports, oled, hw],
  );

  useEffect(() => {
    const kept =
      stored.profiles.write(profiles) &&
      stored.activeProfile.write(activeIndex);
    if (!kept) onSaveFailure();
  }, [profiles, activeIndex]);

  /** Adds a profile under a free name, activates it and returns that name. */
  function add(profile: Profile): string {
    const name = uniqueName(profiles, profile.name);
    setProfiles([...profiles, { ...profile, name }]);
    setChosen(profiles.length);
    return name;
  }
  /** Changes one rule. Esports stays as shipped, so editing it returns the name of a copy. */
  function setMode(key: string, mode: string): string | undefined {
    if (isEsports)
      return add({
        name: "Esports copy",
        rules: setRule(active.rules, key, mode),
      });
    setProfiles((all) =>
      all.map((profile, i) => {
        if (i !== activeIndex) return profile;
        const rules = setRule(profile.rules, key, mode);
        // An edited Playbook stays the Playbook, and the next review keeps the edit.
        if (profile.preset !== "playbook") return { name: profile.name, rules };
        const edits = key.startsWith("windows/")
          ? { ...profile.edits, [key]: mode }
          : profile.edits;
        return { ...profile, rules, edits };
      }),
    );
  }
  function remove(index: number) {
    setProfiles(profiles.filter((_, i) => i !== index));
    setChosen(index < activeIndex ? activeIndex - 1 : activeIndex);
  }
  /** Keeps the profile setup built, reusing an identical one, and activates the one picked. */
  function saveSetup(result: SetupResult) {
    const gameRules = Object.fromEntries(
      Object.entries(active.rules).filter(
        ([key]) => !key.startsWith("windows/"),
      ),
    );
    const rules = { ...gameRules, ...result.rules };
    let all = profiles;
    let personal = profiles.findIndex(
      (p) => p.preset === "personal" && sameRules(p.rules, rules),
    );
    if (personal < 0) {
      personal = profiles.length;
      const name = uniqueName(profiles, "Personalized");
      all = [...profiles, { name, rules, preset: "personal" }];
    }
    setProfiles(all);
    setChosen(
      result.esports ? all.findIndex((p) => p.preset === "esports") : personal,
    );
    setOled(result.oled);
    stored.oled.write(result.oled);
  }
  /** Keeps one profile for the Playbook questions, updates it and activates it. */
  function savePlaybook(windowsRules: Rules) {
    const index = profiles.findIndex((p) => p.preset === "playbook");
    // Its own game choices stay. A new one starts with those of the active profile.
    const gameRules = Object.fromEntries(
      Object.entries((profiles[index] ?? active).rules).filter(
        ([key]) => !key.startsWith("windows/"),
      ),
    );
    const rules = { ...gameRules, ...windowsRules };
    if (index < 0) return add({ name: "Playbook", rules, preset: "playbook" });
    setProfiles(profiles.map((p, i) => (i === index ? { ...p, rules } : p)));
    setChosen(index);
    return profiles[index].name;
  }
  return {
    profiles,
    active,
    activeIndex,
    isEsports,
    playbookEdits: profiles.find((p) => p.preset === "playbook")?.edits ?? {},
    oled,
    select: setChosen,
    add,
    remove,
    setMode,
    saveSetup,
    savePlaybook,
  };
}
