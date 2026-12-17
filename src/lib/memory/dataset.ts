// A whole public dataset held in memory. The demo (fictional data) and the
// Google Sheet backend both build one; ./queries.ts answers the public pages
// from it, the same way ../data.ts would from Supabase.
import type { RawIndex } from "../index-data";
import type { Advisory, Briefing, Incident, PublicSource, Revision, SiteStatus, SourceLink } from "../types";

export interface Dataset {
  /** Newest first, like the public feed (reported date, then public ID, both descending). */
  incidents: Incident[];
  byPublicId: Map<string, Incident>;
  /** Keyed by incident id. */
  sources: Map<string, SourceLink[]>;
  revisions: Map<string, Revision[]>;
  /** Lower-case text searched by the database page, keyed by incident id. */
  searchText: Map<string, string>;
  /** Newest first. */
  briefings: Briefing[];
  /** Newest first. */
  advisories: Advisory[];
  registry: PublicSource[];
  status: SiteStatus;
  index: RawIndex;
}

export const INDEX_COLUMNS = [
  "public_id", "slug", "organisation", "organisation_id", "country", "industry", "category", "reported", "attack", "severity",
  "verification", "affected", "financial", "actor", "added", "access",
];

/** The compact index behind the home page chart, map and trends. */
export function buildIndex(incidents: Incident[], generatedAt: string): RawIndex {
  return {
    generated_at: generatedAt,
    columns: INDEX_COLUMNS,
    rows: incidents.map((i) => [
      i.public_id, i.slug, i.organisation_name, i.organisation_id, i.country_code, i.industry_slug, i.category, i.reported_date,
      i.attack_date, i.severity, i.verification_status, i.affected_count, i.financial_impact_usd, i.threat_actor_name,
      i.created_at.slice(0, 10), i.technical?.initial_access ?? null,
    ]),
  };
}

export const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
