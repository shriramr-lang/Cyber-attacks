import { env } from "../env.ts";
import { fetchWithRetry } from "../http.ts";
import { truncate } from "../text.ts";
import type { Severity } from "../taxonomy.ts";
import type { Adapter, FetchedItem } from "../types.ts";

interface NvdCve {
  id: string;
  published: string;
  descriptions?: { lang: string; value: string }[];
  metrics?: Record<string, { cvssData?: { baseScore?: number; baseSeverity?: string } }[]>;
  cisaExploitAdd?: string;
}

const SEVERITY_MAP: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low" };

function nvdTimestamp(d: Date) {
  return d.toISOString().replace("Z", ""); // NVD expects yyyy-MM-ddTHH:mm:ss.SSS (UTC)
}

/** NIST NVD CVE API 2.0 — critical-severity CVEs only. Vulnerabilities, never incidents. */
export const nvdAdapter: Adapter = async (source, ctx) => {
  const base = source.feed_url ?? "https://services.nvd.nist.gov/rest/json/cves/2.0";
  // NVD accepts at most a 120-day publication window per request.
  const lookback = ctx.backfill ? Math.min(ctx.backfill.maxAgeDays, 120) : Math.min(Number(source.config?.lookback_days ?? 2), 30);
  const severity = String(source.config?.min_severity ?? "CRITICAL").toUpperCase();
  const url = new URL(base);
  url.searchParams.set("pubStartDate", nvdTimestamp(new Date(ctx.now.getTime() - lookback * 86_400_000)));
  url.searchParams.set("pubEndDate", nvdTimestamp(ctx.now));
  url.searchParams.set("cvssV3Severity", severity);
  url.searchParams.set("resultsPerPage", ctx.backfill ? "2000" : "200");

  const headers: Record<string, string> = { "User-Agent": ctx.userAgent, Accept: "application/json" };
  const apiKey = env.nvdApiKey();
  if (apiKey) headers.apiKey = apiKey;
  const res = await fetchWithRetry(url.toString(), { headers, timeoutMs: 30_000 });
  const data = (await res.json()) as { vulnerabilities?: { cve: NvdCve }[] };

  return (data.vulnerabilities ?? []).map(({ cve }): FetchedItem => {
    const description = cve.descriptions?.find((d) => d.lang === "en")?.value ?? "";
    const metric = cve.metrics?.cvssMetricV40?.[0] ?? cve.metrics?.cvssMetricV31?.[0] ?? cve.metrics?.cvssMetricV30?.[0];
    const score = metric?.cvssData?.baseScore ?? null;
    const sev = SEVERITY_MAP[String(metric?.cvssData?.baseSeverity ?? "").toUpperCase()] ?? "unknown";
    const detailUrl = `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve.id)}`;
    const title = truncate(`${cve.id}: ${description.split(/(?<=\.)\s/)[0] ?? ""}`, 300);
    return {
      url: detailUrl,
      externalId: cve.id,
      title,
      excerpt: truncate(description, 600) || null,
      bodyText: null,
      author: null,
      publishedAt: new Date(cve.published + (cve.published.endsWith("Z") ? "" : "Z")).toISOString(),
      kind: "advisory",
      advisory: {
        external_id: `nvd:${cve.id}`,
        kind: "vulnerability",
        title,
        summary: description || null,
        url: detailUrl,
        published_date: cve.published.slice(0, 10),
        cve_ids: [cve.id],
        vendor: null,
        product: null,
        cvss_score: typeof score === "number" ? score : null,
        severity: sev,
        exploited_in_wild: Boolean(cve.cisaExploitAdd),
        ransomware_use: null,
        remediation_due: null,
      },
    };
  });
};
