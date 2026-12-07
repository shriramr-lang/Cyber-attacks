import { fetchWithRetry } from "../http.ts";
import { truncate } from "../text.ts";
import type { Adapter, FetchedItem } from "../types.ts";

interface KevEntry {
  cveID: string;
  vendorProject?: string;
  product?: string;
  vulnerabilityName?: string;
  dateAdded: string;
  shortDescription?: string;
  requiredAction?: string;
  dueDate?: string;
  knownRansomwareCampaignUse?: string;
}

/** CISA Known Exploited Vulnerabilities catalog (JSON). Produces vulnerabilities, never incidents. */
export const cisaKevAdapter: Adapter = async (source, ctx) => {
  const url = source.feed_url ?? "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
  const res = await fetchWithRetry(url, { headers: { "User-Agent": ctx.userAgent, Accept: "application/json" } });
  const data = (await res.json()) as { vulnerabilities?: KevEntry[] };
  const lookback = ctx.backfill?.maxAgeDays ?? Number(source.config?.lookback_days ?? 30);
  const cutoff = new Date(ctx.now.getTime() - lookback * 86_400_000).toISOString().slice(0, 10);

  return (data.vulnerabilities ?? [])
    .filter((v) => v.cveID && v.dateAdded && v.dateAdded >= cutoff)
    .map((v): FetchedItem => {
      const detailUrl = `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(v.cveID)}`;
      const title = truncate(
        [v.vendorProject, v.product].filter(Boolean).join(" ") + (v.vulnerabilityName ? `: ${v.vulnerabilityName}` : "") || v.cveID,
        400,
      );
      return {
        url: detailUrl,
        externalId: v.cveID,
        title,
        excerpt: v.shortDescription ? truncate(v.shortDescription, 600) : null,
        bodyText: null,
        author: null,
        publishedAt: `${v.dateAdded}T00:00:00.000Z`,
        kind: "advisory",
        advisory: {
          external_id: `kev:${v.cveID}`,
          kind: "vulnerability",
          title,
          summary: v.shortDescription ?? null,
          url: detailUrl,
          published_date: v.dateAdded,
          cve_ids: [v.cveID],
          vendor: v.vendorProject ?? null,
          product: v.product ?? null,
          cvss_score: null,
          severity: "unknown",
          exploited_in_wild: true,
          ransomware_use: v.knownRansomwareCampaignUse ? v.knownRansomwareCampaignUse.toLowerCase() === "known" : null,
          remediation_due: v.dueDate ?? null,
        },
      };
    });
};
