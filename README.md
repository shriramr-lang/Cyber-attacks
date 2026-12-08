# Cyberattacks.fyi

A public, searchable record of publicly reported cyberattacks around the world, updated every 24 hours.

Every incident links to at least one traceable source. Missing values are shown as "Not disclosed" and never guessed. Vulnerabilities and advisories are kept in a separate section and are never counted as attacks.

- **Frontend**: Next.js (App Router) with React, TypeScript, Tailwind CSS and D3, on Vercel. The site is read-only and cached for 5 minutes.
- **Data**: one Google Sheet. An Apps Script web app bound to it fetches the feeds, validates and stores records, and serves the published ones.
- **Extraction**: a daily Claude scheduled task reads the queued articles, classifies them and extracts structured records, then writes them back through the web app.
- **Editing**: editors review and correct records in the sheet itself.

Setup, the sheet's tabs, its API and the publication rules are in [`sheet/README.md`](sheet/README.md). The site previously ran on Supabase; that code still works and is described in [`docs/supabase-backend.md`](docs/supabase-backend.md).

---

## How a report becomes a record

1. **Collect** (Apps Script, every morning). Every enabled feed in the `feeds` tab is fetched: RSS and Atom feeds from security publications and CISA, the CISA Known Exploited Vulnerabilities catalogue and NIST's NVD (critical CVEs). One failing feed never stops the others; its error is written to the tab. Articles that pass a keyword filter go to the `queue` tab; KEV and NVD entries go straight to `advisories`.
2. **Extract** (Claude scheduled task, daily). The task leases queued articles in batches and classifies each one: confirmed, reported or alleged attack; vulnerability or advisory; potential threat, non-malicious incident or not relevant. For attacks it extracts only facts the article states. Unstated values stay empty and show as "Not disclosed". The attack date and the reported date are separate fields. A follow-up report about a recorded incident is merged into it instead of creating a new one.
3. **Validate and store** (Apps Script). Every field is checked again in code: unknown values are dropped, future dates removed, attributions without a basis cleared, and severity raised to match a disclosed scale. Vulnerabilities and advisories go to `advisories`, never to incidents. Article text is deleted from the queue once processed.
4. **Publish.** Confirmed and reported incidents from high-reliability feeds with confident extractions are published at once. Alleged claims, other feeds, low confidence and possible duplicates wait in the sheet with a `review_note` until an editor sets their status.
5. **Brief and log.** The task writes the Daily Briefing from the day's published records and logs the run in the `runs` tab.

The public pages explain the methodology at `/methodology` and list sources at `/sources`.

---

## Demo mode

`NEXT_PUBLIC_DEMO_MODE=1` builds a demonstration of the site that needs no data source. It is for showing the design and features only.

- Every page shows the banner "Demo: all records are fictional", and incident pages are labelled "Fictional demo record".
- The data is generated in code (`src/lib/demo/`). Organisations use well-known sample-company names such as Contoso and Fabrikam. Threat actors, publications and advisories are invented, links go to `example.com/.org/.net`, and CVE-style IDs use the impossible year 0000. Records are generated day by day, so they keep their IDs, and a new batch "arrives" after 05:17 UTC each day.
- Search engines are kept out: `robots.txt` disallows everything, pages carry `noindex`, responses send `X-Robots-Tag: noindex`, the sitemap is empty and structured data is omitted.
- `/admin` is switched off.

Never set it on the real site. The flag is off unless it is exactly `1`.

---

## Local development

```bash
npm run dev                            # Next.js on http://localhost:3000 (set SHEET_API_URL, or NEXT_PUBLIC_DEMO_MODE=1)
npm run typecheck
npm run build
node --test sheet/test/code.test.mjs   # the Apps Script code and the site's sheet reader
node sheet/test/serve.mjs              # fake web app with fictional records for local testing
```

## Project structure

```
src/app/                 Pages (App Router): home, database, incidents/[slug], analytics,
                         briefing, advisories, sources, methodology, about, contact, disclaimer,
                         admin (points editors to the sheet), api/index (compact data index)
src/components/          UI: cloud/ (Cyber Cloud canvas), charts/, analytics/, admin/, ...
src/lib/                 Data access (server-only), taxonomy, formatting, aggregation
src/lib/sheet.ts         Reads the sheet's web app and builds the in-memory dataset
src/lib/memory/          Queries over an in-memory dataset (sheet and demo)
sheet/                   Code.gs (Apps Script), DAILY_TASK.md (scheduled task prompt), tests
supabase/, scripts/local-stack/   The retired Supabase backend
```

## Data principles

- No fabricated incidents, figures, dates or attributions.
- At least one traceable source per incident, enforced in the database.
- Separate the attack date from the reported date.
- Distinguish confirmed, reported and alleged.
- Keep vulnerabilities and advisories apart from attacks.
- Show missing data as missing, never as zero.
- The database covers publicly reported incidents only. It is not a measure of how many attacks happen worldwide.
