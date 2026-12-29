export const TOGGLE_KEYS = ["fog", "fox", "motion"] as const;

export type ToggleKey = (typeof TOGGLE_KEYS)[number];

export type Toggles = Record<ToggleKey, boolean>;

export function defaultToggles(): Toggles {
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { fog: true, fox: true, motion: !reduce };
}
