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

/** A deadline that is real: it has a date and a reason. No reason, no fox. */
export interface Deadline {
  /** Calendar day, YYYY-MM-DD. */
  date: string;
  /** Why it is real, in a few words. */
  why: string;
}

/** One piece of work, as a sheep. */
export interface Sheep {
  id: string;
  /** Short title. */
  title: string;
  /** What "home" (done) looks like. */
  home: string;
  deadline?: Deadline;
  /** A rough horizon, such as "this season". Not a deadline, so no fox. */
  horizon?: string;
  /** Stuck in the mud. The note says what is in the way. */
  stuck?: { note?: string };
}

export interface FieldState {
  /** Name to show, such as "Life admin". Defaults to the slot's own name. */
  name?: string;
  /** Slot in the template this field stands on. Defaults to the place, then the key, then the next free slot. */
  slot?: string;
  /**
   * The nth slot of whichever template is drawn, counting from 0. The Land
   * Registry uses it so a field keeps its pasture when it is archived next
   * door, and the farm grows into a larger template when a high place is used.
   */
  place?: number;
  /** A short line about the field, such as a theme. Shown on its card. */
  note?: string;
  /** Prop that makes the field recognisable by sight. */
  landmark?: LandmarkKind;
  /** Roaming sheep. The scene draws at most three. Counted from `sheep` once the field has one. */
  active: number;
  /**
   * The sheep out in this field, once it is shepherded by name. A field
   * without this list is a plain count. When the list is there it decides
   * `active`, the mud flag (any sheep stuck), and the fox flag (any real
   * deadline that is close or overdue).
   */
  sheep?: Sheep[];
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
  /** Template to draw. Left out, it follows the number of fields. */
  template?: string;
  /** Faint, uncounted sheep on the open hill. */
  backlog: number;
  /** Named sheep parked on the upper open ridge. Drawn with the backlog, never counted as active. */
  ridge?: Sheep[];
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
  /** The field's key in the state. For a slot in a template, the slot's own id. */
  id: string;
  /** The template slot it stands on. */
  slot: string;
  /** The slot's place in the template's order, counting from 0. */
  order: number;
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

export type Background =
  | { kind: "painted"; url: string }
  /** Drawn in code and marked as stand-in art, until the painting exists. */
  | { kind: "placeholder" };

/** A handcrafted farm layout: a background and the slots fields can stand on. */
export interface Template {
  id: string;
  title: string;
  background: Background;
  /** The 16:9 frame the camera looks through, in design pixels. */
  canvas: readonly [number, number];
  /** How many frame-wide valley sections are stitched side by side. */
  sections: number;
  sourceScale: number;
  /** Every slot, in the order unplaced fields are given them. */
  slots: readonly FieldDef[];
  openHill: OpenHill;
  counter: CounterBox;
  /** Top of the foreground fence, in design pixels. The canvas height when there is none. */
  foregroundTop: number;
}

/** A template with the state's fields standing on its slots. */
export interface FieldMap {
  /** The 16:9 frame the camera looks through, in design pixels. */
  canvas: readonly [number, number];
  /** The whole hillside: `sections` frames wide. */
  world: readonly [number, number];
  /** Frame-wide valley sections, 1 for every template but the Panorama. */
  sections: number;
  /** Scale from the template's 1280×720 source pixels into the design frame. */
  sourceScale: number;
  background: Background;
  /** Slots with a field on them. Ids are the state's keys. */
  fields: readonly FieldDef[];
  /** Slots with nothing on them: open hill, no wall, no pen, no sheep. */
  openSlots: readonly FieldDef[];
  openHill: OpenHill;
  counter: CounterBox;
  /** Top of the foreground fence, in design pixels. Sprites stay behind it. */
  foregroundTop: number;
}

export interface TemplateInfo {
  id: string;
  title: string;
  capacity: number;
  /** Frame-wide valley sections. */
  sections: number;
  placeholder: boolean;
  /** True when the template was chosen from the field count. */
  auto: boolean;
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
  template: TemplateInfo;
  map: FieldMap;
  state: FarmState;
  sprites: SpriteManifest;
}
