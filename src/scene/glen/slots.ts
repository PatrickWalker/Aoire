import type { FieldDef, FieldState } from "../../data/types";
import { pastureStage } from "../pasture";
import type { GlenField } from "./manifest";

/** Bands in the order a field of that condition would like them. */
const NEAR_FIRST = ["near", "middle", "far-lower", "far-upper"];
const MIDDLE_FIRST = ["middle", "far-lower", "near", "far-upper"];
const FAR_FIRST = ["far-lower", "far-upper", "middle", "near"];

function preference(state: FieldState | undefined): string[] {
  // Fields being worked, or kept, stand near. Neglected ones stand far.
  if (state?.status.includes("farmer")) return NEAR_FIRST;
  const stage = pastureStage(state?.untended ?? 0);
  if (stage === "kept") return NEAR_FIRST;
  return stage === "slipping" ? MIDDLE_FIRST : FAR_FIRST;
}

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * Gives each farm field one glen field. The answer depends only on the state,
 * so a reload puts every flock back where it was. Fields are placed in the
 * template's own order and each picks from its preferred band starting at a
 * point fixed by its id, so adding a field does not shuffle the earlier ones.
 * Fields that find no room are left out.
 */
export function assignSlots(
  fields: readonly FieldDef[],
  states: Readonly<Record<string, FieldState>>,
  slots: readonly GlenField[],
): Map<string, GlenField> {
  const taken = new Set<string>();
  const placed = new Map<string, GlenField>();
  const ordered = [...fields].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  for (const field of ordered) {
    for (const band of preference(states[field.id])) {
      const inBand = slots.filter((slot) => slot.band === band).sort((a, b) => a.centroid[0] - b.centroid[0]);
      const start = Math.floor(hash(field.id) * inBand.length);
      const pick = inBand.map((_, i) => inBand[(start + i) % inBand.length]).find((slot) => !taken.has(slot.id));
      if (pick) {
        taken.add(pick.id);
        placed.set(field.id, pick);
        break;
      }
    }
  }
  return placed;
}
