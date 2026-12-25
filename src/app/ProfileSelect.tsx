import type { Atrium } from "./useAtrium";

export function ProfileSelect({ app }: { app: Atrium }) {
  const { profiles, active, activeIndex, select } = app.profiles;
  return (
    <select
      className="profileSelect"
      title={active.name}
      aria-label="Active profile"
      value={activeIndex}
      onChange={(e) => select(Number(e.target.value))}
    >
      {profiles.map((profile, i) => (
        <option value={i} key={i}>
          {profile.name}
        </option>
      ))}
    </select>
  );
}
