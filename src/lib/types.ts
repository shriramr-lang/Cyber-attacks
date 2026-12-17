export type AttackCategory =
  | "ransomware" | "data_breach" | "phishing" | "ddos" | "malware" | "business_email_compromise"
  | "supply_chain" | "insider_threat" | "cloud_compromise" | "espionage" | "other";
export type VerificationStatus = "confirmed" | "reported" | "alleged";
export type Severity = "critical" | "high" | "medium" | "low" | "unknown";
export type IncidentStatus = "ongoing" | "under_investigation" | "contained" | "resolved" | "unknown";
export type AttributionBasis =
  | "claimed_by_actor" | "attributed_by_authorities" | "attributed_by_researchers" | "attributed_by_victim" | "reported";
export type OrganisationType = "company" | "government" | "public_institution" | "non_profit" | "individual" | "other" | "unknown";
export type DatePrecision = "day" | "month" | "year";
export type InitialAccess =
  | "phishing" | "stolen_credentials" | "exploited_vulnerability" | "third_party" | "misconfiguration" | "brute_force"
  | "social_engineering" | "insider" | "malicious_software" | "other";

/** How it happened, why, and what was done about it, as far as the sources say. Every part is optional. */
export interface IncidentTechnical {
  initial_access: InitialAccess | null;
  exploited_cves: string[];
  affected_technology: string[];
  how_it_happened: string | null;
  root_cause: string | null;
  /** Paragraphs separated by blank lines; later ones start with "Update YYYY-MM-DD:". */
  response: string | null;
  discovered_date: string | null;
}

/** A row of the public `incident_feed` view. */
export interface Incident {
  id: string;
  public_id: string;
  slug: string;
  organisation_id: string;
  organisation_name: string;
  organisation_type: OrganisationType;
  industry_slug: string | null;
  industry_name: string | null;
  country_code: string | null;
  country_name: string | null;
  region: string | null;
  city: string | null;
  attack_date: string | null;
  attack_date_precision: DatePrecision | null;
  reported_date: string;
  created_at: string;
  updated_at: string;
  category: AttackCategory;
  secondary_categories: AttackCategory[] | null;
  description: string;
  threat_actor_id: string | null;
  threat_actor_name: string | null;
  attribution_basis: AttributionBasis | null;
  affected_count: number | null;
  affected_count_note: string | null;
  financial_impact_usd: number | null;
  financial_impact_note: string | null;
  data_compromised: string[] | null;
  severity: Severity;
  severity_rank: number;
  verification_status: VerificationStatus;
  incident_status: IncidentStatus;
  primary_source_url: string | null;
  primary_source_title: string | null;
  primary_source_name: string | null;
  source_count: number;
  /** Only the Google Sheet backend records it; null or absent when the sources do not say. */
  technical?: IncidentTechnical | null;
}

export interface SourceLink {
  incident_id: string;
  source_item_id: string;
  role: "primary" | "additional";
  added_at: string;
  url: string;
  title: string;
  published_at: string | null;
  publication: string;
  source_slug: string;
  source_type: string;
}

export interface Revision {
  id: number | string;
  incident_id: string;
  kind: string;
  changes: Record<string, unknown> | null;
  created_at: string;
  source_url: string | null;
  source_title: string | null;
}

export interface SiteStatus {
  last_refreshed_at: string | null;
  last_refresh_status: string | null;
  last_run_started_at: string | null;
  last_run_status: string | null;
  total_incidents: number;
  incidents_this_month: number;
  countries_affected: number;
  organisations: number;
  advisories: number;
  active_sources: number;
  latest_briefing_date: string | null;
  first_reported_date: string | null;
}

/** One entry of the compact incident index (home page chart, map, trends). */
export interface IndexEntry {
  id: string; // public_id
  slug: string;
  org: string;
  orgId: string;
  country: string | null;
  industry: string | null;
  category: AttackCategory;
  reported: string;
  attack: string | null;
  severity: Severity;
  verification: VerificationStatus;
  affected: number | null;
  financial: number | null;
  actor: string | null;
  added: string;
  /** How the attackers got in, when the sources say. */
  access: InitialAccess | null;
}

export interface BriefingItem {
  incident_id: string;
  public_id: string;
  slug: string;
  organisation: string;
  headline: string;
  what_happened: string;
  impact: string;
  why_noteworthy: string;
  sources: { title: string; url: string; publication: string }[];
}

export interface Briefing {
  id: string;
  edition_date: string;
  title: string;
  summary: string;
  items: BriefingItem[];
  status: "draft" | "published" | "rejected";
  generator: "llm" | "template" | "manual";
  model: string | null;
  generated_at: string;
  published_at: string | null;
}

export interface Advisory {
  id: string;
  external_id: string;
  kind: "vulnerability" | "advisory";
  title: string;
  summary: string | null;
  url: string;
  published_date: string;
  cve_ids: string[] | null;
  vendor: string | null;
  product: string | null;
  cvss_score: number | null;
  severity: Severity;
  exploited_in_wild: boolean | null;
  ransomware_use: boolean | null;
  remediation_due: string | null;
  source_name: string | null;
  source_slug: string | null;
}

export interface PublicSource {
  id: string;
  slug: string;
  name: string;
  homepage_url: string;
  feed_url: string | null;
  source_type: string;
  integration_method: string;
  content_kind: string;
  reliability: string;
  enabled: boolean;
  last_fetch_at: string | null;
  last_success_at: string | null;
  last_status: string;
}
