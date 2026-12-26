// The Land Registry: which fields exist, what they are called, and where they
// stand. It is stored apart from the farm state (see registrySync.ts). Sheep
// counts and status stay in the farm state; the registry only decides the
// list of pastures, so the two can change on their own.

import { reconcile } from "./shepherd";
import type { FarmState, FieldMap, FieldState } from "./types";

export const NAME_MAX = 40;
export const NOTE_MAX = 140;

export interface RegistryField {
  /** Key into the farm state's `fields`. */
  id: string;
  name: string;
  /** The nth slot of the template, counting from 0. */
  place: number;
  note?: string;
}

/** A pasture returned to open hill. Its sheep counts stay in the farm state. */
export interface ArchivedField {
  id: string;
  name: string;
  note?: string;
  place: number;
  archivedAt: string;
}

export interface Registry {
  fields: RegistryField[];
  archived: ArchivedField[];
}

export function emptyRegistry(): Registry {
  return { fields: [], archived: [] };
}

/** A registry that reproduces the farm exactly as it is drawn now. */
export function seedRegistry(state: FarmState, map: FieldMap): Registry {
  const fields: RegistryField[] = map.fields.map((field) => {
    const entry: RegistryField = { id: field.id, name: field.name, place: field.order };
    const note = state.fields[field.id]?.note;
    if (note) entry.note = note;
    return entry;
  });
  return { fields, archived: [] };
}

/** The farm state with the registry's fields, names, places, and notes laid over it. */
export function composeFarm(state: FarmState, registry: Registry): FarmState {
  const fields: Record<string, FieldState> = {};
  for (const entry of registry.fields) {
    const known = state.fields[entry.id];
    const base: FieldState = known
      ? { ...known }
      : { active: 0, penned: 0, untended: 0, status: [] };
    delete base.slot;
    delete base.note;
    base.name = entry.name;
    base.place = entry.place;
    if (entry.note) base.note = entry.note;
    fields[entry.id] = base;
  }
  return { ...state, fields };
}

/** What the scene draws: the registry laid over the farm, then the shepherding worked out. */
export function drawnFarm(base: FarmState, registry: Registry | null): FarmState {
  return reconcile(registry ? composeFarm(base, registry) : base);
}

export function parseRegistry(raw: unknown): Registry {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("registry must be an object");
  }
  const record = raw as Record<string, unknown>;
  const list = (value: unknown, label: string): Record<string, unknown>[] => {
    if (!Array.isArray(value)) throw new Error(`registry.${label} must be an array`);
    return value.map((entry, index) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        throw new Error(`registry.${label}[${index}] must be an object`);
      }
      return entry as Record<string, unknown>;
    });
  };
  const text = (value: unknown, label: string): string => {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${label} must be a non-empty string`);
    }
    return value.trim();
  };
  const place = (value: unknown, label: string): number => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      throw new Error(`${label} must be an integer of at least 0`);
    }
    return value;
  };
  const note = (value: unknown): string | undefined =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, NOTE_MAX) : undefined;

  const fields = list(record.fields, "fields").map((entry, index): RegistryField => {
    const label = `registry.fields[${index}]`;
    const field: RegistryField = {
      id: text(entry.id, `${label}.id`),
      name: text(entry.name, `${label}.name`).slice(0, NAME_MAX),
      place: place(entry.place, `${label}.place`),
    };
    const extra = note(entry.note);
    if (extra) field.note = extra;
    return field;
  });
  const archived = list(record.archived ?? [], "archived").map((entry, index): ArchivedField => {
    const label = `registry.archived[${index}]`;
    const field: ArchivedField = {
      id: text(entry.id, `${label}.id`),
      name: text(entry.name, `${label}.name`).slice(0, NAME_MAX),
      place: place(entry.place, `${label}.place`),
      archivedAt: typeof entry.archivedAt === "string" ? entry.archivedAt : "",
    };
    const extra = note(entry.note);
    if (extra) field.note = extra;
    return field;
  });
  if (new Set(fields.map((field) => field.id)).size !== fields.length) {
    throw new Error("registry has two fields with the same id");
  }
  if (new Set(fields.map((field) => field.place)).size !== fields.length) {
    throw new Error("registry has two fields in the same place");
  }
  return { fields, archived };
}

export function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("A field needs a name");
  return name.slice(0, NAME_MAX);
}

export function cleanNote(raw: string): string | undefined {
  const note = raw.trim().replace(/\s+/g, " ");
  return note ? note.slice(0, NOTE_MAX) : undefined;
}

/** The first unused place in `from` up to (not including) `to`, or null. */
export function freePlace(registry: Registry, from: number, to: number): number | null {
  const taken = new Set(registry.fields.map((field) => field.place));
  for (let place = from; place < to; place++) {
    if (!taken.has(place)) return place;
  }
  return null;
}

function uniqueId(registry: Registry, state: FarmState, name: string): string {
  const taken = new Set<string>([
    ...registry.fields.map((field) => field.id),
    ...registry.archived.map((field) => field.id),
    ...Object.keys(state.fields),
  ]);
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "field";
  if (!taken.has(slug)) return slug;
  for (let n = 2; ; n++) {
    if (!taken.has(`${slug}-${n}`)) return `${slug}-${n}`;
  }
}

/** Walls off `place` as a new field. */
export function addField(
  registry: Registry,
  state: FarmState,
  input: { name: string; note?: string; place: number },
): { registry: Registry; id: string } {
  if (registry.fields.some((field) => field.place === input.place)) {
    throw new Error("That pasture is already walled");
  }
  const name = cleanName(input.name);
  const id = uniqueId(registry, state, name);
  const field: RegistryField = { id, name, place: input.place };
  if (input.note) field.note = input.note;
  return { registry: { ...registry, fields: [...registry.fields, field] }, id };
}

/** Renames a field and sets its note. An empty note clears it. */
export function editField(
  registry: Registry,
  id: string,
  input: { name: string; note?: string },
): Registry {
  const name = cleanName(input.name);
  return {
    ...registry,
    fields: registry.fields.map((field) => {
      if (field.id !== id) return field;
      const next: RegistryField = { id, name, place: field.place };
      if (input.note) next.note = input.note;
      return next;
    }),
  };
}

/** Returns a field to open hill. It can be restored from `archived`. */
export function archiveField(registry: Registry, id: string, now = new Date()): Registry {
  const field = registry.fields.find((entry) => entry.id === id);
  if (!field) return registry;
  const kept: ArchivedField = {
    id,
    name: field.name,
    place: field.place,
    archivedAt: now.toISOString(),
  };
  if (field.note) kept.note = field.note;
  return {
    fields: registry.fields.filter((entry) => entry.id !== id),
    archived: [kept, ...registry.archived.filter((entry) => entry.id !== id)],
  };
}

/** Walls an archived field off again, at its old place or the given one. */
export function restoreField(registry: Registry, id: string, place: number): Registry {
  const kept = registry.archived.find((entry) => entry.id === id);
  if (!kept) return registry;
  if (registry.fields.some((field) => field.place === place)) {
    throw new Error("That pasture is already walled");
  }
  const field: RegistryField = { id, name: kept.name, place };
  if (kept.note) field.note = kept.note;
  return {
    fields: [...registry.fields, field],
    archived: registry.archived.filter((entry) => entry.id !== id),
  };
}
