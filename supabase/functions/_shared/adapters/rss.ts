import { fetchWithRetry } from "../http.ts";
import { parseFeed } from "../rss.ts";
import { extractCves, isoDate, stripHtml, truncate } from "../text.ts";
import type { Adapter, FetchedItem } from "../types.ts";

/** Generic RSS/Atom adapter for publications and official advisory feeds. */
export const rssAdapter: Adapter = async (source, ctx) => {
  if (!source.feed_url) throw new Error("Source has no feed_url");
  const res = await fetchWithRetry(source.feed_url, {
    headers: {
      "User-Agent": ctx.userAgent,
      Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
    },
  });
  const entries = parseFeed(await res.text());
  const maxAgeDays = Number(source.config?.max_age_days ?? 14);
  const cutoff = ctx.now.getTime() - maxAgeDays * 86_400_000;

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
