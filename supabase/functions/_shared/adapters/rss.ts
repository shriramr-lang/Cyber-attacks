import { fetchWithRetry } from "../http.ts";
import { type FeedEntry, parseFeed } from "../rss.ts";
import { extractCves, isoDate, stripHtml, truncate } from "../text.ts";
import type { Adapter, AdapterContext, FetchedItem, SourceRow } from "../types.ts";

const ACCEPT = "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5";
const BLOGGER_PAGE_SIZE = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * URL of archive page `page` (1 = newest) for feeds whose source config sets
 * `paging`, or null when the feed cannot be paged:
 *   "wordpress": the feed URL with ?paged=N
 *   "blogger":   config.paging_url with start-index / max-results
 */
export function archivePageUrl(source: Pick<SourceRow, "feed_url" | "config">, page: number): string | null {
  const style = source.config?.paging;
  if (style === "wordpress" && source.feed_url) {
    const url = new URL(source.feed_url);
    if (page > 1) url.searchParams.set("paged", String(page));
    return url.toString();
  }
  if (style === "blogger" && typeof source.config?.paging_url === "string") {
    const url = new URL(source.config.paging_url);
    url.searchParams.set("start-index", String(1 + (page - 1) * BLOGGER_PAGE_SIZE));
    url.searchParams.set("max-results", String(BLOGGER_PAGE_SIZE));
    return url.toString();
  }
  return null;
}

async function fetchFeed(url: string, ctx: AdapterContext): Promise<FeedEntry[]> {
  const res = await fetchWithRetry(url, { headers: { "User-Agent": ctx.userAgent, Accept: ACCEPT } });
  return parseFeed(await res.text());
}

/**
 * Reads archive pages back to `cutoff` during a backfill. Stops at the end of
 * the archive, at the first page that is entirely older than the cutoff, after
 * `maxPages`, or when the run's time budget is nearly spent.
 */
async function fetchArchive(source: SourceRow, ctx: AdapterContext, cutoff: number): Promise<FeedEntry[]> {
  const { startPage, maxPages } = ctx.backfill!;
  const entries: FeedEntry[] = [];
  const seen = new Set<string>();
  const lastPage = startPage + maxPages - 1;
  for (let page = startPage; page <= lastPage; page++) {
    if (ctx.deadline && Date.now() > ctx.deadline - 20_000) break;
    let batch: FeedEntry[];
    try {
      batch = await fetchFeed(archivePageUrl(source, page)!, ctx);
    } catch (err) {
      // The first page must load; a later failure (e.g. 404 past the end of
      // the archive) keeps what has been read so far.
      if (page === startPage) throw err;
      break;
    }
    const fresh = batch.filter((e) => !seen.has(e.url));
    for (const e of fresh) seen.add(e.url);
    entries.push(...fresh);
    if (!fresh.length) break;
    if (fresh.every((e) => e.publishedAt && new Date(e.publishedAt).getTime() < cutoff)) break;
    if (page < lastPage) await sleep(300);
  }
  return entries;
}

/** Generic RSS/Atom adapter for publications and official advisory feeds. */
export const rssAdapter: Adapter = async (source, ctx) => {
  if (!source.feed_url) throw new Error("Source has no feed_url");
  const maxAgeDays = ctx.backfill?.maxAgeDays ?? Number(source.config?.max_age_days ?? 14);
  const cutoff = ctx.now.getTime() - maxAgeDays * 86_400_000;
  const entries = ctx.backfill && archivePageUrl(source, 1)
    ? await fetchArchive(source, ctx, cutoff)
    : await fetchFeed(source.feed_url, ctx);

  return entries
    .filter((e) => !e.publishedAt || new Date(e.publishedAt).getTime() >= cutoff)
    .map((e): FetchedItem => {
      const summary = stripHtml(e.summaryHtml);
      const body = stripHtml(e.contentHtml) || summary;
      const excerpt = truncate(summary || body, 600) || null;
      const item: FetchedItem = {
        url: e.url,
        externalId: e.guid,
        title: truncate(e.title, 400),
        excerpt,
        // Feed-provided text only (no scraping). Used for extraction, then cleared.
        bodyText: truncate(body, 6000) || null,
        author: e.author,
        publishedAt: e.publishedAt,
        kind: source.content_kind === "advisories" ? "advisory" : "report",
      };
      if (item.kind === "advisory") {
        item.advisory = {
          external_id: `${source.slug}:${e.guid ?? e.url}`.slice(0, 500),
          kind: "advisory",
          title: truncate(e.title, 400),
          summary: excerpt,
          url: e.url,
          published_date: isoDate(e.publishedAt) ?? isoDate(ctx.now)!,
          cve_ids: extractCves(`${e.title} ${summary} ${body}`).slice(0, 50),
          vendor: null,
          product: null,
          cvss_score: null,
          severity: "unknown",
          exploited_in_wild: /exploited|in the wild|active exploitation/i.test(`${e.title} ${summary}`),
          ransomware_use: null,
          remediation_due: null,
        };
      }
      return item;
    });
};
