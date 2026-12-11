export const TOGGLE_KEYS = [
  "fog",
  "overgrowth",
  "fox",
  "mud",
  "farmer",
  "backlog",
  "motion",
] as const;

export type ToggleKey = (typeof TOGGLE_KEYS)[number];

export type Toggles = Record<ToggleKey, boolean>;

export function defaultToggles(): Toggles {
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return {
    fog: true,
    overgrowth: true,
    fox: true,
    mud: true,
    farmer: true,
    backlog: true,
    motion: !reduce,
  };
}
