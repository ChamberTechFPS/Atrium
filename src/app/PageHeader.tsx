import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Route } from "./types";

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="pageTitle">
      <h1>{title}</h1>
      {children}
    </header>
  );
}

/** The tabs used last. Opening a view builds the page again, and focus returns to these. */
let pressed: string | undefined;

/** Buttons that switch between the views of one page, by name. */
export function RouteTabs({
  label,
  tabs,
  current,
  open,
  chips,
}: {
  label: string;
  tabs: Record<string, Route>;
  current: string;
  open: (route: Route) => void;
  chips?: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (pressed !== label) return;
    pressed = undefined;
    nav.current
      ?.querySelector<HTMLElement>("[aria-current]")
      ?.focus({ preventScroll: true });
  }, []);
  return (
    <nav
      ref={nav}
      className={chips ? "routeTabs chips" : "routeTabs"}
      aria-label={label}
    >
      {Object.entries(tabs).map(([name, route]) => (
        <button
          key={name}
          aria-current={name === current ? "page" : undefined}
          onClick={() => {
            pressed = label;
            open(route);
          }}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
