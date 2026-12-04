#!/usr/bin/env node
// =============================================================================
// Local Supabase gateway (development & testing only).
//
// A small stand-in for the Supabase API on machines without Docker:
//   /rest/v1/*       a PostgREST-compatible subset (tables, views, RPC) that
//                    runs every query as the JWT's role (anon / authenticated /
//                    service_role) with request.jwt.claims set, so RLS applies.
//   /auth/v1/*       password sign-in for local admin users (auth.users).
//   /functions/v1/*  proxied to the local Edge Functions server.
//
// Prefer `supabase start` (Supabase CLI + Docker) when you can.
// Usage: node scripts/local-stack/gateway.mjs   (see scripts/local-stack/README.md)
// =============================================================================
import http from "node:http";
import crypto from "node:crypto";
import pg from "pg";

const PORT = Number(process.env.GATEWAY_PORT || 54321);
const JWT_SECRET = process.env.LOCAL_JWT_SECRET || "local-dev-jwt-secret-change-me-0123456789";
const FUNCTIONS_URL = process.env.LOCAL_FUNCTIONS_URL || "http://127.0.0.1:54340";
// Match PostgREST's JSON output: bigint and numeric columns are JSON numbers.
const toNumber = (v) => { const n = Number(v); return Number.isFinite(n) ? n : v; };
pg.types.setTypeParser(20, toNumber);   // int8
pg.types.setTypeParser(1700, toNumber); // numeric
const pool = new pg.Pool({
  connectionString: process.env.LOCAL_DATABASE_URL || "postgresql://postgres@127.0.0.1:54329/cyberattacks",
  max: 8,
});

/** Serialises result rows in Postgres (as PostgREST does), so arrays, enums,
 *  bigints and timestamps come back with the same JSON shapes. */
/** A bind placeholder that converts JSON input to the column's own type. */
function typedParam(table, col, value, params) {
  params.push(value === undefined ? null : JSON.stringify(value));
  return `(json_populate_record(null::public.${table}, json_build_object('${col}', $${params.length}::json))).${ident(col)}`;
}

async function jsonRows(client, sql, params, { dml = false } = {}) {
  const wrapped = dml
    ? `with _t as (${sql}) select coalesce(json_agg(_t), '[]'::json) as j from _t`
    : `select coalesce(json_agg(_t), '[]'::json) as j from (${sql}) _t`;
  return (await client.query(wrapped, params)).rows[0].j;
}

// ---------------------------------------------------------------------------
// JWT helpers (HS256)
// ---------------------------------------------------------------------------
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
export function signJwt(payload, secret = JWT_SECRET) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}
function verifyJwt(token) {
  const [h, p, s] = String(token || "").split(".");
  if (!h || !p || !s) return null;
  const expected = b64url(crypto.createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest());
  if (expected.length !== s.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(s))) return null;
  const payload = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
  if (payload.exp && payload.exp < Date.now() / 1000) return null;
  return payload;
}
function claimsFrom(req) {
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const token = bearer || req.headers.apikey;
  const claims = verifyJwt(token);
  if (!claims || !["anon", "authenticated", "service_role"].includes(claims.role)) return null;
  return claims;
}

// ---------------------------------------------------------------------------
// PostgREST subset
// ---------------------------------------------------------------------------
const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => {
  if (!IDENT.test(name)) throw httpError(400, "PGRST100", `invalid identifier: ${name}`);
  return `"${name}"`;
};
function httpError(status, code, message, details = null) {
  const err = new Error(message);
  Object.assign(err, { status, body: { code, message, details, hint: null } });
  return err;
}

function parseValueList(raw) {
  // in.(a,b,"c d")
  const inner = raw.replace(/^\(/, "").replace(/\)$/, "");
  const out = [];
  let cur = "", quoted = false;
  for (const ch of inner) {
    if (ch === '"') { quoted = !quoted; continue; }
    if (ch === "," && !quoted) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (inner.length) out.push(cur);
  return out;
}

function buildCondition(column, expr, params) {
  let negate = false;
  let rest = expr;
  if (rest.startsWith("not.")) { negate = true; rest = rest.slice(4); }
  const dot = rest.indexOf(".");
  const op = rest.slice(0, dot);
  const value = rest.slice(dot + 1);
  const col = ident(column);
  let sql;
  const p = (v) => { params.push(v); return `$${params.length}`; };
  switch (op) {
    case "eq": sql = `${col} = ${p(value)}`; break;
    case "neq": sql = `${col} <> ${p(value)}`; break;
    case "gt": sql = `${col} > ${p(value)}`; break;
    case "gte": sql = `${col} >= ${p(value)}`; break;
    case "lt": sql = `${col} < ${p(value)}`; break;
    case "lte": sql = `${col} <= ${p(value)}`; break;
    case "like": sql = `${col}::text like ${p(value.replace(/\*/g, "%"))}`; break;
    case "ilike": sql = `${col}::text ilike ${p(value.replace(/\*/g, "%"))}`; break;
    case "is": {
      const v = value.toLowerCase();
      if (!["null", "true", "false", "unknown"].includes(v)) throw httpError(400, "PGRST100", `bad is value ${value}`);
      sql = `${col} is ${v}`; break;
    }
    case "in": sql = `${col}::text = any(${p(parseValueList(value))}::text[])`; break;
    case "cs": sql = `${col}::text[] @> ${p(parseValueList(value.replace(/^\{/, "(").replace(/\}$/, ")")))}::text[]`; break;
    case "ov": sql = `${col}::text[] && ${p(parseValueList(value.replace(/^\{/, "(").replace(/\}$/, ")")))}::text[]`; break;
    default: throw httpError(400, "PGRST100", `unsupported operator ${op}`);
  }
  return negate ? `not (${sql})` : sql;
}

function buildOr(expr, params) {
  // or=(a.eq.1,b.ilike.*x*)
  const parts = parseValueList(expr);
  const conds = parts.map((part) => {
    const dot = part.indexOf(".");
    return buildCondition(part.slice(0, dot), part.slice(dot + 1), params);
  });
  return `(${conds.join(" or ")})`;
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

function parseQuery(url) {
  const params = [];
  const where = [];
  let select = "*", order = [], limit = null, offset = null, onConflict = null;
  for (const [key, value] of url.searchParams) {
    if (key === "select") select = value;
    else if (key === "order") order = value.split(",").filter(Boolean);
    else if (key === "limit") limit = Number(value);
    else if (key === "offset") offset = Number(value);
    else if (key === "on_conflict") onConflict = value;
    else if (key === "or") where.push(buildOr(value, params));
    else if (!RESERVED.has(key)) where.push(buildCondition(key, value, params));
  }
  const columns = select === "*" ? "*" : select.split(",").map((c) => c.trim()).filter(Boolean).map((c) => {
    if (c.includes("(")) throw httpError(400, "PGRST100", "embedded resources are not supported by the local gateway");
    return ident(c);
  }).join(", ");
  const orderSql = order.map((o) => {
    const [col, ...mods] = o.split(".");
    const dir = mods.includes("desc") ? "desc" : "asc";
    const nulls = mods.includes("nullsfirst") ? " nulls first" : mods.includes("nullslast") ? " nulls last" : "";
    return `${ident(col)} ${dir}${nulls}`;
  }).join(", ");
  return { params, where, columns, orderSql, limit, offset, onConflict };
}

function parseRange(req) {
  const range = req.headers.range;
  if (!range) return null;
  const m = /^(\d+)-(\d+)?$/.exec(range);
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? null : Number(m[2]);
  return { offset: from, limit: to === null ? null : to - from + 1 };
}

const prefer = (req, key) => {
  const h = String(req.headers.prefer || "");
  const m = new RegExp(`${key}=([a-z-]+)`).exec(h);
  return m ? m[1] : null;
};

async function withRole(claims, fn) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`set local role ${claims.role}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    if (claims.sub) await client.query("select set_config('request.jwt.claim.sub', $1, true)", [claims.sub]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function pgError(err) {
  if (err.status) return err;
  const status = err.code === "42501" ? (err.message.includes("permission denied") ? 401 : 403)
    : err.code === "23505" ? 409
    : err.code === "P0001" ? 400
    : err.code?.startsWith("22") || err.code?.startsWith("23") ? 400
    : err.code === "42P01" || err.code === "42883" ? 404
    : 400;
  return Object.assign(new Error(err.message), {
    status,
    body: { code: err.code || "PGRST000", message: err.message, details: err.detail || null, hint: err.hint || null },
  });
}

async function handleRest(req, res, path, url, body) {
  const claims = claimsFrom(req);
  if (!claims) throw httpError(401, "PGRST301", "JWT invalid or missing");
  const wantsObject = String(req.headers.accept || "").includes("application/vnd.pgrst.object+json");

  if (path.startsWith("rpc/")) {
    const fn = ident(path.slice(4));
    const args = body && typeof body === "object" ? body : Object.fromEntries(url.searchParams);
    const keys = Object.keys(args);
    const named = keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(", ");
    const values = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
    return withRole(claims, async (client) => {
      const meta = await client.query(
        `select p.proretset, t.typtype, t.typname from pg_proc p join pg_type t on t.oid = p.prorettype
         where p.proname = $1 and p.pronamespace = 'public'::regnamespace limit 1`, [path.slice(4)]);
      if (!meta.rows.length) throw httpError(404, "PGRST202", `function ${path.slice(4)} not found`);
      const { proretset, typtype, typname } = meta.rows[0];
      if (proretset || typtype === "c") {
        const rows = await jsonRows(client, `select * from public.${fn}(${named})`, values);
        return send(res, 200, wantsObject ? rows[0] ?? null : rows);
      }
      if (typname === "void") {
        await client.query(`select public.${fn}(${named})`, values);
        return send(res, 200, null);
      }
      const r = await client.query(`select to_json(public.${fn}(${named})) as v`, values);
      return send(res, 200, r.rows[0]?.v ?? null);
    });
  }

  const table = ident(path);
  const q = parseQuery(url);
  const range = parseRange(req);
  const whereSql = q.where.length ? ` where ${q.where.join(" and ")}` : "";
  const returning = prefer(req, "return") === "representation" ? ` returning ${q.columns}` : "";

  return withRole(claims, async (client) => {
    if (req.method === "GET" || req.method === "HEAD") {
      const limit = range?.limit ?? q.limit;
      const offset = range?.offset ?? q.offset ?? 0;
      let sql = `select ${q.columns} from public.${table}${whereSql}`;
      if (q.orderSql) sql += ` order by ${q.orderSql}`;
      if (limit !== null && limit !== undefined) sql += ` limit ${Number(limit)}`;
      if (offset) sql += ` offset ${Number(offset)}`;
      const rows = req.method === "HEAD" ? [] : await jsonRows(client, sql, q.params);
      const headers = {};
      const countMode = prefer(req, "count");
      if (countMode) {
        const c = await client.query(`select count(*)::int as n from public.${table}${whereSql}`, q.params);
        const total = c.rows[0].n;
        headers["Content-Range"] = `${rows.length ? `${offset}-${offset + rows.length - 1}` : "*"}/${total}`;
      }
      if (wantsObject) {
        if (rows.length !== 1) throw httpError(406, "PGRST116", `JSON object requested, multiple (or no) rows returned`, `Results contain ${rows.length} rows`);
        return send(res, 200, rows[0], headers);
      }
      return send(res, req.method === "HEAD" ? 200 : 200, req.method === "HEAD" ? null : rows, headers);
    }

    if (req.method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      if (!rows.length) return send(res, 201, []);
      const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
      const params = [];
      const valuesSql = rows.map((r) => `(${cols.map((c) => {
        if (!(c in r)) return "default";
        return typedParam(table, c, r[c], params);
      }).join(", ")})`).join(", ");
      let sql = `insert into public.${table} (${cols.map(ident).join(", ")}) values ${valuesSql}`;
      const resolution = prefer(req, "resolution");
      if (resolution) {
        const target = (q.onConflict || "id").split(",").map((c) => ident(c.trim())).join(", ");
        if (resolution === "ignore-duplicates") sql += ` on conflict (${target}) do nothing`;
        else {
          const updates = cols.filter((c) => !(q.onConflict || "id").split(",").includes(c)).map((c) => `${ident(c)} = excluded.${ident(c)}`);
          sql += updates.length ? ` on conflict (${target}) do update set ${updates.join(", ")}` : ` on conflict (${target}) do nothing`;
        }
      }
      if (!returning) {
        await client.query(sql, params);
        return send(res, 201, null);
      }
      const out = await jsonRows(client, sql + returning, params, { dml: true });
      return send(res, 201, wantsObject ? out[0] ?? null : out);
    }

    if (req.method === "PATCH") {
      const cols = Object.keys(body || {});
      if (!cols.length) throw httpError(400, "PGRST100", "empty update");
      const params = [...q.params];
      const sets = cols.map((c) => `${ident(c)} = ${typedParam(table, c, body[c], params)}`);
      const sql = `update public.${table} set ${sets.join(", ")}${whereSql}`;
      if (!returning) {
        await client.query(sql, params);
        return send(res, 204, null);
      }
      const out = await jsonRows(client, sql + returning, params, { dml: true });
      return send(res, 200, wantsObject ? out[0] ?? null : out);
    }

    if (req.method === "DELETE") {
      const sql = `delete from public.${table}${whereSql}`;
      if (!returning) {
        await client.query(sql, q.params);
        return send(res, 204, null);
      }
      return send(res, 200, await jsonRows(client, sql + returning, q.params, { dml: true }));
    }
    throw httpError(405, "PGRST000", "method not allowed");
  });
}

// ---------------------------------------------------------------------------
// Auth subset
// ---------------------------------------------------------------------------
async function handleAuth(req, res, path, url, body) {
  if (path === "token" && url.searchParams.get("grant_type") === "password") {
    const { email, password } = body || {};
    const hash = crypto.createHash("sha256").update(String(password)).digest("hex");
    const r = await pool.query("select id, email from auth.users where email = $1 and encrypted_password = $2", [email, hash]);
    if (!r.rows.length) return send(res, 400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });
    return send(res, 200, session(r.rows[0]));
  }
  if (path === "token" && url.searchParams.get("grant_type") === "refresh_token") {
    const claims = verifyJwt(body?.refresh_token);
    if (!claims) return send(res, 400, { error: "invalid_grant", msg: "Invalid refresh token" });
    return send(res, 200, session({ id: claims.sub, email: claims.email }));
  }
  if (path === "user") {
    const claims = claimsFrom(req);
    if (!claims?.sub) return send(res, 401, { msg: "invalid JWT" });
    return send(res, 200, userObject({ id: claims.sub, email: claims.email }));
  }
  if (path === "logout") return send(res, 204, null);
  return send(res, 404, { msg: `auth endpoint ${path} not implemented locally` });
}
function userObject(u) {
  return { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
}
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const claims = { sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", exp };
  return {
    access_token: signJwt(claims),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    refresh_token: signJwt({ ...claims, exp: exp + 86400 * 7 }),
    user: userObject(u),
  };
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------
function send(res, status, payload, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Content-Range",
    ...headers,
  });
  res.end(payload === null || payload === undefined ? "" : JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      // Echo what the browser asks for (supabase-js adds headers such as x-supabase-api-version).
      "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ||
        "authorization, apikey, content-type, prefer, range, accept, accept-profile, content-profile, x-client-info, x-cron-secret",
      "Access-Control-Allow-Methods": "GET, HEAD, POST, PATCH, DELETE, OPTIONS",
    });
    return res.end();
  }
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/functions/v1/")) {
      const target = FUNCTIONS_URL + url.pathname.replace("/functions/v1", "") + url.search;
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const upstream = await fetch(target, {
        method: req.method,
        headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !["host", "content-length", "connection"].includes(k))),
        body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
      });
      res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") || "application/json", "Access-Control-Allow-Origin": "*" });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    }
    const body = ["POST", "PATCH", "PUT", "DELETE"].includes(req.method) ? await readBody(req) : null;
    if (url.pathname.startsWith("/rest/v1/")) return await handleRest(req, res, url.pathname.slice(9), url, body);
    if (url.pathname.startsWith("/auth/v1/")) return await handleAuth(req, res, url.pathname.slice(9), url, body);
    send(res, 404, { message: "not found" });
  } catch (err) {
    const e = pgError(err);
    if (process.env.GATEWAY_DEBUG) console.error(req.method, req.url, e.body);
    send(res, e.status || 500, e.body || { message: String(err) });
  }
});

if (process.argv[2] === "keys") {
  const far = Math.floor(Date.now() / 1000) + 10 * 365 * 86400;
  console.log(`ANON_KEY=${signJwt({ role: "anon", iss: "local", exp: far })}`);
  console.log(`SERVICE_ROLE_KEY=${signJwt({ role: "service_role", iss: "local", exp: far })}`);
  process.exit(0);
} else {
  server.listen(PORT, "127.0.0.1", () => console.log(`local supabase gateway on http://127.0.0.1:${PORT}`));
}
