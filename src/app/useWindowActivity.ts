import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

function subscribe(changed: () => void) {
  document.addEventListener("visibilitychange", changed);
  window.addEventListener("focus", changed);
  window.addEventListener("blur", changed);
  return () => {
    document.removeEventListener("visibilitychange", changed);
    window.removeEventListener("focus", changed);
    window.removeEventListener("blur", changed);
  };
}
/** False while the window is minimized or hidden. */
export const useWindowVisible = () =>
  useSyncExternalStore(subscribe, () => !document.hidden);

/** True only while Atrium is the window being used, so it stays idle behind a game. */
export const useWindowInFront = () =>
  useSyncExternalStore(
    subscribe,
    () => !document.hidden && document.hasFocus(),
  );

/**
 * Reads at once and again `interval` ms after each answer, only while `active`. A failed read
 * delivers undefined. Answers that arrive after polling stopped are dropped.
 */
export function usePolling<T>(
  active: boolean,
  interval: number,
  read: () => Promise<T>,
  receive: (value: T | undefined) => void,
) {
  const latest = useRef({ read, receive });
  useEffect(() => {
    latest.current = { read, receive };
  });
  useEffect(() => {
    if (!active) return;
    let live = true;
    let timer: number;
    async function poll() {
      const value = await latest.current.read().catch(() => undefined);
      if (!live) return;
      latest.current.receive(value);
      timer = window.setTimeout(poll, interval);
    }
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [active, interval]);
}
