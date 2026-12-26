// Shepherding: add, move, and finish named sheep. Every function takes a farm
// state and returns a new one; none touch the DOM or the network. A field that
// has a `sheep` list gets its `active` count and its mud and fox flags from
// that list (see `reconcile`), so the scene and the stored state agree.

import type { Deadline, FarmState, FieldState, FieldStatus, Sheep } from "./types";

export const TITLE_MAX = 60;
export const HOME_MAX = 140;
export const WHY_MAX = 100;
export const NOTE_MAX = 100;
export const HORIZON_MAX = 60;
/** The calm number of sheep out in one pasture. More wait on the ridge. */
export const SOFT_CAP = 3;
/** The fox comes to the wall this many days before a real deadline. */
export const FOX_DAYS = 7;

const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface NewSheep {
  title: string;
  home: string;
  deadline?: { date: string; why: string };
  horizon?: string;
}

/** Today as YYYY-MM-DD in local time. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whole days from `from` to `date`; negative once it is overdue. */
export function daysUntil(date: string, from: string = today()): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

export function foxNear(sheep: Sheep, from: string = today()): boolean {
  return sheep.deadline !== undefined && daysUntil(sheep.deadline.date, from) <= FOX_DAYS;
}

/** "due in 3 days", "due today", "2 days overdue". */
export function deadlineLabel(deadline: Deadline, from: string = today()): string {
  const days = daysUntil(deadline.date, from);
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  if (days > 1) return `due in ${days} days`;
  return days === -1 ? "1 day overdue" : `${-days} days overdue`;
}

function clean(value: unknown, label: string, max: number, required: boolean): string | undefined {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!text) {
    if (required) throw new Error(`${label} is needed`);
    return undefined;
  }
  return text.slice(0, max);
}

/** Checks a request for a new sheep and returns it cleaned, with an id. */
export function makeSheep(input: NewSheep, ids: ReadonlySet<string>): Sheep {
  const title = clean(input.title, "A title", TITLE_MAX, true)!;
  const home = clean(input.home, "What home looks like", HOME_MAX, true)!;
  const sheep: Sheep = { id: freshId(ids), title, home };
  if (input.deadline) {
    const date = input.deadline.date;
    if (!DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      throw new Error("The deadline needs a date");
    }
    const why = clean(input.deadline.why, "A reason for the deadline", WHY_MAX, true)!;
    sheep.deadline = { date, why };
  }
  const horizon = clean(input.horizon, "Horizon", HORIZON_MAX, false);
  if (horizon) sheep.horizon = horizon;
  return sheep;
}

function freshId(ids: ReadonlySet<string>): string {
  for (;;) {
    const id = `s-${Math.random().toString(36).slice(2, 8)}`;
    if (!ids.has(id)) return id;
  }
}

export function allSheepIds(state: FarmState): Set<string> {
  const ids = new Set<string>();
  for (const sheep of state.ridge ?? []) ids.add(sheep.id);
  for (const field of Object.values(state.fields)) for (const sheep of field.sheep ?? []) ids.add(sheep.id);
  return ids;
}

/**
 * Brings counts and flags in line with the sheep. Only fields with a `sheep`
 * list change. Safe to run again: it is also run at load, so a fox arrives
 * as the date comes close without anyone saving anything.
 */
export function reconcile(state: FarmState, from: string = today()): FarmState {
  let changed = false;
  const fields: Record<string, FieldState> = {};
  for (const [id, field] of Object.entries(state.fields)) {
    if (!field.sheep) {
      fields[id] = field;
      continue;
    }
    const keep = field.status.filter((flag) => flag !== "mud" && flag !== "fox");
    const status: FieldStatus[] = [...keep];
    if (field.sheep.some((sheep) => sheep.stuck)) status.push("mud");
    if (field.sheep.some((sheep) => foxNear(sheep, from))) status.push("fox");
    const same =
      field.active === field.sheep.length &&
      status.length === field.status.length &&
      status.every((flag, index) => flag === field.status[index]);
    if (same) {
      fields[id] = field;
      continue;
    }
    changed = true;
    fields[id] = { ...field, active: field.sheep.length, status };
  }
  return changed ? { ...state, fields } : state;
}

/** Sheep waiting on the open ridge, drawn with the uncounted backlog. */
export function ridgeCount(state: FarmState): number {
  return state.backlog + (state.ridge?.length ?? 0);
}

/**
 * A field that was only a count becomes a list. Each counted sheep gets a
 * plain name to rename later, and a mud flag sticks one of them. A fox flag
 * is dropped: a fox needs a real deadline, and a count has none to show.
 */
export function shepherded(field: FieldState, fieldId: string): FieldState {
  if (field.sheep) return field;
  const sheep: Sheep[] = [];
  for (let index = 0; index < field.active; index++) {
    const made: Sheep = {
      id: `legacy-${fieldId}-${index}`,
      title: field.active === 1 ? "Unnamed sheep" : `Unnamed sheep ${index + 1}`,
      home: "Say what home looks like",
    };
    if (index === 0 && field.status.includes("mud")) made.stuck = {};
    sheep.push(made);
  }
  return { ...field, sheep };
}

function withField(state: FarmState, id: string, change: (field: FieldState) => FieldState): FarmState {
  const field = state.fields[id];
  if (!field) throw new Error("That field is not on the farm");
  return reconcile({ ...state, fields: { ...state.fields, [id]: change(shepherded(field, id)) } });
}

function find(list: readonly Sheep[] | undefined, sheepId: string): Sheep {
  const found = list?.find((sheep) => sheep.id === sheepId);
  if (!found) throw new Error("That sheep is not here");
  return found;
}

/**
 * Adds a sheep to a field. A full pasture (three out) sends it to the ridge
 * instead; `onRidge` asks for the ridge outright.
 */
export function addSheep(
  state: FarmState,
  target: { field: string } | "ridge",
  input: NewSheep,
): { state: FarmState; sheep: Sheep; placed: "field" | "ridge" } {
  const sheep = makeSheep(input, allSheepIds(state));
  if (target !== "ridge") {
    const field = state.fields[target.field];
    if (!field) throw new Error("That field is not on the farm");
    const count = field.sheep ? field.sheep.length : field.active;
    if (count < SOFT_CAP) {
      return {
        state: withField(state, target.field, (f) => ({ ...f, sheep: [...f.sheep!, sheep] })),
        sheep,
        placed: "field",
      };
    }
  }
  return { state: { ...state, ridge: [...(state.ridge ?? []), sheep] }, sheep, placed: "ridge" };
}

/** Bring home: the sheep goes into the stone pen and counts as shipped. */
export function penSheep(state: FarmState, fieldId: string, sheepId: string): FarmState {
  return withField(state, fieldId, (field) => {
    find(field.sheep, sheepId);
    return { ...field, penned: field.penned + 1, sheep: field.sheep!.filter((s) => s.id !== sheepId) };
  });
}

/** Let go: a deliberate drop. The sheep simply leaves; nothing is counted. */
export function letGo(state: FarmState, fieldId: string | "ridge", sheepId: string): FarmState {
  if (fieldId === "ridge") {
    find(state.ridge, sheepId);
    return { ...state, ridge: state.ridge!.filter((s) => s.id !== sheepId) };
  }
  return withField(state, fieldId, (field) => {
    find(field.sheep, sheepId);
    return { ...field, sheep: field.sheep!.filter((s) => s.id !== sheepId) };
  });
}

/** Stuck in mud, with an optional note. Passing `null` frees the sheep. */
export function setStuck(
  state: FarmState,
  fieldId: string,
  sheepId: string,
  stuck: { note?: string } | null,
): FarmState {
  return withField(state, fieldId, (field) => {
    find(field.sheep, sheepId);
    return {
      ...field,
      sheep: field.sheep!.map((sheep) => {
        if (sheep.id !== sheepId) return sheep;
        const { stuck: _old, ...rest } = sheep;
        const note = clean(stuck?.note, "Note", NOTE_MAX, false);
        return stuck ? { ...rest, stuck: note ? { note } : {} } : rest;
      }),
    };
  });
}

/** Out to the upper open ridge, where it waits uncounted. */
export function moveToRidge(state: FarmState, fieldId: string, sheepId: string): FarmState {
  const field = state.fields[fieldId];
  if (!field) throw new Error("That field is not on the farm");
  const sheep = find(shepherded(field, fieldId).sheep, sheepId);
  // A sheep in the mud takes its mud with it only as a note; the ridge has none.
  const { stuck: _stuck, ...plain } = sheep;
  const next = withField(state, fieldId, (f) => ({ ...f, sheep: f.sheep!.filter((s) => s.id !== sheepId) }));
  return { ...next, ridge: [...(next.ridge ?? []), plain] };
}

/** Pull a ridge sheep into a pasture. Refused when three are already out. */
export function pullIntoPasture(state: FarmState, fieldId: string, sheepId: string): FarmState {
  const sheep = find(state.ridge, sheepId);
  const field = state.fields[fieldId];
  if (!field) throw new Error("That field is not on the farm");
  const count = field.sheep ? field.sheep.length : field.active;
  if (count >= SOFT_CAP) {
    throw new Error(`${field.name ?? fieldId} already has ${SOFT_CAP} sheep out. Pen or let one go first.`);
  }
  const moved = withField(state, fieldId, (f) => ({ ...f, sheep: [...f.sheep!, sheep] }));
  return { ...moved, ridge: moved.ridge!.filter((s) => s.id !== sheepId) };
}

/** Tend the field: the overgrowth is cut back to kept, and the mist lifts. */
export function tendField(state: FarmState, fieldId: string): FarmState {
  const field = state.fields[fieldId];
  if (!field) throw new Error("That field is not on the farm");
  return {
    ...state,
    fields: {
      ...state.fields,
      [fieldId]: { ...field, untended: 0, status: field.status.filter((flag) => flag !== "fog") },
    },
  };
}
