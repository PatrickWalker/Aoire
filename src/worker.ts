// Aoire Worker: static assets are served by the platform; this only answers
// /api/farm and /api/registry (see run_worker_first in wrangler.jsonc). Cloudflare Access on
// aoire.app already gates every request, so there is no auth code here.

interface D1Result {
  meta: { changes: number };
}
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<D1Result>;
}
interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
}
interface Env {
  DB: D1Database;
}

const FARM_ID = "main";
const MAX_BYTES = 256 * 1024;
const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

/** One versioned JSON document per farm. Both are written compare-and-swap. */
interface Store {
  table: "farm" | "registry";
  column: "state" | "data";
  /** The key the document travels under in request and response bodies. */
  key: "state" | "registry";
  valid(value: unknown): boolean;
  invalid: string;
  /** Every accepted write is kept here, when the store has a history. */
  history: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const FARM: Store = {
  table: "farm",
  column: "state",
  key: "state",
  valid(value) {
    return (
      isObject(value) &&
      Number.isInteger(value.backlog) &&
      isObject(value.fields)
    );
  },
  invalid: "state needs an integer backlog and a fields object",
  history: true,
};

const REGISTRY: Store = {
  table: "registry",
  column: "data",
  key: "registry",
  valid(value) {
    return isObject(value) && Array.isArray(value.fields) && Array.isArray(value.archived);
  },
  invalid: "registry needs a fields list and an archived list",
  history: false,
};

interface Row {
  doc: string;
  version: number;
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function current(env: Env, store: Store): Promise<Record<string, unknown>> {
  // Table and column names come from the constants above, never from a request.
  const row = await env.DB.prepare(
    `SELECT ${store.column} AS doc, version FROM ${store.table} WHERE id = ?`,
  )
    .bind(FARM_ID)
    .first<Row>();
  return row
    ? { [store.key]: JSON.parse(row.doc), version: row.version }
    : { [store.key]: null, version: 0 };
}

async function read(env: Env, store: Store): Promise<Response> {
  return reply(await current(env, store));
}

async function write(request: Request, env: Env, store: Store): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BYTES) return reply({ error: `${store.key} is too large` }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: "body must be JSON" }, 400);
  }
  const value = body?.[store.key];
  if (!store.valid(value)) return reply({ error: store.invalid }, 400);
  if (!Number.isInteger(body.version) || (body.version as number) < 0) {
    return reply({ error: "version must be the version you last read" }, 400);
  }
  const base = body.version as number;
  const source = body.source === "import" || body.source === "agent" ? body.source : "app";
  const doc = JSON.stringify(value);
  const now = new Date().toISOString();
  const next = base + 1;

  // Compare-and-swap on version so a phone and a laptop cannot silently
  // overwrite each other; the loser gets a 409 and the current copy.
  const statements =
    base === 0
      ? [
          env.DB.prepare(
            `INSERT INTO ${store.table} (id, ${store.column}, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(id) DO NOTHING`,
          ).bind(FARM_ID, doc, now),
        ]
      : [
          env.DB.prepare(
            `UPDATE ${store.table} SET ${store.column} = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?`,
          ).bind(doc, next, now, FARM_ID, base),
        ];
  const [result] = await env.DB.batch(statements);
  if (result.meta.changes !== 1) {
    return reply({ error: "conflict", ...(await current(env, store)) }, 409);
  }
  if (store.history) {
    await env.DB.prepare(
      "INSERT INTO farm_history (farm_id, version, state, source, at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(FARM_ID, next, doc, source, now)
      .run();
  }
  return reply({ version: next });
}

const STORES: Record<string, Store> = {
  "/api/farm": FARM,
  "/api/registry": REGISTRY,
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const store = STORES[url.pathname];
    if (!store) return reply({ error: "not found" }, 404);
    try {
      if (request.method === "GET") return await read(env, store);
      if (request.method === "PUT") return await write(request, env, store);
      return new Response("method not allowed", { status: 405, headers: { allow: "GET, PUT" } });
    } catch (error) {
      console.error("farm api failed", error);
      return reply({ error: "the farm could not be reached" }, 500);
    }
  },
};
