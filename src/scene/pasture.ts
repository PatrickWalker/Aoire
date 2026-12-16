import type { FieldState } from "../data/types";

/** Bright short meadow. Longer grass has not arrived yet. */
export const SLIP_AT = 0.2;

/** Brambles, bracken, and gorse start pushing in from the walls. */
export const OVERGROWN_AT = 0.6;

export const GROWTH_PREVIEWS = ["written", "kept", "slipping", "overgrown"] as const;

export type GrowthPreview = (typeof GROWTH_PREVIEWS)[number];

export type PastureStage = "kept" | "slipping" | "overgrown";

/** Levels the growth control previews on every field. */
export const PREVIEW_LEVEL: Record<Exclude<GrowthPreview, "written">, number> = {
  kept: 0,
  slipping: 0.4,
  overgrown: 0.9,
};

export function clampUntended(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function pastureStage(level: number): PastureStage {
  const value = clampUntended(level);
  if (value < SLIP_AT) return "kept";
  if (value < OVERGROWN_AT) return "slipping";
  return "overgrown";
}

/**
 * How wild the field is drawn.
 * The stored `untended` level drives it. While the farmer is working the
 * field, the pasture is drawn kept — work clears it back to bright felt
 * without erasing the stored level. A preview replaces both so the stages
 * can be compared.
 */
export function visibleUntended(field: FieldState, preview: GrowthPreview): number {
  if (preview !== "written") return PREVIEW_LEVEL[preview];
  if (field.status.includes("farmer")) return 0;
  return clampUntended(field.untended);
}

export function nextGrowthPreview(current: GrowthPreview): GrowthPreview {
  const index = GROWTH_PREVIEWS.indexOf(current);
  return GROWTH_PREVIEWS[(index + 1) % GROWTH_PREVIEWS.length];
}

export function growthPreviewLabel(preview: GrowthPreview): string {
  switch (preview) {
    case "written":
      return "growth · as written";
    case "kept":
      return "growth · kept";
    case "slipping":
      return "growth · slipping";
    case "overgrown":
      return "growth · overgrown";
  }
}

/** What the field card says about the stored pasture, preview aside. */
export function pastureLine(field: FieldState | undefined): string {
  const stored = clampUntended(field?.untended ?? 0);
  const working = field?.status.includes("farmer") ?? false;
  if (working && stored > 0) {
    return `untended ${formatUntended(stored)} · work has cleared it`;
  }
  return `untended ${formatUntended(stored)} · ${stageLabel(pastureStage(stored))}`;
}

function stageLabel(stage: PastureStage): string {
  if (stage === "slipping") return "starting to slip";
  return stage;
}

function formatUntended(level: number): string {
  const clamped = clampUntended(level);
  if (clamped === 0) return "0";
  if (clamped === 1) return "1";
  const text = clamped.toFixed(2);
  return text.endsWith("0") ? text.slice(0, -1) : text;
}
