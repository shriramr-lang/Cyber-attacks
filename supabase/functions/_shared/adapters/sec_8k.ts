import { env } from "../env.ts";
import { ConfigError, fetchWithRetry } from "../http.ts";
import { stripHtml, truncate } from "../text.ts";
import type { Adapter, FetchedItem } from "../types.ts";

interface EftsHit {
  _id: string;
  _source: {
    ciks?: string[];
    display_names?: string[];
    file_date?: string;
    form?: string;
    adsh?: string;
    items?: string[];
    biz_locations?: string[];
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * SEC EDGAR full-text search for Form 8-K filings that mention Item 1.05
 * ("Material Cybersecurity Incidents"). Official company disclosures.
 * SEC fair-access policy requires a descriptive User-Agent with contact details
 * (SEC_USER_AGENT secret) and <= 10 requests/second.
 */
export const sec8kAdapter: Adapter = async (source, ctx) => {
  const ua = env.secUserAgent();
  if (!ua) throw new ConfigError("SEC_USER_AGENT is not set. Set it to e.g. 'Cyberattacks.fyi contact@yourdomain' before enabling this source.");
  const lookback = ctx.backfill?.maxAgeDays ?? Number(source.config?.lookback_days ?? 3);
  const start = new Date(ctx.now.getTime() - lookback * 86_400_000).toISOString().slice(0, 10);
  const end = ctx.now.toISOString().slice(0, 10);
  const search = new URL(source.feed_url ?? "https://efts.sec.gov/LATEST/search-index");
  search.searchParams.set("q", '"Item 1.05"');
  search.searchParams.set("forms", "8-K,8-K/A");
  search.searchParams.set("dateRange", "custom");
  search.searchParams.set("startdt", start);
  search.searchParams.set("enddt", end);

  const res = await fetchWithRetry(search.toString(), { headers: { "User-Agent": ua, Accept: "application/json" } });
  const data = (await res.json()) as { hits?: { hits?: EftsHit[] } };
  const items: FetchedItem[] = [];

  for (const hit of (data.hits?.hits ?? []).slice(0, ctx.backfill ? 100 : Number(source.config?.max_items ?? 25))) {
    const s = hit._source;
    const [adshFromId, filename] = hit._id.split(":");
    const adsh = s.adsh ?? adshFromId;
    const cik = s.ciks?.[0];
    if (!adsh || !cik || !filename) continue;
    const company = (s.display_names?.[0] ?? "").replace(/\s*\(CIK \d+\)\s*$/, "").replace(/\s*\([A-Z0-9.,\s-]+\)\s*$/, "").trim();
    const docUrl = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${adsh.replace(/-/g, "")}/${filename}`;

    let body = "";
    try {
      await sleep(250);
      const doc = await fetchWithRetry(docUrl, { headers: { "User-Agent": ua, Accept: "text/html" }, retries: 1 });
      const text = stripHtml(await doc.text());
      const idx = text.search(/Item\s*1\.05/i);
      body = text.slice(Math.max(0, idx === -1 ? 0 : idx - 200), (idx === -1 ? 0 : idx) + 5000);
    } catch (err) {
      body = `Filing text could not be retrieved: ${(err as Error).message}`;
    }

    items.push({
      url: docUrl,
      externalId: adsh,
      title: truncate(`Form ${s.form ?? "8-K"} filed by ${company || "unknown filer"}${s.file_date ? ` on ${s.file_date}` : ""}`, 400),
      excerpt: truncate(body, 600) || null,
      bodyText: truncate(
        `Official SEC filing. Filer: ${company}. Form: ${s.form ?? "8-K"}. Filed: ${s.file_date ?? "unknown"}. ` +
          `Items: ${(s.items ?? []).join(", ") || "not listed"}. Business location: ${(s.biz_locations ?? []).join("; ") || "not listed"}.\n\n${body}`,
        6000,
      ),
      author: company || null,
      publishedAt: s.file_date ? `${s.file_date}T00:00:00.000Z` : null,
      kind: "report",
    });
  }
  return items;
};
