import { fetchWithRetry } from "../http.ts";
import { truncate } from "../text.ts";
import type { Industry } from "../taxonomy.ts";
import type { Adapter, FetchedItem } from "../types.ts";

interface Victim {
  post_title?: string;
  victim?: string;
  group_name?: string;
  group?: string;
  discovered?: string;
  published?: string;
  country?: string;
  activity?: string;
}

const SECTOR_MAP: [RegExp, Industry][] = [
  [/health|hospital|medical|clinic/i, "healthcare"],
  [/education|school|universit/i, "education"],
  [/government|public sector|municipal/i, "government"],
  [/financ|bank|insurance/i, "financial-services"],
  [/technolog|software|it services/i, "technology"],
  [/telecom/i, "telecommunications"],
  [/retail|consumer|e-?commerce/i, "retail"],
  [/manufactur|industrial/i, "manufacturing"],
  [/energy|utilit|oil|gas|water/i, "energy"],
  [/transport|logistic|shipping|aviation/i, "transportation"],
  [/hospitality|tourism|travel|hotel/i, "hospitality"],
  [/legal|law|accounting|consult|business services/i, "professional-services"],
  [/construct|real estate/i, "construction-real-estate"],
  [/agricultur|food/i, "food-agriculture"],
  [/pharma|biotech/i, "pharmaceuticals"],
  [/media|entertainment/i, "media"],
];

/**
 * Ransomware.live recent victims (claims posted on ransomware leak sites).
 * Claims are stored as ALLEGED incidents and always go to the review queue.
 * Leak-site URLs are never stored or linked.
 */
export const ransomwareLiveAdapter: Adapter = async (source, ctx) => {
  const res = await fetchWithRetry(source.feed_url ?? "https://api.ransomware.live/v2/recentvictims", {
    headers: { "User-Agent": ctx.userAgent, Accept: "application/json" },
  });
  const victims = (await res.json()) as Victim[];
  const max = Number(source.config?.max_items ?? 100);

  return (Array.isArray(victims) ? victims : []).slice(0, max).flatMap((v): FetchedItem[] => {
    const name = (v.post_title ?? v.victim ?? "").trim();
    const group = (v.group_name ?? v.group ?? "").trim();
    const discovered = (v.discovered ?? v.published ?? "").slice(0, 10);
    if (!name || !group || !/^\d{4}-\d{2}-\d{2}$/.test(discovered)) return [];
    // Skip obfuscated/unnamed victims ("***", hashes, bare domains with stars).
    if (/\*{2,}/.test(name) || name.length < 3) return [];
    const country = /^[A-Z]{2}$/.test(v.country ?? "") ? v.country! : null;
    const industry = SECTOR_MAP.find(([re]) => re.test(v.activity ?? ""))?.[1] ?? null;
    const url = `https://www.ransomware.live/group/${encodeURIComponent(group)}#${encodeURIComponent(name)}`;
    return [{
      url,
      externalId: `${group}:${name}`,
      title: truncate(`${group} claims attack on ${name}`, 400),
      excerpt: null,
      bodyText: null,
      author: null,
      publishedAt: `${discovered}T00:00:00.000Z`,
      kind: "structured_incident",
      structured: {
        organisation_name: truncate(name, 200),
        organisation_type: "unknown",
        industry,
        country_code: country,
        category: "ransomware",
        verification: "alleged",
        reported_date: discovered,
        description: `The ${group} ransomware group listed ${name} on its data leak site, claiming responsibility for an attack. The claim has not been independently verified.`,
        threat_actor: group,
        threat_actor_type: "ransomware_group",
        attribution_basis: "claimed_by_actor",
      },
    }];
  });
};
