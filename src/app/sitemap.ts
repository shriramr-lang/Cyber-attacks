import type { MetadataRoute } from "next";
import { categorySlug, countrySlug, MIN_INDEXABLE, tally } from "@/lib/browse";
import { DEMO_MODE, isConfigured, SITE_URL } from "@/lib/config";
import { getBriefingArchive, getIndex } from "@/lib/data";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (DEMO_MODE) return []; // fictional records are never offered to search engines
  const pages = ["", "/database", "/countries", "/attacks", "/industries", "/analytics", "/briefing", "/newsletter", "/advisories", "/about", "/methodology", "/disclaimer", "/contact"];
  const out: MetadataRoute.Sitemap = pages.map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "daily", priority: p === "" ? 1 : 0.6 }));
  if (!isConfigured) return out;
  try {
    const [index, briefings] = await Promise.all([getIndex(), getBriefingArchive(1000)]);
    // Browse pages with enough records to be useful; thinner ones are noindex and left out.
    const latest = (key: (e: (typeof index)[number]) => string | null) => {
      const m = new Map<string, string>();
      for (const e of index) {
        const k = key(e);
        if (k && (!m.has(k) || e.added > m.get(k)!)) m.set(k, e.added);
      }
      return m;
    };
    const byCountry = latest((e) => e.country);
    for (const { key, n } of tally(index, (e) => e.country)) {
      const slug = countrySlug(key);
      if (slug && n >= MIN_INDEXABLE) out.push({ url: `${SITE_URL}/countries/${slug}`, lastModified: byCountry.get(key), changeFrequency: "daily", priority: 0.7 });
    }
    const byCategory = latest((e) => e.category);
    for (const { key, n } of tally(index, (e) => e.category)) {
      if (key !== "other" && n >= MIN_INDEXABLE) out.push({ url: `${SITE_URL}/attacks/${categorySlug(key)}`, lastModified: byCategory.get(key), changeFrequency: "daily", priority: 0.7 });
    }
    const byIndustry = latest((e) => e.industry);
    for (const { key, n } of tally(index, (e) => e.industry)) {
      if (key !== "other" && n >= MIN_INDEXABLE) out.push({ url: `${SITE_URL}/industries/${key}`, lastModified: byIndustry.get(key), changeFrequency: "daily", priority: 0.6 });
    }
    for (const e of index.slice(0, 45_000)) {
      out.push({ url: `${SITE_URL}/incidents/${e.slug}`, lastModified: e.added, changeFrequency: "weekly", priority: 0.5 });
    }
    for (const b of briefings) out.push({ url: `${SITE_URL}/briefing/${b.edition_date}`, changeFrequency: "yearly", priority: 0.4 });
  } catch {
    // The static pages are still worth listing if the database is unavailable.
  }
  return out;
}
