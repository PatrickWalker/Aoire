// Where the Land Registry comes from: /api/registry when it answers, else the
// copy cached in localStorage, else nothing (the farm state's own fields).

import { parseRegistry, type Registry } from "./registry";
import { api } from "./sync";

const CACHE_KEY = "aoire:registry:v1";
const PATH = "/api/registry";

interface Cache {
  registry: unknown;
  version: number;
}

let version = 0;

export type RegistrySave =
  /** Stored on the farm. */
  | { kind: "saved" }
  /** Kept on this device; the farm could not be reached. */
  | { kind: "local" }
  /** Someone else wrote first. `registry` is their copy, now the one in use. */
  | { kind: "conflict"; registry: Registry };

function readCache(): Cache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cache) : null;
  } catch {
    return null;
  }
}

function writeCache(registry: unknown): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ registry, version }));
  } catch {
    // A full quota or private mode: the farm's copy is the one that matters.
  }
}

function readable(raw: unknown): Registry | null {
  if (raw == null) return null;
  try {
    return parseRegistry(raw);
  } catch (error) {
    console.warn("Stored registry was not usable; following the farm state", error);
    return null;
  }
}

/** The registry, or null while the farm has never used one. */
export async function loadRegistry(): Promise<Registry | null> {
  const cached = readCache();
  const response = await api(undefined, PATH);
  if (response?.ok) {
    const body = (await response.json()) as Cache;
    version = body.version;
    if (body.registry != null) {
      writeCache(body.registry);
      return readable(body.registry);
    }
    // Nothing on the farm yet: a copy kept on this device still counts.
    return readable(cached?.registry);
  }
  if (cached) {
    version = cached.version;
    return readable(cached.registry);
  }
  return null;
}

/**
 * Stores the whole registry. With `overwrite`, a clash is retried once on top
 * of the other copy, for an import that has to win.
 */
export async function saveRegistry(
  registry: Registry,
  overwrite = false,
): Promise<RegistrySave> {
  writeCache(registry);
  const send = () =>
    api(
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ registry, version }),
      },
      PATH,
    );
  let response = await send();
  if (response?.status === 409) {
    const body = (await response.json()) as Cache;
    version = body.version;
    if (overwrite) {
      response = await send();
    } else {
      const theirs = readable(body.registry);
      if (theirs) {
        writeCache(theirs);
        return { kind: "conflict", registry: theirs };
      }
    }
  }
  if (response?.ok) {
    version = ((await response.json()) as { version: number }).version;
    writeCache(registry);
    return { kind: "saved" };
  }
  return { kind: "local" };
}
