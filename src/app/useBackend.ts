import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { currentInventory, type Facts } from "../checkup-model.mjs";
import type { Inventory } from "./types";
import { usePolling, useWindowInFront } from "./useWindowActivity";

/** Installed apps, drivers and system state. Read once after every scan; `scans` counts them. */
export function useInventory(scans: number) {
  const [inventory, setInventory] = useState<Inventory>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!scans) return;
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
  }, [scans]);
  const refresh = (facts: Facts) =>
    setInventory((old) => old && currentInventory(old, facts));
  return { inventory, failed, refresh };
}

/**
 * The check-up's light read. It runs when `ready` turns true, which is after every scan and job,
 * and when people come back to Atrium, for example from Windows Settings. The facts are undefined
 * before the first read and null when the engine didn't answer.
 */
export function useFacts(ready: boolean, receive: (facts: Facts) => void) {
  const [facts, setFacts] = useState<Facts | null>();
  const latest = useRef(receive);
  useEffect(() => {
    latest.current = receive;
  });
  // The read whose answer counts. None while a job runs, because it would show half-made changes.
  const current = useRef<object>(undefined);
  const read = useCallback(async () => {
    if (!ready) return;
    const turn = (current.current = {});
    const found = await invoke<Facts>("checkup").catch(() => null);
    if (current.current !== turn) return;
    setFacts(found);
    if (found) latest.current(found);
  }, [ready]);
  useEffect(() => {
    void read();
    window.addEventListener("focus", read);
    return () => {
      current.current = undefined;
      window.removeEventListener("focus", read);
    };
  }, [read]);
  return { facts, read };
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
