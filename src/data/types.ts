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

export type FieldDepth = "far" | "mid" | "foreground";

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
  bounds: readonly [number, number, number, number];
  pen: PenSpot;
  roamSlots: RoamSlot[];
  /** Ground point for the field's landmark, when it has one. */
  landmark?: Point;
  mud: Point;
  fox: Point;
  mist: Point;
  sign: Point;
  depth: FieldDepth;
  /** Depth scale: far slopes ~0.55, mid ~0.7, foreground 1.0. */
  scale: number;
}

export interface OpenHill {
  polygon: Point[];
  scale: number;
  alpha: number;
  suggestedSheep: Point[];
}

export interface CounterBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FieldMap {
  canvas: readonly [number, number];
  /** Scale from the 1280×720 panorama pixels into the design frame. */
  sourceScale: number;
  fields: readonly FieldDef[];
  openHill: OpenHill;
  counter: CounterBox;
  /** Top of the foreground fence, in design pixels. Sprites stay behind it. */
  foregroundTop: number;
}

export interface TextArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteSpec {
  file: string;
  width: number;
  height: number;
  anchor: readonly [number, number];
  displayWidth: number;
  baseScale: number;
  role: string;
  textArea?: TextArea;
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
