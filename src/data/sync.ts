// Where the farm state comes from: /api/farm when it answers, else the last
// copy cached in localStorage, else the bundled sample. Saves are optimistic.

const CACHE_KEY = "aoire:farm:v1";
const FETCH_TIMEOUT_MS = 2500;

export type SyncStatus = "synced" | "saving" | "offline" | "local";

export interface Loaded {
  /** Raw state JSON, or null to use the bundled sample. */
  state: unknown;
  status: SyncStatus;
}

interface Cache {
  state: unknown;
  version: number;
}

let version = 0;
let status: SyncStatus = "local";
const listeners = new Set<(status: SyncStatus) => void>();

function setStatus(next: SyncStatus): void {
  status = next;
  listeners.forEach((listener) => listener(next));
}

export function onSyncStatus(listener: (status: SyncStatus) => void): () => void {
  listeners.add(listener);
  listener(status);
  return () => listeners.delete(listener);
}

function readCache(): Cache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cache) : null;
  } catch {
    return null;
  }
}

function writeCache(state: unknown): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ state, version }));
  } catch {
    // Private mode or a full quota: the server copy is the one that matters.
  }
}

export async function api(init?: RequestInit, path = "/api/farm"): Promise<Response | null> {
  try {
    const response = await fetch(path, {
      ...init,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const type = response.headers.get("content-type") ?? "";
    // The dev server and previews without the Worker answer with index.html.
    return type.includes("application/json") ? response : null;
  } catch {
    return null;
  }
}

export async function loadFarm(): Promise<Loaded> {
  const cached = readCache();
  const response = await api();
  if (response?.ok) {
    const body = (await response.json()) as Cache;
    version = body.version;
    if (body.state != null) {
      writeCache(body.state);
      setStatus("synced");
      return { state: body.state, status };
    }
    setStatus("synced");
    // An empty farm: use the sample, and keep a local copy if one exists.
    return { state: cached?.state ?? null, status };
  }
  if (cached) {
    version = cached.version;
    setStatus(response ? "offline" : "local");
    return { state: cached.state, status };
  }
  setStatus("local");
  return { state: null, status };
}

/** Save a whole state. Resolves true once stored; false when it could not be. */
export async function saveFarm(
  state: unknown,
  source: "app" | "import" = "app",
): Promise<boolean> {
  writeCache(state);
  setStatus("saving");
  const response = await api({
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ state, version, source }),
  });
  if (response?.ok) {
    version = ((await response.json()) as { version: number }).version;
    writeCache(state);
    setStatus("synced");
    return true;
  }
  if (response?.status === 409) {
    // Someone else wrote first: take their copy rather than clobber it.
    const body = (await response.json()) as Cache;
    version = body.version;
    if (body.state != null) writeCache(body.state);
  }
  setStatus(response ? "offline" : "local");
  return false;
}
