// Aoire Worker: static assets are served by the platform; this only answers
// /api/farm (see run_worker_first in wrangler.jsonc). Cloudflare Access on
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

interface FarmRow {
  state: string;
  version: number;
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function isFarmShape(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const fields = record.fields;
  return (
    Number.isInteger(record.backlog) &&
    typeof fields === "object" &&
    fields !== null &&
    !Array.isArray(fields)
  );
}

async function current(env: Env): Promise<{ state: unknown; version: number }> {
  const row = await env.DB.prepare("SELECT state, version FROM farm WHERE id = ?")
    .bind(FARM_ID)
    .first<FarmRow>();
  return row ? { state: JSON.parse(row.state), version: row.version } : { state: null, version: 0 };
}

async function read(env: Env): Promise<Response> {
  return reply(await current(env));
}

async function write(request: Request, env: Env): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BYTES) return reply({ error: "state is too large" }, 413);
  let body: { state?: unknown; version?: unknown; source?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: "body must be JSON" }, 400);
  }
  if (!isFarmShape(body.state)) {
    return reply({ error: "state needs an integer backlog and a fields object" }, 400);
  }
  if (!Number.isInteger(body.version) || (body.version as number) < 0) {
    return reply({ error: "version must be the version you last read" }, 400);
  }
  const base = body.version as number;
  const source = body.source === "import" || body.source === "agent" ? body.source : "app";
  const state = JSON.stringify(body.state);
  const now = new Date().toISOString();
  const next = base + 1;

  // Compare-and-swap on version so a phone and a laptop cannot silently
  // overwrite each other; the loser gets a 409 and the current state.
  const statements =
    base === 0
      ? [
          env.DB.prepare(
            "INSERT INTO farm (id, state, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(id) DO NOTHING",
          ).bind(FARM_ID, state, now),
        ]
      : [
          env.DB.prepare(
            "UPDATE farm SET state = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?",
          ).bind(state, next, now, FARM_ID, base),
        ];
  const [result] = await env.DB.batch(statements);
  if (result.meta.changes !== 1) {
    return reply({ error: "conflict", ...(await current(env)) }, 409);
  }
  await env.DB.prepare(
    "INSERT INTO farm_history (farm_id, version, state, source, at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(FARM_ID, next, state, source, now)
    .run();
  return reply({ version: next });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/api/farm") return reply({ error: "not found" }, 404);
    try {
      if (request.method === "GET") return await read(env);
      if (request.method === "PUT") return await write(request, env);
      return new Response("method not allowed", { status: 405, headers: { allow: "GET, PUT" } });
    } catch (error) {
      console.error("farm api failed", error);
      return reply({ error: "the farm could not be reached" }, 500);
    }
  },
};
