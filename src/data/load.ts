import { isLandmarkKind } from "../scene/landmarks";
import { insetInside, pointInPolygon } from "../scene/geometry";
import { quietSign, tuckPen } from "../scene/placement";
import spriteJson from "./sprites.json";
import stateJson from "./state-v3.json";
import { type Registry, drawnFarm } from "./registry";
import { reconcile } from "./shepherd";
import { TEMPLATE_FILES } from "./templates";
import {
  FIELD_STATUSES,
  type Background,
  type CounterBox,
  type FarmState,
  type FieldDef,
  type FieldDepth,
  type FieldMap,
  type FieldState,
  type FieldStatus,
  type OpenHill,
  type Point,
  type RoamSlot,
  type Sheep,
  type SceneData,
  type SpriteManifest,
  type SpriteSpec,
  type Template,
  type TextArea,
} from "./types";

const STATUS_SET = new Set<string>(FIELD_STATUSES);
const DESIGN: readonly [number, number] = [1600, 900];
const SOURCE: readonly [number, number] = [1280, 720];
const SOURCE_SCALE = DESIGN[0] / SOURCE[0];

let parsed: readonly Template[] | undefined;

/** Every template, smallest first. */
function templates(): readonly Template[] {
  parsed ??= TEMPLATE_FILES.map(parseTemplate).sort((a, b) => a.slots.length - b.slots.length);
  return parsed;
}

/**
 * Reads the state and picks the template. `requested` is a preview or
 * override, such as `?template=valley`. Without one, the state's own
 * `template` is used, and without that the field count decides.
 */
export function loadSceneData(
  requested?: string | null,
  rawState: unknown = stateJson,
  registry?: Registry | null,
): SceneData {
  return sceneFor(drawnFarm(parseFarmState(rawState), registry ?? null), parseSpriteManifest(spriteJson), requested);
}

/** The state as the farm file wrote it, before any Land Registry is applied. */
export function readFarmState(raw: unknown = stateJson): FarmState {
  return parseFarmState(raw);
}

/** How many pastures the largest template holds. */
export function maxCapacity(): number {
  const list = templates();
  return list[list.length - 1].slots.length;
}

/**
 * Slots a state needs: one per field, and enough that the highest `place`
 * has somewhere to stand.
 */
export function slotsNeeded(state: FarmState): number {
  let needed = Object.keys(state.fields).length;
  for (const field of Object.values(state.fields)) {
    if (field.place !== undefined) needed = Math.max(needed, field.place + 1);
  }
  return needed;
}

/** Throws a readable error when `raw` is not a farm state some template can draw. */
export function checkFarmState(raw: unknown): void {
  loadSceneData(null, raw);
}

/** The same farm on a different template, for previews. */
export function sceneFor(
  state: FarmState,
  sprites: SpriteManifest,
  requested?: string | null,
): SceneData {
  const count = slotsNeeded(state);
  const preview = requested ? templates().find((entry) => entry.id === requested) : undefined;
  const usable = preview && preview.slots.length >= count ? preview : undefined;

  let template: Template;
  let auto = false;
  if (usable) {
    template = usable;
  } else if (state.template) {
    const named = templates().find((entry) => entry.id === state.template);
    if (!named) {
      throw new Error(
        `state.template "${state.template}" is not a template. Use ${templates().map((entry) => entry.id).join(", ")}`,
      );
    }
    if (named.slots.length < count) {
      throw new Error(`state needs ${count} slots, but ${named.id} holds ${named.slots.length}`);
    }
    template = named;
  } else {
    auto = true;
    template = templateForCount(count);
  }
  return {
    template: {
      id: template.id,
      title: template.title,
      capacity: template.slots.length,
      sections: template.sections,
      placeholder: template.background.kind === "placeholder",
      auto,
    },
    map: standOnSlots(template, state, !usable),
    state,
    sprites,
  };
}

/** The smallest template with room for every field. */
export function templateForCount(count: number): Template {
  const found = templates().find((entry) => entry.slots.length >= count);
  if (!found) {
    const list = templates();
    const largest = list[list.length - 1];
    throw new Error(
      `state needs ${count} slots, but the largest template (${largest.id}) holds ${largest.slots.length}`,
    );
  }
  return found;
}

/** Templates for the preview control, with whether the state's fields fit. */
export function templateChoices(state: FarmState): Array<{
  id: string;
  title: string;
  capacity: number;
  fits: boolean;
}> {
  const count = slotsNeeded(state);
  return templates().map((entry) => ({
    id: entry.id,
    title: entry.title,
    capacity: entry.slots.length,
    fits: entry.slots.length >= count,
  }));
}

/**
 * Puts each state field on a slot. An explicit `slot` comes first, then a
 * key that is itself a free slot id, then the next free slot in tour order.
 * Slots left over stay open hill. A bad explicit `slot` is an error unless
 * `strict` is off, as it is when previewing another template.
 */
function standOnSlots(template: Template, state: FarmState, strict: boolean): FieldMap {
  const bySlot = new Map<string, string>();
  const slotIds = new Set(template.slots.map((slot) => slot.id));
  const place = (slot: string, id: string): boolean => {
    if (!slotIds.has(slot) || bySlot.has(slot)) return false;
    bySlot.set(slot, id);
    return true;
  };
  const ids = Object.keys(state.fields);
  const unplaced: string[] = [];
  for (const id of ids) {
    const wanted = state.fields[id].slot;
    if (wanted === undefined) continue;
    if (!place(wanted, id) && strict) {
      throw new Error(`state.fields.${id}.slot "${wanted}" is not a free slot in ${template.id}`);
    }
  }
  const placed = (id: string) => [...bySlot.values()].includes(id);
  for (const id of ids) {
    const nth = state.fields[id].place;
    const slot = nth === undefined ? undefined : template.slots[nth];
    if (!placed(id) && slot) place(slot.id, id);
  }
  for (const id of ids) {
    if (!placed(id) && !place(id, id)) unplaced.push(id);
  }
  const free = template.slots.filter((slot) => !bySlot.has(slot.id));
  for (const id of unplaced) {
    const slot = free.shift();
    if (!slot) throw new Error(`${template.id} has no free slot for field ${id}`);
    bySlot.set(slot.id, id);
  }

  const fields: FieldDef[] = [];
  const openSlots: FieldDef[] = [];
  for (const slot of template.slots) {
    const id = bySlot.get(slot.id);
    if (id === undefined) {
      openSlots.push(slot);
      continue;
    }
    fields.push({ ...slot, id, slot: slot.id, name: state.fields[id].name ?? slot.name });
  }
  return {
    canvas: template.canvas,
    world: [template.canvas[0] * template.sections, template.canvas[1]],
    sections: template.sections,
    sourceScale: template.sourceScale,
    background: template.background,
    fields,
    openSlots,
    openHill: template.openHill,
    counter: template.counter,
    foregroundTop: template.foregroundTop,
  };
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

function parseFarmState(raw: unknown): FarmState {
  const record = asRecord(raw, "state");
  const backlog = integer(record.backlog, "state.backlog");
  const fieldsRaw = asRecord(record.fields, "state.fields");
  const fields: Record<string, FieldState> = {};
  for (const [id, value] of Object.entries(fieldsRaw)) {
    fields[id] = parseFieldState(value, `state.fields.${id}`);
  }
  const state: FarmState = { backlog, fields };
  if (record.ridge != null) {
    if (!Array.isArray(record.ridge)) throw new Error("state.ridge must be an array");
    state.ridge = record.ridge.map((entry, index) => parseSheep(entry, `state.ridge[${index}]`));
  }
  if (record.template != null) {
    if (typeof record.template !== "string") throw new Error("state.template must be a string");
    state.template = record.template;
  }
  return reconcile(state);
}

function parseSheep(raw: unknown, label: string): Sheep {
  const record = asRecord(raw, label);
  const text = (value: unknown, name: string): string => {
    if (typeof value !== "string" || !value.trim()) throw new Error(`${label}.${name} must be a non-empty string`);
    return value.trim();
  };
  const sheep: Sheep = { id: text(record.id, "id"), title: text(record.title, "title"), home: text(record.home, "home") };
  if (record.deadline != null) {
    const deadline = asRecord(record.deadline, `${label}.deadline`);
    const date = text(deadline.date, "deadline.date");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      throw new Error(`${label}.deadline.date must be YYYY-MM-DD`);
    }
    sheep.deadline = { date, why: text(deadline.why, "deadline.why") };
  }
  if (record.horizon != null) sheep.horizon = text(record.horizon, "horizon");
  if (record.stuck != null) {
    const stuck = asRecord(record.stuck, `${label}.stuck`);
    sheep.stuck = typeof stuck.note === "string" && stuck.note.trim() ? { note: stuck.note.trim() } : {};
  }
  return sheep;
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
  if (record.sheep != null) {
    if (!Array.isArray(record.sheep)) throw new Error(`${label}.sheep must be an array`);
    state.sheep = record.sheep.map((entry, index) => parseSheep(entry, `${label}.sheep[${index}]`));
  }
  if (record.name != null) {
    if (typeof record.name !== "string" || !record.name.trim()) {
      throw new Error(`${label}.name must be a non-empty string`);
    }
    state.name = record.name.trim();
  }
  if (record.slot != null) {
    if (typeof record.slot !== "string") throw new Error(`${label}.slot must be a string`);
    state.slot = record.slot;
  }
  if (record.place != null) {
    state.place = integer(record.place, `${label}.place`);
  }
  if (record.note != null) {
    if (typeof record.note !== "string") throw new Error(`${label}.note must be a string`);
    if (record.note.trim()) state.note = record.note.trim();
  }
  if (record.landmark != null) {
    if (!isLandmarkKind(record.landmark)) {
      throw new Error(`${label}.landmark is not a known landmark`);
    }
    state.landmark = record.landmark;
  }
  return state;
}

export function parseTemplate(raw: unknown): Template {
  const record = asRecord(raw, "template");
  const id = typeof record.id === "string" && record.id ? record.id : "";
  if (!id) throw new Error("template needs an id");
  const label = `template ${id}`;
  const title = typeof record.title === "string" && record.title ? record.title : id;
  const size = asRecord(record.size, `${label} size`);
  const width = positive(size.width, `${label} size.width`);
  const height = positive(size.height, `${label} size.height`);
  if (width !== SOURCE[0] || height !== SOURCE[1]) {
    throw new Error(`${label} size must be 1280\u00d7720`);
  }
  if (!Array.isArray(record.fields) || record.fields.length === 0) {
    throw new Error(`${label} has no fields`);
  }
  const sections = record.sections == null ? 1 : integer(record.sections, `${label} sections`);
  if (sections < 1) throw new Error(`${label} sections must be at least 1`);
  const world: readonly [number, number] = [DESIGN[0] * sections, DESIGN[1]];
  const slots = record.fields.map((entry, index) => parseField(entry, index, world));
  if (new Set(slots.map((slot) => slot.id)).size !== slots.length) {
    throw new Error(`${label} has two fields with the same id`);
  }
  // Without a foreground frame there is no fence to draw over the sprites.
  const frame = record.foregroundFrame
    ? asRecord(record.foregroundFrame, `${label} foreground frame`)
    : null;
  return {
    id,
    title,
    background: parseBackground(record.background, label),
    canvas: DESIGN,
    sections,
    sourceScale: SOURCE_SCALE,
    slots,
    openHill: parseOpenHill(record.openHill),
    counter: {
      x: 1236,
      y: 18,
      w: 334,
      h: 66,
    } satisfies CounterBox,
    foregroundTop: frame
      ? finite(frame.topEdgeY, "foreground top") * SOURCE_SCALE
      : DESIGN[1],
  };
}

function parseBackground(raw: unknown, label: string): Background {
  const record = asRecord(raw, `${label} background`);
  if (record.kind === "placeholder") return { kind: "placeholder" };
  if (record.kind === "painted" && typeof record.url === "string" && record.url) {
    return { kind: "painted", url: record.url };
  }
  throw new Error(`${label} background must be "placeholder", or "painted" with a url`);
}

function parseField(raw: unknown, index: number, world: readonly [number, number]): FieldDef {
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
  const preferredPen = scalePoint(pair(record.pen, `field ${id} pen`));
  const floor = parseDepth(record.depth, id) === "foreground" ? world[1] - 92 : world[1] - 18;
  const pen = tuckPen(polygon, bounds, preferredPen, scale, world, floor);
  const preferredSign = record.sign ? scalePoint(pair(record.sign, `field ${id} sign`)) : null;
  const field: FieldDef = {
    id,
    slot: id,
    order: index,
    name,
    centre: centroid(polygon),
    polygon,
    bounds,
    pen,
    roamSlots: [],
    mud: mudPoint(polygon, pen.c),
    fox: scalePoint(pair(record.foxPerch, `field ${id} fox`)),
    mist: scalePoint(pair(record.mist, `field ${id} mist`)),
    sign: quietSign(polygon, bounds, pen, preferredSign, scale, world),
    depth: parseDepth(record.depth, id),
    scale,
  };
  if (record.landmark != null) {
    field.landmark = scalePoint(pair(record.landmark, `field ${id} landmark`));
  }
  field.roamSlots = makeRoamSlots(field, world);
  return field;
}

function parseDepth(raw: unknown, id: string): FieldDepth {
  if (raw === "far" || raw === "mid" || raw === "foreground") return raw;
  throw new Error(`field ${id} depth must be far, mid, or foreground`);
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

function makeRoamSlots(field: FieldDef, world: readonly [number, number]): RoamSlot[] {
  const slots: RoamSlot[] = [];
  const [x0, y0, x1, y1] = field.bounds;
  const inset = 34 * field.scale;
  const halfW = 52 * field.scale;
  const tries: Array<[number, number, number]> = [
    [0.34, 0.58, 8],
    [0.58, 0.54, 188],
    [0.46, 0.68, 12],
    [0.66, 0.62, 170],
    [0.4, 0.64, -6],
    [0.52, 0.6, 24],
    [0.44, 0.72, 160],
  ];
  const fits = (x: number, y: number): boolean => {
    if (x - halfW < 10 || x + halfW > world[0] - 10) return false;
    if (y < 18 || y > world[1] - 18) return false;
    if (!insetInside(x, y, inset, field.polygon)) return false;
    if (Math.hypot(x - field.pen.c[0], y - field.pen.c[1]) < field.pen.rx + 22 * field.scale) {
      return false;
    }
    if (Math.hypot(x - field.sign[0], y - field.sign[1]) < 56 * field.scale) {
      return false;
    }
    return slots.every((slot) => Math.hypot(slot.x - x, slot.y - y) > 26 * field.scale);
  };
  for (const [u, v, heading] of tries) {
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * v;
    if (!fits(x, y)) continue;
    slots.push({ x, y, heading });
    if (slots.length === 3) break;
  }
  if (slots.length === 0) {
    const fallback = fits(field.centre[0], field.centre[1])
      ? field.centre
      : pointInPolygon(field.centre[0], field.centre[1], field.polygon)
        ? field.centre
        : ([ (x0 + x1) / 2, (y0 + y1) / 2 ] as Point);
    slots.push({ x: fallback[0], y: fallback[1], heading: 0 });
  }
  while (slots.length < 3) {
    const last = slots[slots.length - 1];
    const next: Point = [last.x + 14 * field.scale, last.y + 6 * field.scale];
    if (fits(next[0], next[1])) {
      slots.push({ x: next[0], y: next[1], heading: last.heading + 20 });
    } else {
      slots.push({ x: last.x, y: last.y, heading: last.heading + 20 });
    }
  }
  return slots;
}

function mudPoint(polygon: Point[], pen: Point): Point {
  const c = centroid(polygon);
  const candidate: Point = [c[0] + (c[0] - pen[0]) * 0.35, c[1] + 18];
  if (pointInPolygon(candidate[0], candidate[1], polygon)) return candidate;
  return c;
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
