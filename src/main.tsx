import { createRoot } from "react-dom/client";
// Later sheets refine earlier ones, so the order matters.
import "./theme.css";
import "./style.css";
import "./dashboard.css";
import "./pc.css";
import "./setup.css";
import "./lab.css";
import "./portal.css";
import "./protection.css";
import "./discovery.css";
import "./chamber.css";
import "./trusted.css";
import "./studio.css";
import "./station.css";
import "./app/shell.css";
import { App } from "./app/App";
import { Arrival } from "./app/Arrival";
import { CrashScreen } from "./app/CrashScreen";

export type { Data } from "./app/types";

createRoot(document.getElementById("root")!).render(
  <>
    <CrashScreen>
      <App />
    </CrashScreen>
    <Arrival />
  </>,
);
