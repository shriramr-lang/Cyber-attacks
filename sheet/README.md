# The Google Sheet backend

Cyberattacks.fyi keeps its data in one Google Sheet. Three parts work on it:

| Part | What it does | Where |
| --- | --- | --- |
| **Apps Script web app** | Fetches the feeds every morning (05:00 in the script's time zone), queues articles, validates and stores extraction results, serves published records | `sheet/Code.gs`, pasted into the sheet |
| **Daily Claude scheduled task** | Reads the queued articles, writes structured records back through the web app, writes the Daily Briefing | prompt: `sheet/DAILY_TASK.md` |
| **Website** (Vercel) | Reads published records from the web app every 5 minutes | `src/lib/sheet.ts` |

Editors work in the sheet itself. The site never shows a record whose `status` is not `published`.

## Tabs

| Tab | One row per | Edit by hand? |
| --- | --- | --- |
| `incidents` | incident (`CA-000001`, …) | Yes: set `status` to `published`, `review` or `rejected`; correct any field. `review_note` says why a record waits. The technical analysis is in `initial_access`, `exploited_cves`, `affected_technology`, `how_it_happened`, `root_cause`, `response` and `discovered_date`; clear `enriched_at` to have an enrichment run look at a record again. |
| `links` | source article of an incident | Yes, to add or remove a source. Keep `public_id` matching the incident. |
| `queue` | article waiting for (or done with) extraction | No. Text is deleted once an article is processed. |
| `advisories` | vulnerability or advisory (CISA KEV, NVD, CISA advisories, reports) | Rarely. |
| `briefings` | Daily Briefing edition | Set `status` to `draft` to hide one. |
| `feeds` | source | Yes: add a feed, set `enabled` to FALSE to pause one. `type` is `rss`, `cisa_kev` or `nvd`. |
| `runs` | daily task run | No. |

Lists are stored as text: `secondary_categories` and `cve_ids` are comma-separated, `data_compromised` is separated by semicolons.

## Setting it up

1. Create a Google Sheet. Open **Extensions → Apps Script**, replace the sample code with `sheet/Code.gs`, and set `WRITE_KEY` to a long random value (for example `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`). Never commit the key.
2. Choose `setup` in the toolbar's function menu and click **Run**. Allow access when Google asks. This creates the tabs, adds the default feeds and schedules the daily feed fetch.
3. Click **Deploy → New deployment → Web app**, with *Execute as*: **Me** and *Who has access*: **Anyone**. Copy the URL ending in `/exec`.
4. On Vercel, set `SHEET_API_URL` to that URL (server-side only, no `NEXT_PUBLIC_` prefix) and, optionally, `SHEET_EDIT_URL` to the sheet's own link so `/admin` can point editors to it. Redeploy.
5. Create the daily Claude scheduled task in a cloud environment that allows `script.google.com` and `script.googleusercontent.com`. Use the prompt printed by:

   ```bash
   node scripts/sheet-task-prompt.mjs https://script.google.com/macros/s/<id>/exec <file-holding-the-write-key>
   ```

   The output holds the key: paste it into the scheduled task only.

**After changing `Code.gs`**, paste the new version and then click **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**. The URL stays the same; without a new version, the web app keeps running the old code.

## The web app's API

- `GET <url>?view=site`: published incidents, their links, published briefings, feeds and run status. `?view=advisories`: all advisories. `?view=status`: last run and queue size. No key; published data only.
- `POST <url>` with a JSON body `{"key": WRITE_KEY, "action": ..., ...}`:
  - `collect`: fetch every enabled feed now.
  - `recent {days}`: incidents of the last N days (default 120), for spotting follow-up reports.
  - `next_batch {limit}`: lease up to `limit` (max 25) waiting articles for an hour.
  - `submit {results}`: one result per article (see `sheet/DAILY_TASK.md`). Returns what was created, merged and rejected.
  - `enrich_batch {limit}`: lease up to `limit` (max 10) published or review records that have no technical analysis yet, newest first, with the text of up to three of their source articles, fetched now.
  - `enrich {results}`: save one technical analysis per record (see `sheet/ENRICH_TASK.md`). A result with nothing in it marks the record as done.
  - `records {offset, limit}`: the written text and technical fields of live (published or review) records, by public_id, `limit` at most 100. For the editorial pass.
  - `revise {results}`: rewrite or clear fields of existing records (see `sheet/REVISE_TASK.md`). Only the fields present change; `null`, `""` or `[]` clears one. `"reenrich": true` sends a record back to the enrichment queue.
  - `set_status {items}`: an editor's decision on records, `[{public_id, status, verification, review_note}]`. `status` is `published`, `review` or `rejected`; `verification` is `confirmed`, `reported` or `alleged`. The scheduled tasks never call it.
  - `feeds {items}`: add feeds or change them, by `slug`. Only the fields present change; a new feed needs `name` and `feed_url`. Set `enabled` to `false` to stop fetching one.
  - `preview_feed {url, page}`: fetch and parse a feed without queueing anything, to judge it before adding it: item count, how many look relevant, dates, link hosts and text length.
  - `collect {slugs}`: as `collect`, limited to the listed feeds.
  - `backfill {slug, days, from_page, pages}`: queue older articles from a feed's archive pages (`?paged=2`, `3`, … as WordPress serves them), back to `days` ago. Reads at most five pages per call; call again from `next_page` until `done`.
  - `enqueue {items}`, `advisories {items}`, `briefing {...}`, `run {...}`, `status`.

Google answers both with a redirect to `script.googleusercontent.com`: use `curl -L`, or anything that follows redirects.

## Publication rules

A new incident is published at once when it is confirmed or reported (not alleged), its feed has `auto_publish` TRUE and `reliability` high, the extraction confidence is at least 0.75, and no other incident for the same organisation was reported within 45 days. Otherwise it gets `status` `review` and a `review_note`. Follow-up reports merge into the existing record: blanks are filled, counts only go up, severity never drops, and verification can be upgraded (an alleged record that becomes confirmed by a high-reliability source is published). For the technical analysis, CVEs and technology lists are combined, a longer account of how or why it happened replaces a shorter one, and a new response is added below the old one as a dated update.

## Article text

Feeds that carry only a teaser (under 1,500 characters) get the article page fetched as well, so the analysis can see how and why an attack happened; the readable paragraphs are kept, up to 8,000 characters per queued article. Sites that refuse the fetch keep the feed text.

## Enrichment runs

Records created before the technical fields existed, or whose first article said nothing technical, have an empty `enriched_at`. To fill them in, start one or more cloud sessions with the prompt from `node scripts/sheet-task-prompt.mjs <url> <key-file> enrich`. Each leases records five at a time, reads their sources and calls `enrich`.

## Editorial standard

All published text follows `sheet/EDITORIAL_STANDARD.md`: plain declarative prose, no em or en dashes, no "not X but Y", no flourishes, sentence-case headlines, rupees in Indian format, British spelling, nothing invented. `sheet-task-prompt.mjs` puts it into every task prompt. The sheet itself refuses descriptions, notes, technical text and briefings that contain an em or en dash, so a task has to rewrite them before they are stored.

To bring existing records up to the standard, start cloud sessions with the prompt from `node scripts/sheet-task-prompt.mjs <url> <key-file> revise`, each with a range at the end ("Your range: offset 0, count 70"). Each reads its records through `records` and sends only the fields it rewrote through `revise`.

## Testing

```bash
node --test sheet/test/code.test.mjs   # Code.gs against fakes of the Apps Script services, plus the site's reader
node sheet/test/serve.mjs              # a fake web app with fictional records on http://localhost:8787/exec
SHEET_API_URL=http://localhost:8787/exec npm run dev
```
