/** A point in the 1600×900 design frame. */
export type Point = readonly [number, number];

export type FieldStatus = "farmer" | "fog" | "mud" | "fox";

export const FIELD_STATUSES: readonly FieldStatus[] = ["farmer", "fog", "mud", "fox"];

export const LANDMARK_KINDS = [
  "hawthorn",
  "cairn",
  "bench",
  "reeds",
  "standing-stone",
  "pitch-markers",
] as const;

export type LandmarkKind = (typeof LANDMARK_KINDS)[number];

export interface FieldState {
  /** Prop that makes the field recognisable by sight. */
  landmark?: LandmarkKind;
  /** Roaming sheep. The scene draws at most three. */
  active: number;
  /** Sheep shipped into the stone pen this week. */
  penned: number;
  /**
   * Neglect, from 0 (bright short meadow) to 1 (brambles in from the walls).
   * While `status` includes `farmer`, the pasture is drawn kept.
   */
  untended: number;
  status: FieldStatus[];
}

export interface FarmState {
  /** Faint, uncounted sheep on the open hill. */
  backlog: number;
  fields: Readonly<Record<string, FieldState>>;
}

export interface PenSpot {
  c: Point;
  /** Ground point at the front of the wall, where the wooden gate stands. */
  gate: Point;
  rx: number;
  ry: number;
  /** Painted into the background already. Field 6 is the exception. */
  drawnInBg: boolean;
}

export interface RoamSlot {
  x: number;
  y: number;
  /** Initial heading in degrees. 0 faces +x, clockwise on screen. */
  heading: number;
}

export interface FieldDef {
  id: string;
  name: string;
  centre: Point;
  /** Safe interior, inside the stone walls. */
  polygon: Point[];
  pen: PenSpot;
  roamSlots: RoamSlot[];
  /** Ground point for the field's landmark, when it has one. */
  landmark?: Point;
  mud?: Point;
  fox?: Point;
}

export interface Cottage {
  bbox: readonly [number, number, number, number];
  centre: Point;
  chimney: Point;
}

export interface OpenHill {
  polygon: Point[];
  /** Rectangles to keep clear, as [x0, y0, x1, y1]. */
  excludeRects: ReadonlyArray<readonly [number, number, number, number]>;
}

export interface CounterBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FieldMap {
  canvas: readonly [number, number];
  fields: readonly FieldDef[];
  cottage: Cottage;
  openHill: OpenHill;
  counter: CounterBox;
}

export interface SpriteSpec {
  file: string;
  width: number;
  height: number;
  anchor: readonly [number, number];
  displayWidth: number;
  role: string;
}

export interface SpriteManifest {
  designFrame: readonly [number, number];
  sprites: Readonly<Record<string, SpriteSpec>>;
}

export interface SceneData {
  map: FieldMap;
  state: FarmState;
  sprites: SpriteManifest;
}
