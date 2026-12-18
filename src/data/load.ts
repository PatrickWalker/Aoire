import { isLandmarkKind } from "../scene/landmarks";
import fieldMapJson from "./field-map.json";
import spriteJson from "./sprites.json";
import stateJson from "./state-v3.json";
import {
  FIELD_STATUSES,
  type CounterBox,
  type Cottage,
  type FarmState,
  type FieldDef,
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
} from "./types";

const STATUS_SET = new Set<string>(FIELD_STATUSES);

export function loadSceneData(): SceneData {
  const map = parseFieldMap(fieldMapJson);
  const state = parseFarmState(stateJson, map);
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
      // Older states used a binary flag. A missing level becomes plainly overgrown.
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
  const canvas = pair(record.canvas, "field map canvas");
  if (canvas[0] < 2 || canvas[1] < 2) {
    throw new Error("field map canvas must be at least 2×2");
  }
  const fieldsRaw = asRecord(record.fields, "field map fields");
  const fields = Object.entries(fieldsRaw).map(([id, value]) =>
    parseField(id, value),
  );
  if (fields.length === 0) {
    throw new Error("field map has no fields");
  }
  return {
    canvas,
    fields,
    cottage: parseCottage(record.cottage),
    openHill: parseOpenHill(record.open_hill),
    counter: parseCounter(record.counter),
  };
}

function parseField(id: string, raw: unknown): FieldDef {
  const label = `field ${id}`;
  const record = asRecord(raw, label);
  const name = typeof record.name === "string" ? record.name : "";
  if (!name) throw new Error(`${label} needs a name`);
  const polygon = polygonOf(record.polygon, `${label} polygon`);
  if (polygon.length < 3) throw new Error(`${label} polygon needs at least 3 points`);
  const field: FieldDef = {
    id,
    name,
    centre: pair(record.centre, `${label} centre`),
    polygon,
    pen: parsePen(record.pen, label),
    roamSlots: parseSlots(record.roam_slots, label),
  };
  if (record.landmark != null) {
    field.landmark = pair(record.landmark, `${label} landmark`);
  }
  if (record.mud != null) field.mud = pair(record.mud, `${label} mud`);
  if (record.fox != null) field.fox = pair(record.fox, `${label} fox`);
  return field;
}

function parsePen(raw: unknown, label: string): PenSpot {
  const record = asRecord(raw, `${label} pen`);
  const rx = positive(record.rx, `${label} pen.rx`);
  const ry = positive(record.ry, `${label} pen.ry`);
  if (typeof record.drawn_in_bg !== "boolean") {
    throw new Error(`${label} pen.drawn_in_bg must be a boolean`);
  }
  return {
    c: pair(record.c, `${label} pen centre`),
    gate: pair(record.gate, `${label} pen gate`),
    rx,
    ry,
    drawnInBg: record.drawn_in_bg,
  };
}

function parseSlots(raw: unknown, label: string): RoamSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`${label} needs roam slots`);
  }
  return raw.map((entry, index) => {
    if (!Array.isArray(entry) || entry.length < 3) {
      throw new Error(`${label} roam slot ${index} must be [x, y, heading]`);
    }
    return {
      x: finite(entry[0], `${label} roam slot ${index} x`),
      y: finite(entry[1], `${label} roam slot ${index} y`),
      heading: finite(entry[2], `${label} roam slot ${index} heading`),
    };
  });
}

function parseCottage(raw: unknown): Cottage {
  const record = asRecord(raw, "cottage");
  const bbox = record.bbox;
  if (!Array.isArray(bbox) || bbox.length !== 4) {
    throw new Error("cottage.bbox must be [x0, y0, x1, y1]");
  }
  return {
    bbox: [
      finite(bbox[0], "cottage.bbox"),
      finite(bbox[1], "cottage.bbox"),
      finite(bbox[2], "cottage.bbox"),
      finite(bbox[3], "cottage.bbox"),
    ],
    centre: pair(record.centre, "cottage centre"),
    chimney: pair(record.chimney, "cottage chimney"),
  };
}

function parseOpenHill(raw: unknown): OpenHill {
  const record = asRecord(raw, "open hill");
  const polygon = polygonOf(record.polygon, "open hill polygon");
  if (!Array.isArray(record.exclude_rects)) {
    throw new Error("open hill exclude_rects must be an array");
  }
  const excludeRects = record.exclude_rects.map((rect, index) => {
    if (!Array.isArray(rect) || rect.length !== 4) {
      throw new Error(`open hill exclude rect ${index} must have 4 numbers`);
    }
    return [
      finite(rect[0], "exclude rect"),
      finite(rect[1], "exclude rect"),
      finite(rect[2], "exclude rect"),
      finite(rect[3], "exclude rect"),
    ] as const;
  });
  return { polygon, excludeRects };
}

function parseCounter(raw: unknown): CounterBox {
  const record = asRecord(raw, "counter");
  return {
    x: finite(record.x, "counter.x"),
    y: finite(record.y, "counter.y"),
    w: positive(record.w, "counter.w"),
    h: positive(record.h, "counter.h"),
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
    sprites[file] = {
      file,
      width: positive(spec.width, `sprite ${file} width`),
      height: positive(spec.height, `sprite ${file} height`),
      anchor: [
        finite(anchor[0], `sprite ${file} anchor`),
        finite(anchor[1], `sprite ${file} anchor`),
      ],
      displayWidth: positive(spec.display_width, `sprite ${file} display width`),
      role: typeof spec.role === "string" ? spec.role : file,
    };
  }
  return {
    designFrame: pair(record.design_frame, "sprite manifest design frame"),
    sprites,
  };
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
