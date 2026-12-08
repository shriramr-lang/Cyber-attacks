# The Supabase backend (retired)

Until December 2026 the site ran on Supabase: Postgres with row level security, Edge Functions for the daily pipeline, Supabase Cron, Supabase Auth for the editorial dashboard, and the Anthropic API for extraction. It was replaced by the Google Sheet backend (see [`sheet/README.md`](../sheet/README.md)) so the daily extraction runs as a Claude scheduled task instead of through API credits.

The code is still here (`supabase/`, `scripts/local-stack/`, `src/lib/supabase/`, `src/app/admin/`) and still works: the site falls back to Supabase when `SHEET_API_URL` is not set and the `NEXT_PUBLIC_SUPABASE_*` variables are. The notes below describe that setup.

## Configuration checklist (Supabase)

You need a Supabase project, the [Supabase CLI](https://supabase.com/docs/guides/cli), Node 20+ and an Anthropic API key.

### 1. Database

```bash
supabase link --project-ref <your-project-ref>
supabase db push            # applies supabase/migrations/*
```

The migrations create the following:
- Schema and taxonomy (11 attack categories, verification levels, report classifications).
- RLS policies, public views and RPCs.
- Reference data: countries, industries and the initial source registry.
- The daily schedule.

The schedule needs the `pg_cron` and `pg_net` extensions, which every hosted Supabase project has.

### 2. Project URL for the scheduler

Run this in the SQL editor:

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
```

The scheduler uses it to call the `ingest` function every day at 05:17 UTC. An hourly watchdog resumes a run if its continuation chain breaks.

The scheduler's shared secret (`cron_secret`) is generated in Vault by the migrations. The functions read it from there, so you never create or copy it.

### 3. Edge Function secrets and deployment

```bash
supabase secrets set ANTHROPIC_API_KEY='<your key>'
supabase functions deploy ingest
supabase functions deploy generate-briefing
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase automatically. `supabase/config.toml` turns off gateway JWT verification for both functions, because each one authenticates its callers itself: either the cron secret from Vault or a signed-in editor's token.

Optional secrets:

| Secret | Purpose |
| --- | --- |
| `CRON_SECRET` | Not needed: the functions read the secret from Vault. If you set it, it must equal the Vault value. |
| `LLM_MODEL` | Claude model used for extraction, duplicate checks and briefings. The default is set in `supabase/functions/_shared/env.ts`. |
| `LLM_EFFORT` | `low` / `medium` (default) / `high`. |
| `AUTO_PUBLISH_MIN_CONFIDENCE` | Minimum extraction confidence before auto-publishing (default `0.75`). |
| `BRIEFING_AUTO_PUBLISH` | `true` publishes the Daily Briefing without review. The default is to keep it as a draft for an editor. |
| `SEC_USER_AGENT` | Required before you enable the SEC EDGAR 8-K source. SEC asks for a descriptive agent such as `Cyberattacks.fyi ops@your-domain`. |
| `NVD_API_KEY` | Optional. Raises NVD rate limits. |
| `FETCH_USER_AGENT` | User agent for feed requests. |
| `PIPELINE_TIME_BUDGET_MS`, `PIPELINE_MAX_CONTINUATIONS` | Per-invocation time budget and the maximum number of chained continuations. |

### 4. Editors

1. Under Authentication → Providers, turn off **Allow new users to sign up**. Editors are invited, never self-registered.
2. Create the editor under Authentication → Users ("Add user").
3. Grant access in the SQL editor:

   ```sql
   insert into public.admin_users (user_id, email)
   select id, email from auth.users where email = '<editor email>';
   ```

The dashboard renders only for listed editors. RLS (`public.is_admin()`) is what actually protects the data.

### 5. Frontend

Set these environment variables wherever the Next.js app runs (Vercel or any Node host). `.env.example` lists them:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon (publishable) key. It is read-only through RLS. |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL, used for sitemap, canonical links and Open Graph. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Address shown on `/contact`. Leave empty to hide it. |

```bash
npm ci
npm run build && npm start
```

No secret key is ever sent to the browser. Without the Supabase variables, the site renders and says that it is not configured. It never shows placeholder data.

### 6. First run

1. Sign in at `/admin` and press **Run ingestion now**.
2. Check **Sources** for feeds that fail. Feed URLs change over time, so edit or disable those.
3. Review **Review queue** and publish what the sources support.
4. Enable the optional sources (SEC EDGAR 8-K, ransomware.live) once you have decided on your policy. Leak-site claims are always "alleged" and always reviewed.

### 7. Backfilling earlier reports (optional)

The daily run reads only each feed's newest items, so a new database starts with recent reporting only. A one-off backfill reads further back. Start it from the SQL editor, one source at a time:

```sql
select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/ingest',
  headers := jsonb_build_object('Content-Type', 'application/json',
    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
  body := '{"sources": ["securityweek"], "backfill": {"max_age_days": 90}}'::jsonb,
  timeout_milliseconds := 30000
);
```

- Feeds with `paging` in their source config (WordPress `?paged=N`, Blogger) are read page by page. Reading stops at the first page that is entirely older than `max_age_days` (1–730), after `max_pages` pages (default 30, at most 100), or before the run's time budget runs out. To continue further back, run again with `"start_page"` set to the next page.
- Other feeds only serve their latest items; a backfill just reads those with the wider window.
- CISA KEV, NVD and SEC EDGAR use `max_age_days` as their lookback. NVD allows at most 120 days.
- Backfilled reports go through the normal pipeline: prefilter, extraction, deduplication and review rules. Every relevant report is sent to Claude, so a large backfill has a real cost. Check how many reports are waiting (`select status, count(*) from source_items group by 1`) before you set `ANTHROPIC_API_KEY` or start the run.
- Reports fetched while `ANTHROPIC_API_KEY` is not set wait as "needs LLM". Once the key is set, the hourly watchdog starts processing them, oldest first.
- Records reported more than 7 days before an edition never appear in the Daily Briefing.

## How the Supabase pipeline works

1. **Fetch.** Every enabled source in the registry (`public.sources`) is fetched with timeouts and retries. One failing source never stops the run; its error is recorded on the source and in `ingestion_logs`. Only titles, links and short excerpts are stored, never full articles.
2. **Classify and extract.** Claude classifies each report into one of these:
   - confirmed attack, reported attack or alleged attack;
   - vulnerability or advisory;
   - potential threat, non-malicious incident or not relevant.

   For attacks, it extracts structured fields only when the report states them. Values that are not stated stay null and are shown as "Not disclosed". The attack date and the reported date are separate fields.
3. **Deduplicate.** Each candidate is compared with existing incidents for the same organisation within 60 days. Category, dates, actor and description are compared, with an LLM check for ambiguous cases. The same company alone is never enough to merge. A match adds a source and fills in missing fields, with every change recorded in `incident_revisions`. Uncertain matches are queued for an editor as possible duplicates.
4. **Store and publish.**
   - Vulnerabilities and advisories go to `advisories`, never to incidents.
   - Incidents are published automatically only if all of these hold: the source allows auto-publish, the extraction is confident, and the claim is not alleged.
   - Everything else goes to the review queue.
   - A database trigger prevents publishing any incident without a linked source.
5. **Log.** Each run records counters, a summary and per-source logs, all visible in `/admin`.
6. **Briefing.** After a run, the Daily Briefing is drafted from newly published records reported in the past week. An editor reviews it before publishing, unless `BRIEFING_AUTO_PUBLISH=true`.

The public pages also explain the methodology at `/methodology` and list sources at `/sources`.

## Local development and tests (Supabase)

The `scripts/local-stack` directory has a Docker-free stand-in for the Supabase stack: plain Postgres, a small REST/auth gateway and a Deno functions server. It exists for testing; production uses Supabase. See [`scripts/local-stack/README.md`](../scripts/local-stack/README.md). With Docker available, `supabase start` works too.

```bash
npm run dev          # Next.js on http://localhost:3000
npm run typecheck
npm run build
```

Pipeline tests (Deno):

```bash
cd supabase/functions
deno test -A tests/                                   # unit tests
INTEGRATION=1 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... \
  deno test -A tests/                                 # + end-to-end against a local database
```

The integration test uses fictional fixture feeds and a mock extractor. It makes no network or LLM calls and removes everything it creates.
