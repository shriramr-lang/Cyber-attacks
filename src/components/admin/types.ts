// Row shapes for the admin dashboard (admin-only columns included).
import type { AttackCategory, Severity, VerificationStatus } from "@/lib/types";

export interface RunRow {
  id: string;
  trigger: "cron" | "manual" | "continuation" | "test";
  status: "running" | "succeeded" | "partial" | "failed";
  stage: string;
  started_at: string;
  heartbeat_at: string;
  finished_at: string | null;
  sources_attempted: number;
  sources_failed: number;
  items_fetched: number;
  items_new: number;
  items_processed: number;
  items_failed: number;
  incidents_created: number;
  incidents_updated: number;
  incidents_queued: number;
  advisories_upserted: number;
  llm_calls: number;
  continuations: number;
  llm_enabled: boolean;
  summary: string | null;
}

export interface LogRow {
  id: number;
  run_id: string | null;
  source_id: string | null;
  level: "debug" | "info" | "warn" | "error";
  stage: string;
  message: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface SourceRow {
  id: string;
  slug: string;
  name: string;
  homepage_url: string;
  feed_url: string | null;
  source_type: string;
  integration_method: "rss" | "json_api" | "manual";
  adapter: string;
  content_kind: "incidents" | "advisories" | "mixed";
  reliability: "high" | "medium" | "low" | "unreliable";
  enabled: boolean;
  auto_publish: boolean;
  notes: string | null;
  last_fetch_at: string | null;
  last_success_at: string | null;
  last_status: "never" | "ok" | "error" | "disabled";
  last_error: string | null;
  consecutive_failures: number;
  items_fetched_total: number;
}

export interface ItemRow {
  id: string;
  source_id: string;
  url: string;
  title: string;
  excerpt: string | null;
  published_at: string | null;
  fetched_at: string;
  status: "pending" | "processing" | "processed" | "skipped" | "failed" | "needs_llm";
  classification: string | null;
  attempts: number;
  error: string | null;
  processed_at: string | null;
}

export interface QueueRow {
  id: string;
  public_id: string;
  slug: string;
  organisation_id: string;
  organisation_name: string;
  organisation_type: string;
  industry_slug: string | null;
  country_code: string | null;
  city: string | null;
  attack_date: string | null;
  attack_date_precision: "day" | "month" | "year" | null;
  reported_date: string;
  category: AttackCategory;
  secondary_categories: AttackCategory[];
  description: string;
  threat_actor_id: string | null;
  threat_actor_name: string | null;
  attribution_basis: string | null;
  affected_count: number | null;
  affected_count_note: string | null;
  financial_impact_usd: number | null;
  financial_impact_note: string | null;
  data_compromised: string[] | null;
  severity: Severity;
  verification_status: VerificationStatus;
  incident_status: string;
  publication_status: "pending_review" | "published" | "rejected" | "merged";
  review_reason: string | null;
  possible_duplicate_of: string | null;
  duplicate_public_id: string | null;
  duplicate_organisation_name: string | null;
  duplicate_reported_date: string | null;
  duplicate_category: AttackCategory | null;
  merged_into_id: string | null;
  merged_into_public_id: string | null;
  extraction_confidence: number | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  verified_at: string | null;
  source_count: number;
}

export interface SourceLinkRow {
  incident_id: string;
  source_item_id: string;
  role: "primary" | "additional";
  url: string;
  title: string;
  published_at: string | null;
  publication: string;
}

export interface BriefingRow {
  id: string;
  edition_date: string;
  title: string;
  summary: string;
  items: BriefingItemRow[];
  status: "draft" | "published" | "rejected";
  generator: "llm" | "template" | "manual";
  model: string | null;
  generated_at: string;
  published_at: string | null;
  updated_at: string;
}

export interface BriefingItemRow {
  incident_id?: string;
  public_id?: string;
  slug?: string;
  organisation?: string;
  headline: string;
  what_happened: string;
  impact: string;
  why_noteworthy: string;
  sources: { title: string; url: string; publication?: string }[];
}

export const PUBLICATION_LABEL: Record<QueueRow["publication_status"], string> = {
  pending_review: "Awaiting review",
  published: "Published",
  rejected: "Rejected",
  merged: "Merged",
};
