import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import type { Data, Inventory } from "./types";
import { usePolling, useWindowInFront } from "./useWindowActivity";

/** Installed apps, drivers and system state. Read once after every scan. */
export function useInventory(data?: Data) {
  const [inventory, setInventory] = useState<Inventory>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!data) return;
    let current = true;
    invoke<Inventory>("inventory").then(
      (found) => {
        if (!current) return;
        setInventory(found);
        setFailed(false);
      },
      () => {
        if (!current) return;
        setInventory(undefined);
        setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [data]);
  return { inventory, failed };
}

/** The temporary request that keeps this PC awake while a game runs. */
export function useAwakeSession(ready: boolean) {
  const [slug, setSlug] = useState("");
  const inFront = useWindowInFront();
  // The engine ends a session by itself when the game closes, so watch it while there is one.
  useEffect(() => {
    if (ready) invoke<string>("session_status").then(setSlug, () => {});
  }, [ready]);
  usePolling(
    inFront && !!slug,
    3500,
    () => invoke<string>("session_status"),
    (status) => status !== undefined && setSlug(status),
  );
  const change = async (game: string) =>
    setSlug(await invoke<string>("session", { slug: game }));
  return { slug, start: change, end: () => change("") };
}

const planNames: Record<string, string> = {
  "381b4222": "Balanced",
  "8c5e7fda": "High performance",
  a1841308: "Power saver",
  e9a42b02: "Ultimate performance",
};
/** The power plan's name, or undefined while it is unknown. */
export function powerPlan(inventory?: Inventory) {
  const id = inventory?.scheme;
  if (id) return planNames[id.slice(0, 8).toLowerCase()] ?? "Custom · " + id;
}
