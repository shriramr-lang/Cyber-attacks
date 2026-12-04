# Local stack (no Docker)

This is a small, test-only stand-in for the Supabase services, for machines where `supabase start` (Docker) is not available. **Nothing here runs in production.**

| Piece | File | Port |
| --- | --- | --- |
| PostgreSQL 15+ with Supabase roles, an `auth` schema and all migrations | `db.sh`, `bootstrap.sql` | 54329 |
| Gateway: a PostgREST subset (`/rest/v1`), password sign-in (`/auth/v1`) and a proxy to functions (`/functions/v1`) | `gateway.mjs` | 54321 |
| Edge Functions (`ingest`, `generate-briefing`) served by Deno | `functions.ts` | 54340 |

The gateway runs every query as the JWT's role, with `request.jwt.claims` set, so RLS behaves as it does on Supabase. It supports the filters the app uses (`eq`, `neq`, `gt(e)`, `lt(e)`, `like`, `ilike`, `is`, `in`, `cs`, `ov`, `or`, `not.*`), ordering, ranges, exact counts, upserts and RPC calls. It does **not** support embedded resources (`select=a,b(c)`), which is why the app's queries use views and RPCs.

## Start

```bash
scripts/local-stack/db.sh init                 # first time: initdb, create DB, apply migrations
scripts/local-stack/db.sh start                # later
node scripts/local-stack/gateway.mjs           # REST/auth gateway on :54321
node scripts/local-stack/gateway.mjs keys      # prints local ANON_KEY and SERVICE_ROLE_KEY
```

Edge Functions (optional; needed for "Run ingestion now" and briefing generation in `/admin`):

```bash
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY> \
  deno run -A --config supabase/functions/deno.json scripts/local-stack/functions.ts
```

Add `ANTHROPIC_API_KEY=...` to test LLM extraction. Without it, news reports are stored as "needs LLM".

Next.js (`.env.local`):

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY>
```

## A local editor account

Local passwords are stored as SHA-256 hashes (local only; Supabase Auth uses bcrypt).

```bash
HASH=$(printf '%s' 'choose-a-local-password' | sha256sum | cut -d' ' -f1)
scripts/local-stack/db.sh psql -c "insert into auth.users (email, encrypted_password) values ('editor@example.test', '$HASH');
  insert into public.admin_users (user_id, email) select id, email from auth.users where email = 'editor@example.test';"
```

Then sign in at http://localhost:3000/admin.

## Reset

```bash
scripts/local-stack/db.sh reset     # drops the data directory and re-applies every migration
```

The data directory defaults to `.local-stack/pgdata` (gitignored). Override it with `LOCAL_PG_DATA` and the port with `LOCAL_PG_PORT`.
