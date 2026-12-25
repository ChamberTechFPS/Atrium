import {
  BadgeCheck,
  CircleQuestionMark,
  Crosshair,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { countEvidence, evidenceLevels } from "./evidence.mjs";
import "./evidence.css";

const icons: Record<string, LucideIcon> = {
  proven: BadgeCheck,
  situational: Crosshair,
  preference: SlidersHorizontal,
  unproven: CircleQuestionMark,
};

export function EvidenceIcon({ level }: { level: string }) {
  const Icon = icons[level];
  return <Icon className={"evidenceIcon " + level} />;
}

export function EvidenceTag({ level }: { level: string }) {
  const info = evidenceLevels.find(({ id }) => id === level);
  if (!info) return null;
  return (
    <span className={"evidence " + level} title={info.detail}>
      <EvidenceIcon level={level} />
      {info.label}
    </span>
  );
}

/** One line such as "1 proven · 3 situational · 6 preference". */
export function EvidenceCounts({ rows }: { rows: { evidence?: string }[] }) {
  return (
    <p className="evidenceCounts">
      {countEvidence(rows)
        .filter(({ count }) => count > 0)
        .map(({ id, label, count }) => (
          <span key={id} className={"evidence " + id}>
            <EvidenceIcon level={id} />
            {count} {label.toLowerCase()}
          </span>
        ))}
    </p>
  );
}
