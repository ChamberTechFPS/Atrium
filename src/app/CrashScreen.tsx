import { Component, type ReactNode } from "react";
import { TechnicalDetails } from "./Notices";

/** Replaces a blank window when something in the interface throws. */
export class CrashScreen extends Component<
  { children: ReactNode },
  { failure?: string }
> {
  state: { failure?: string } = {};
  static getDerivedStateFromError(error: unknown) {
    return { failure: String((error as Error)?.stack ?? error) };
  }
  render() {
    const { failure } = this.state;
    if (failure === undefined) return this.props.children;
    return (
      <div className="welcome">
        <div className="intro">
          <h1>This window stopped working</h1>
          <p>
            Reload to continue. Your profiles and backups are safe. If it keeps
            happening, send the details to ChamberTech support.
          </p>
          <TechnicalDetails text={failure} />
          <button className="primary" onClick={() => location.reload()}>
            Reload Atrium
          </button>
        </div>
      </div>
    );
  }
}
