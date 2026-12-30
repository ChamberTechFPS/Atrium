import {
  Activity,
  BookOpen,
  FlaskConical,
  Gamepad2,
  Headset,
  History,
  House,
  ListChecks,
  PanelLeft,
  Rewind,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { pages } from "./navigation.mjs";
import type { PageId } from "./types";
import { version } from "./version";

const icons: Record<PageId, LucideIcon> = {
  home: House,
  playbook: BookOpen,
  games: Gamepad2,
  windows: SlidersHorizontal,
  replay: Rewind,
  benchmark: FlaskConical,
  match: ListChecks,
  monitor: Activity,
  history: History,
  support: Headset,
  settings: Settings,
};

/** Slides the marker beside the current page's button. */
function useMarker(page: PageId, compact: boolean) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = nav.current!;
    const current = root.querySelector<HTMLElement>("[aria-current]")!;
    const observer = new ResizeObserver(() =>
      root.style.setProperty(
        "--marker",
        current.offsetTop + current.offsetHeight / 2 + "px",
      ),
    );
    observer.observe(current);
    return () => observer.disconnect();
  }, [page, compact]);
  return nav;
}

export function Sidebar({
  page,
  open,
  brand,
  compact,
  setCompact,
}: {
  page: PageId;
  open: (page: PageId) => void;
  brand: ReactNode;
  compact: boolean;
  setCompact: (compact: boolean) => void;
}) {
  const nav = useMarker(page, compact);
  const collapseLabel = compact ? "Expand navigation" : "Collapse navigation";
  return (
    <aside className="rail">
      <div className="railBrand">
        {brand}
        <button
          title={collapseLabel}
          aria-label={collapseLabel}
          aria-expanded={!compact}
          onClick={() => setCompact(!compact)}
        >
          <PanelLeft />
        </button>
      </div>
      <nav ref={nav} aria-label="Main navigation">
        {pages.map(({ id, name, apart }) => {
          const Icon = icons[id];
          return (
            <button
              key={id}
              className={apart ? "railItem apart" : "railItem"}
              title={compact ? name : undefined}
              aria-label={name}
              aria-current={page === id ? "page" : undefined}
              onClick={() => open(id)}
            >
              <Icon />
              <span>{name}</span>
            </button>
          );
        })}
      </nav>
      <div className="railFooter">
        <span>Atrium {version}</span>
      </div>
    </aside>
  );
}
