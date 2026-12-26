import { isLandmarkKind } from "../scene/landmarks";
import { pointInPolygon } from "../scene/geometry";
import fieldMapJson from "./field-map.json";
import spriteJson from "./sprites.json";
import stateJson from "./state-v3.json";
import {
  FIELD_STATUSES,
  type CounterBox,
  type FarmState,
  type FieldDef,
  type FieldDepth,
  type FieldMap,
  type FieldState,
  type FieldStatus,
  type OpenHill,
  type PenSpot,
  type Point,
  type RoamSlot,
  type SceneData,
  type SpriteManifest,
  type SpriteSpec,
  type TextArea,
} from "./types";

const STATUS_SET = new Set<string>(FIELD_STATUSES);
const DESIGN: readonly [number, number] = [1600, 900];
const SOURCE: readonly [number, number] = [1280, 720];
const SOURCE_SCALE = DESIGN[0] / SOURCE[0];

export function loadSceneData(rawState: unknown = stateJson): SceneData {
  const map = parseFieldMap(fieldMapJson);
  const state = parseFarmState(rawState, map);
  const sprites = parseSpriteManifest(spriteJson);
  return { map, state, sprites };
}

export function tally(state: FarmState): { out: number; penned: number } {
  let out = 0;
  let penned = 0;
  for (const field of Object.values(state.fields)) {
    out += field.active;
    penned += field.penned;
  }
  return { out, penned };
}

export function counterLabel(state: FarmState): string {
  const counts = tally(state);
  return `${counts.out} out · ${counts.penned} penned this week`;
}

/** Throws a readable error when `raw` is not a farm state this map can draw. */
export function checkFarmState(raw: unknown): FarmState {
  return parseFarmState(raw, parseFieldMap(fieldMapJson));
}

function parseFarmState(raw: unknown, map: FieldMap): FarmState {
  const record = asRecord(raw, "state");
  const backlog = integer(record.backlog, "state.backlog");
  const fieldsRaw = asRecord(record.fields, "state.fields");
  const known = new Set(map.fields.map((field) => field.id));
  const fields: Record<string, FieldState> = {};
  for (const [id, value] of Object.entries(fieldsRaw)) {
    if (!known.has(id)) {
      throw new Error(`state.fields.${id} is not in the field map`);
    }
    fields[id] = parseFieldState(value, `state.fields.${id}`);
  }
  return { backlog, fields };
}

function parseFieldState(raw: unknown, label: string): FieldState {
  const record = asRecord(raw, label);
  const active = integer(record.active, `${label}.active`);
  const penned = integer(record.penned, `${label}.penned`);
  if (!Array.isArray(record.status)) {
    throw new Error(`${label}.status must be an array`);
  }
  let untended: number | undefined;
  if (record.untended != null) {
    untended = unitInterval(record.untended, `${label}.untended`);
  }
  const status: FieldStatus[] = [];
  record.status.forEach((entry, index) => {
    if (entry === "overgrowth") {
      untended ??= 0.85;
      return;
    }
    if (typeof entry !== "string" || !STATUS_SET.has(entry)) {
      throw new Error(`${label}.status[${index}] is not a known status`);
    }
    status.push(entry as FieldStatus);
  });
  const state: FieldState = { active, penned, untended: untended ?? 0, status };
  if (record.landmark != null) {
    if (!isLandmarkKind(record.landmark)) {
      throw new Error(`${label}.landmark is not a known landmark`);
    }
    state.landmark = record.landmark;
  }
  return state;
}

function parseFieldMap(raw: unknown): FieldMap {
  const record = asRecord(raw, "field map");
  const size = asRecord(record.size, "field map size");
  const width = positive(size.width, "field map size.width");
  const height = positive(size.height, "field map size.height");
  if (width !== SOURCE[0] || height !== SOURCE[1]) {
    throw new Error("field map size must be 1280×720");
  }
  if (!Array.isArray(record.fields) || record.fields.length === 0) {
    throw new Error("field map has no fields");
  }
  const fields = record.fields.map((entry, index) => parseField(entry, index));
  const frame = record.foregroundFrame
    ? asRecord(record.foregroundFrame, "foreground frame")
    : { topEdgeY: 600 };
  return {
    canvas: DESIGN,
    sourceScale: SOURCE_SCALE,
    fields,
    openHill: parseOpenHill(record.openHill),
    counter: {
      x: 1236,
      y: 18,
      w: 334,
      h: 66,
    } satisfies CounterBox,
    foregroundTop: finite(frame.topEdgeY, "foreground top") * SOURCE_SCALE,
  };
}

function parseField(raw: unknown, index: number): FieldDef {
  const record = asRecord(raw, `field ${index}`);
  const id = typeof record.id === "string" ? record.id : "";
  const name = typeof record.name === "string" ? record.name : "";
  if (!id) throw new Error(`field ${index} needs an id`);
  if (!name) throw new Error(`field ${id} needs a name`);
  const polygon = polygonOf(record.polygon, `field ${id} polygon`).map(scalePoint);
  if (polygon.length < 3) throw new Error(`field ${id} polygon needs at least 3 points`);
  const boundsRaw = record.bounds;
  if (!Array.isArray(boundsRaw) || boundsRaw.length !== 4) {
    throw new Error(`field ${id} bounds must be [x0, y0, x1, y1]`);
  }
  const bounds = [
    finite(boundsRaw[0], `field ${id} bounds`) * SOURCE_SCALE,
    finite(boundsRaw[1], `field ${id} bounds`) * SOURCE_SCALE,
    finite(boundsRaw[2], `field ${id} bounds`) * SOURCE_SCALE,
    finite(boundsRaw[3], `field ${id} bounds`) * SOURCE_SCALE,
  ] as const;
  const scale = positive(record.scale, `field ${id} scale`);
  const penAt = scalePoint(pair(record.pen, `field ${id} pen`));
  const field: FieldDef = {
    id,
    name,
    centre: centroid(polygon),
    polygon,
    bounds,
    pen: penFrom(penAt, scale),
    roamSlots: [],
    mud: mudPoint(polygon, penAt),
    fox: scalePoint(pair(record.foxPerch, `field ${id} fox`)),
    mist: scalePoint(pair(record.mist, `field ${id} mist`)),
    sign: record.sign
      ? scalePoint(pair(record.sign, `field ${id} sign`))
      : signPoint(polygon, penAt),
    depth: parseDepth(record.depth, id),
    scale,
  };
  if (record.landmark != null) {
    field.landmark = scalePoint(pair(record.landmark, `field ${id} landmark`));
  }
  field.roamSlots = makeRoamSlots(field);
  return field;
}

function parseDepth(raw: unknown, id: string): FieldDepth {
  if (raw === "far" || raw === "mid" || raw === "foreground") return raw;
  throw new Error(`field ${id} depth must be far, mid, or foreground`);
}

function penFrom(at: Point, fieldScale: number): PenSpot {
  const width = 390 * 0.52 * fieldScale * SOURCE_SCALE;
  const height = 210 * 0.52 * fieldScale * SOURCE_SCALE;
  return {
    c: at,
    gate: [at[0], at[1] + height * 0.04],
    rx: width * 0.34,
    ry: height * 0.22,
  };
}

function parseOpenHill(raw: unknown): OpenHill {
  const record = asRecord(raw, "open hill");
  const suggested = Array.isArray(record.suggestedSheep)
    ? record.suggestedSheep.map((point, index) =>
        scalePoint(pair(point, `open hill sheep ${index}`)),
      )
    : [];
  return {
    polygon: polygonOf(record.polygon, "open hill polygon").map(scalePoint),
    scale: positive(record.scale, "open hill scale"),
    alpha: unitInterval(record.alpha, "open hill alpha"),
    suggestedSheep: suggested,
  };
}

function parseSpriteManifest(raw: unknown): SpriteManifest {
  const record = asRecord(raw, "sprite manifest");
  const spritesRaw = asRecord(record.sprites, "sprite manifest sprites");
  const sprites: Record<string, SpriteSpec> = {};
  for (const [file, value] of Object.entries(spritesRaw)) {
    const spec = asRecord(value, `sprite ${file}`);
    const anchor = spec.anchor;
    if (!Array.isArray(anchor) || anchor.length !== 2) {
      throw new Error(`sprite ${file} anchor must be [x, y]`);
    }
    const width = positive(spec.width, `sprite ${file} width`);
    const baseScale = positive(spec.baseScale, `sprite ${file} baseScale`);
    const parsed: SpriteSpec = {
      file,
      width,
      height: positive(spec.height, `sprite ${file} height`),
      anchor: [
        finite(anchor[0], `sprite ${file} anchor`),
        finite(anchor[1], `sprite ${file} anchor`),
      ],
      displayWidth: width * baseScale * SOURCE_SCALE,
      baseScale,
      role: typeof spec.role === "string" ? spec.role : file,
    };
    if (typeof spec.textArea === "string") {
      parsed.textArea = parseTextArea(spec.textArea, file);
    }
    sprites[file] = parsed;
  }
  return { designFrame: DESIGN, sprites };
}

function parseTextArea(raw: string, file: string): TextArea {
  const match = raw.match(/x\s*(\d+)\s*-\s*(\d+).*y\s*(\d+)\s*-\s*(\d+)/i);
  if (!match) throw new Error(`sprite ${file} textArea is not readable`);
  const x0 = Number(match[1]);
  const x1 = Number(match[2]);
  const y0 = Number(match[3]);
  const y1 = Number(match[4]);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function makeRoamSlots(field: FieldDef): RoamSlot[] {
  const slots: RoamSlot[] = [];
  const [x0, y0, x1, y1] = field.bounds;
  const tries: Array<[number, number, number]> = [
    [0.28, 0.42, 8],
    [0.62, 0.38, 188],
    [0.46, 0.68, 12],
    [0.72, 0.62, 170],
    [0.34, 0.58, -6],
  ];
  for (const [u, v, heading] of tries) {
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * v;
    if (!pointInPolygon(x, y, field.polygon)) continue;
    if (Math.hypot(x - field.pen.c[0], y - field.pen.c[1]) < field.pen.rx + 18) continue;
    slots.push({ x, y, heading });
    if (slots.length === 3) break;
  }
  if (slots.length === 0) {
    slots.push({ x: field.centre[0], y: field.centre[1], heading: 0 });
  }
  while (slots.length < 3) {
    const last = slots[slots.length - 1];
    slots.push({ x: last.x + 12, y: last.y + 6, heading: last.heading + 20 });
  }
  return slots;
}

function mudPoint(polygon: Point[], pen: Point): Point {
  const c = centroid(polygon);
  const candidate: Point = [c[0] + (c[0] - pen[0]) * 0.35, c[1] + 18];
  if (pointInPolygon(candidate[0], candidate[1], polygon)) return candidate;
  return c;
}

function signPoint(polygon: Point[], pen: Point): Point {
  const c = centroid(polygon);
  const candidate: Point = [pen[0] - 70, pen[1] + 8];
  if (pointInPolygon(candidate[0], candidate[1], polygon)) return candidate;
  return [c[0] - 40, c[1] + 10];
}

function centroid(polygon: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const point of polygon) {
    x += point[0];
    y += point[1];
  }
  return [x / polygon.length, y / polygon.length];
}

function scalePoint(point: Point): Point {
  return [point[0] * SOURCE_SCALE, point[1] * SOURCE_SCALE];
}

function polygonOf(raw: unknown, label: string): Point[] {
  if (!Array.isArray(raw)) throw new Error(`${label} must be an array`);
  return raw.map((point, index) => pair(point, `${label}[${index}]`));
}

function pair(raw: unknown, label: string): [number, number] {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new Error(`${label} must be a pair of numbers`);
  }
  return [finite(raw[0], label), finite(raw[1], label)];
}

function asRecord(raw: unknown, label: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${label} must be an object`);
  }
  return raw as Record<string, unknown>;
}

function finite(raw: unknown, label: string): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new Error(`${label} must be a finite number`);
  }
  return raw;
}

function positive(raw: unknown, label: string): number {
  const value = finite(raw, label);
  if (value <= 0) throw new Error(`${label} must be greater than 0`);
  return value;
}

function unitInterval(raw: unknown, label: string): number {
  const value = finite(raw, label);
  if (value < 0 || value > 1) {
    throw new Error(`${label} must be from 0 to 1`);
  }
  return value;
}

function integer(raw: unknown, label: string): number {
  const value = finite(raw, label);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be an integer of at least 0`);
  }
  return value;
}
