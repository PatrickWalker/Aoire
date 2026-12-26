import { LANDMARK_KINDS, type FieldDef, type LandmarkKind, type Point, type SceneData } from "../data/types";
import type { Obstacle } from "./geometry";

interface Footprint {
  rx: number;
  ry: number;
  /** How far above the ground anchor the middle of the prop sits. */
  lift: number;
}

/** Ground each landmark takes up, in design pixels. */
const FOOTPRINTS: Record<LandmarkKind, Footprint> = {
  hawthorn: { rx: 32, ry: 30, lift: 22 },
  cairn: { rx: 30, ry: 22, lift: 14 },
  bench: { rx: 32, ry: 20, lift: 12 },
  reeds: { rx: 38, ry: 22, lift: 8 },
  "standing-stone": { rx: 22, ry: 28, lift: 22 },
  "pitch-markers": { rx: 36, ry: 16, lift: 8 },
};

export interface Landmark {
  kind: LandmarkKind;
  /** Ground point the prop stands on. */
  at: Point;
  block: Extract<Obstacle, { kind: "ellipse" }>;
}

/** A field has a landmark when the state names one and the map says where. */
export function landmarkOf(field: FieldDef, data: SceneData): Landmark | null {
  const kind = data.state.fields[field.id]?.landmark;
  const at = field.landmark;
  if (!kind || !at) return null;
  if (!data.sprites.sprites[landmarkFile(kind)]) return null;
  const { rx, ry, lift } = FOOTPRINTS[kind];
  return { kind, at, block: { kind: "ellipse", c: [at[0], at[1] - lift], rx, ry } };
}

export function isLandmarkKind(value: unknown): value is LandmarkKind {
  return typeof value === "string" && (LANDMARK_KINDS as readonly string[]).includes(value);
}

/** Manifest file that replaces the drawn placeholder, once it is painted. */
export function landmarkFile(kind: LandmarkKind): string {
  return `landmark-${kind}.png`;
}
