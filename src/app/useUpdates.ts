import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { stored } from "./storage.mjs";
import type { Update } from "./types";

/** Newer versions of Atrium. Looks once after the first scan, unless that is switched off. */
export function useUpdates(ready: boolean) {
  const [offer, setOffer] = useState<Update | null>(null);
  const [automatic, setAutomatic] = useState(stored.checkUpdates.read);
  const looked = useRef(false);

  async function check() {
    const found = await invoke<Update | null>("check_update");
    setOffer(found);
    return found;
  }
  useEffect(() => {
    if (!ready || !automatic || looked.current) return;
    looked.current = true;
    // Being offline is no news. The button in Settings says why a check failed.
    check().catch(() => {});
  }, [ready, automatic]);

  return {
    offer,
    check,
    automatic,
    setAutomatic(next: boolean) {
      // Switching it on should not contact anyone by itself. The next launch does.
      looked.current = true;
      setAutomatic(next);
      stored.checkUpdates.write(next);
    },
  };
}
