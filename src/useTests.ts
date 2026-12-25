import { useEffect, useState } from "react";
import { newestFirst, testsOf, type Test } from "./replay-model.mjs";
import { gamesWithRuns, loadRuns, runsChanged } from "./runs.mjs";

export type { Test };

const read = () => {
  try {
    return newestFirst(
      gamesWithRuns(Object.keys(localStorage)).flatMap((exe) =>
        testsOf(exe, loadRuns(localStorage, exe)),
      ),
    );
  } catch {
    return [];
  }
};

/** Every saved test of every game, newest first. A capture can finish while another page is open. */
export function useTests(): Test[] {
  const [tests, setTests] = useState(read);
  useEffect(() => {
    const reload = () => setTests(read());
    window.addEventListener(runsChanged, reload);
    return () => window.removeEventListener(runsChanged, reload);
  }, []);
  return tests;
}
