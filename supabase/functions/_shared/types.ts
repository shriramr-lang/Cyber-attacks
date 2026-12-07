import type { AttackCategory, AttributionBasis, Industry, OrganisationType, Severity } from "./taxonomy.ts";

export interface SourceRow {
  id: string;
  slug: string;
  name: string;
  homepage_url: string;
  feed_url: string | null;
  source_type: string;
  integration_method: string;
  adapter: "rss" | "cisa_kev" | "nvd" | "sec_8k" | "ransomware_live" | "manual";
  content_kind: "incidents" | "advisories" | "mixed";
  reliability: "high" | "medium" | "low" | "unreliable";
  enabled: boolean;
  auto_publish: boolean;
  config: Record<string, unknown>;
  consecutive_failures: number;
  items_fetched_total: number;
}

export interface AdvisoryRecord {
  external_id: string;
  kind: "vulnerability" | "advisory";
  title: string;
  summary: string | null;
  url: string;
  published_date: string; // YYYY-MM-DD
  cve_ids: string[];
  vendor: string | null;
  product: string | null;
  cvss_score: number | null;
  severity: Severity;
  exploited_in_wild: boolean;
  ransomware_use: boolean | null;
  remediation_due: string | null;
}

/** An incident delivered in structured form by a source (no LLM needed). */
export interface StructuredIncident {
  organisation_name: string;
  organisation_type: OrganisationType;
  industry: Industry | null;
  country_code: string | null;
  category: AttackCategory;
  verification: "confirmed" | "reported" | "alleged";
  reported_date: string;
  description: string;
  threat_actor: string | null;
  threat_actor_type: string | null;
  attribution_basis: AttributionBasis | null;
}

export interface FetchedItem {
  url: string;
  externalId: string | null;
  title: string;
  excerpt: string | null;
  bodyText: string | null;
  author: string | null;
  publishedAt: string | null; // ISO timestamp
  kind: "report" | "advisory" | "structured_incident";
  advisory?: AdvisoryRecord;
  structured?: StructuredIncident;
}

/**
 * One-off archive backfill requested for a run (never set by the daily schedule).
 * Feeds with a `paging` config are read page by page back to `maxAgeDays`;
 * KEV and NVD use `maxAgeDays` as their lookback.
 */
export interface Backfill {
  maxAgeDays: number;
  /** First archive page to read (1 = the feed's front page). */
  startPage: number;
  /** Most pages to read per feed in this run. */
  maxPages: number;
}

export interface AdapterContext {
  now: Date;
  userAgent: string;
  backfill?: Backfill;
  /** Epoch ms after which adapters should stop starting new requests. */
  deadline?: number;
}

export type Adapter = (source: SourceRow, ctx: AdapterContext) => Promise<FetchedItem[]>;
