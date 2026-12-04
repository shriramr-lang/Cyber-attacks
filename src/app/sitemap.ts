import type { MetadataRoute } from "next";
import { DEMO_MODE, isConfigured, SITE_URL } from "@/lib/config";
import { getBriefingArchive, getIndex } from "@/lib/data";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (DEMO_MODE) return []; // fictional records are never offered to search engines
  const pages = ["", "/database", "/analytics", "/briefing", "/advisories", "/about", "/methodology", "/sources", "/disclaimer", "/contact"];
  const out: MetadataRoute.Sitemap = pages.map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "daily", priority: p === "" ? 1 : 0.6 }));
  if (!isConfigured) return out;
  try {
    const [index, briefings] = await Promise.all([getIndex(), getBriefingArchive(1000)]);
    for (const e of index.slice(0, 45_000)) {
      out.push({ url: `${SITE_URL}/incidents/${e.slug}`, lastModified: e.added, changeFrequency: "weekly", priority: 0.5 });
    }
    for (const b of briefings) out.push({ url: `${SITE_URL}/briefing/${b.edition_date}`, changeFrequency: "yearly", priority: 0.4 });
  } catch {
    // The static pages are still worth listing if the database is unavailable.
  }
  return out;
}
