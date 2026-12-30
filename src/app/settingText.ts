import { definitions } from "../model.mjs";
import type { Item, Row } from "./types";

/** Catalog text and metadata for each Windows setting, by id. */
export const windowsCatalog = definitions as Record<string, Partial<Row>>;

export const countSettings = (count: number) =>
  count === 1 ? "1 setting" : count + " settings";

export function formatValue(
  row: Pick<Row, "id" | "values">,
  value: string | null,
) {
  if (value == null) return "Not set";
  if (row.id === "FrameRateLimit" && value && Number.isFinite(Number(value)))
    return Number(value) === 0 ? "Unlimited" : Number(value) + " FPS";
  if (row.id === "menu-delay-off" && value && value !== "0")
    return value + " ms";
  return row.values[value] ?? value;
}

const gameNotes: Record<string, string> = {
  PreferredFeatureLevel:
    "Performance mode simplifies graphics to reduce the work your GPU does each frame.",
  PreferredRHI:
    "Fortnite’s recommended Performance mode uses DirectX 12. Changing this may require restarting the game.",
  FrameRateLimit:
    "Match the frame limit to your display’s refresh rate. This can smooth frame delivery but limits peak FPS.",
  bUseVSync:
    "Turning off V-Sync can shorten input delay. You may see horizontal tearing during fast turns.",
  LatencyTweak2:
    "NVIDIA Reflex can reduce input delay. Boost may increase power use.",
};
/** What a game setting does, or why it won't change. */
export function explainSetting(item: Item) {
  if (!item.supported)
    return (
      item.issue ??
      "Atrium couldn’t verify this setting on your PC. It will stay untouched."
    );
  if (item.reason === "Incompatible choice")
    return "Your saved choice is unavailable on this PC. Choose Automatic or keep the current value.";
  const custom = item.mode !== "auto" && item.mode !== "protect";
  if (custom && item.value !== item.want)
    return `You chose a custom value. The automatic recommendation is ${formatValue(item, item.want)}.`;
  return gameNotes[item.id] ?? item.why;
}
