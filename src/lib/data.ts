import "server-only";
import { cache } from "react";
import { DEMO_MODE, hasSheet, PAGE_SIZE } from "./config";
import { demoDataset } from "./demo/dataset";
import { decodeIndex, rangeStart, type RangeKey, type RawIndex } from "./index-data";
import type { Dataset } from "./memory/dataset";
import * as mem from "./memory/queries";
import { sheetDataset } from "./sheet";
import { publicDb } from "./supabase/public";
import type { Advisory, Briefing, Incident, PublicSource, Revision, SiteStatus, SourceLink } from "./types";

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Could not load ${what}: ${res.error.message}`);
  return res.data as T;
}

/**
 * The in-memory dataset when the site runs on the demo data or the Google
 * Sheet; null when it reads Supabase.
 */
const memory = cache(async (): Promise<Dataset | null> => {
  if (DEMO_MODE) return demoDataset();
  if (hasSheet) return sheetDataset();
  return null;
});

// ---------------------------------------------------------------------------
// Site-wide
// ---------------------------------------------------------------------------
export const getSiteStatus = cache(async (): Promise<SiteStatus> => {
  const m = await memory();
  if (m) return mem.siteStatus(m);
  return check(await publicDb().rpc("get_site_status"), "site status") as SiteStatus;
});

export const getIndexRaw = cache(async (): Promise<RawIndex> => {
  const m = await memory();
  if (m) return mem.indexRaw(m);
  return check(await publicDb().rpc("incident_index"), "incident index") as RawIndex;
});

export const getIndex = cache(async () => decodeIndex(await getIndexRaw()));

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------
const LIST_COLUMNS =
  "id,public_id,slug,organisation_name,country_code,country_name,industry_slug,industry_name,category,reported_date," +
  "attack_date,attack_date_precision,verification_status,severity,severity_rank,affected_count,threat_actor_name," +
  "primary_source_name,primary_source_url,source_count,updated_at";

export type IncidentListRow = Pick<
  Incident,
  | "id" | "public_id" | "slug" | "organisation_name" | "country_code" | "country_name" | "industry_slug" | "industry_name"
  | "category" | "reported_date" | "attack_date" | "attack_date_precision" | "verification_status" | "severity"
  | "severity_rank" | "affected_count" | "threat_actor_name" | "primary_source_name" | "primary_source_url"
  | "source_count" | "updated_at"
>;

export async function getRecentIncidents(limit = 12): Promise<IncidentListRow[]> {
  const m = await memory();
  if (m) return mem.recentIncidents(m, limit);
  return check(
    await publicDb().from("incident_feed").select(LIST_COLUMNS)
      .order("reported_date", { ascending: false }).order("public_id", { ascending: false }).limit(limit),
    "recent incidents",
  ) as unknown as IncidentListRow[];
}

export const SORTS = [
  { key: "recent", label: "Most recently reported" },
  { key: "oldest", label: "Oldest reported" },
  { key: "updated", label: "Most recently updated" },
  { key: "severity", label: "Severity" },
  { key: "affected", label: "Affected individuals" },
] as const;
export type SortKey = (typeof SORTS)[number]["key"];

export interface IncidentQuery {
  q: string;
  country: string;
  industry: string;
  category: string;
  verification: string;
  severity: string;
  actor: string;
  range: RangeKey | "";
  from: string;
  to: string;
  sort: SortKey;
  page: number;
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export function parseIncidentQuery(sp: Params): IncidentQuery {
  const sort = first(sp.sort) as SortKey;
  const range = first(sp.range) as RangeKey;
  const page = Number.parseInt(first(sp.page), 10);
  return {
    q: first(sp.q).trim().slice(0, 120),
    country: first(sp.country).toUpperCase().slice(0, 2),
    industry: first(sp.industry).slice(0, 60),
    category: first(sp.category).slice(0, 60),
    verification: first(sp.verification).slice(0, 20),
    severity: first(sp.severity).slice(0, 20),
    actor: first(sp.actor).trim().slice(0, 120),
    range: ["7d", "30d", "90d", "12m", "all"].includes(range) ? range : "",
    from: isDate(first(sp.from)) ? first(sp.from) : "",
    to: isDate(first(sp.to)) ? first(sp.to) : "",
    sort: SORTS.some((s) => s.key === sort) ? sort : "recent",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

/** Escapes a user search term for a PostgREST ilike pattern. */
function likeTerm(term: string) {
  return term.toLowerCase().replace(/[\\%_*]/g, " ").replace(/\s+/g, " ").trim();
}

export async function searchIncidents(q: IncidentQuery): Promise<{ rows: IncidentListRow[]; total: number }> {
  const m = await memory();
  if (m) return mem.searchIncidents(m, q);
  let query = publicDb().from("incident_feed").select(LIST_COLUMNS, { count: "exact" });
  const words = likeTerm(q.q).split(" ").filter(Boolean).slice(0, 6);
  for (const w of words) query = query.ilike("search_text", `%${w}%`);
  if (q.country) query = query.eq("country_code", q.country);
  if (q.industry) query = query.eq("industry_slug", q.industry);
  if (q.category) query = query.eq("category", q.category);
  if (q.verification) query = query.eq("verification_status", q.verification);
  if (q.severity) query = query.eq("severity", q.severity);
  if (q.actor) query = query.ilike("threat_actor_name", likeTerm(q.actor) || "_");
  const start = q.range ? rangeStart(q.range) : q.from || null;
  if (start) query = query.gte("reported_date", start);
  if (!q.range && q.to) query = query.lte("reported_date", q.to);

  switch (q.sort) {
    case "oldest":
      query = query.order("reported_date", { ascending: true }).order("public_id", { ascending: true });
      break;
    case "updated":
      query = query.order("updated_at", { ascending: false });
      break;
    case "severity":
      query = query.order("severity_rank", { ascending: false }).order("reported_date", { ascending: false });
      break;
    case "affected":
      query = query.order("affected_count", { ascending: false, nullsFirst: false }).order("reported_date", { ascending: false });
      break;
    default:
      query = query.order("reported_date", { ascending: false }).order("public_id", { ascending: false });
  }
  const from = (q.page - 1) * PAGE_SIZE;
  const res = await query.range(from, from + PAGE_SIZE - 1);
  // Asking for a page past the end returns 416; treat it as an empty page.
  if (res.error && (res.status === 416 || res.error.message.includes("Requested range"))) return { rows: [], total: res.count ?? 0 };
  const rows = check(res, "incidents") as unknown as IncidentListRow[];
  return { rows, total: res.count ?? rows.length };
}

/** `ca-000123-northwind-health` -> `CA-000123` */
export function publicIdFromSlug(slug: string): string | null {
  const m = /^ca-(\d{6,})/i.exec(slug);
  return m ? `CA-${m[1]}` : null;
}

export const getIncident = cache(async (publicId: string): Promise<Incident | null> => {
  const m = await memory();
  if (m) return mem.incident(m, publicId);
  const res = await publicDb().from("incident_feed").select("*").eq("public_id", publicId).maybeSingle();
  return check(res, "incident") as Incident | null;
});

export async function getIncidentSources(incidentId: string): Promise<SourceLink[]> {
  const m = await memory();
  if (m) return mem.incidentSources(m, incidentId);
  return check(
    await publicDb().from("incident_source_links").select("*").eq("incident_id", incidentId)
      .order("role", { ascending: false }).order("published_at", { ascending: true, nullsFirst: false }),
    "sources",
  ) as SourceLink[];
}

export async function getIncidentRevisions(incidentId: string): Promise<Revision[]> {
  const m = await memory();
  if (m) return mem.incidentRevisions(m, incidentId);
  return check(
    await publicDb().from("incident_revision_feed").select("*").eq("incident_id", incidentId)
      .order("created_at", { ascending: false }).limit(25),
    "record history",
  ) as Revision[];
}

export async function getRelatedIncidents(incident: Incident): Promise<{ sameOrg: IncidentListRow[]; sameActor: IncidentListRow[] }> {
  const m = await memory();
  if (m) return mem.relatedIncidents(m, incident);
  const db = publicDb();
  const [org, actor] = await Promise.all([
    db.from("incident_feed").select(LIST_COLUMNS).eq("organisation_id", incident.organisation_id).neq("id", incident.id)
      .order("reported_date", { ascending: false }).limit(6),
    incident.threat_actor_id
      ? db.from("incident_feed").select(LIST_COLUMNS).eq("threat_actor_id", incident.threat_actor_id).neq("id", incident.id)
        .neq("organisation_id", incident.organisation_id).order("reported_date", { ascending: false }).limit(6)
      : Promise.resolve({ data: [], error: null }),
  ]);
  return {
    sameOrg: check(org, "related incidents") as unknown as IncidentListRow[],
    sameActor: check(actor as { data: unknown; error: { message: string } | null }, "related incidents") as IncidentListRow[],
  };
}

// ---------------------------------------------------------------------------
// Briefings
// ---------------------------------------------------------------------------
export async function getBriefingArchive(limit = 60): Promise<Pick<Briefing, "edition_date" | "title" | "summary">[]> {
  const m = await memory();
  if (m) return mem.briefingArchive(m, limit);
  return check(
    await publicDb().from("briefings").select("edition_date,title,summary").eq("status", "published")
      .order("edition_date", { ascending: false }).limit(limit),
    "briefing archive",
  ) as Pick<Briefing, "edition_date" | "title" | "summary">[];
}

export const getBriefing = cache(async (date: string): Promise<Briefing | null> => {
  const m = await memory();
  if (m) return mem.briefing(m, date);
  return check(
    await publicDb().from("briefings").select("*").eq("status", "published").eq("edition_date", date).maybeSingle(),
    "briefing",
  ) as Briefing | null;
});

export async function getLatestBriefing(): Promise<Briefing | null> {
  const m = await memory();
  if (m) return mem.latestBriefing(m);
  return check(
    await publicDb().from("briefings").select("*").eq("status", "published").order("edition_date", { ascending: false }).limit(1).maybeSingle(),
    "latest briefing",
  ) as Briefing | null;
}

// ---------------------------------------------------------------------------
// Advisories and sources
// ---------------------------------------------------------------------------
export interface AdvisoryQuery {
  q: string;
  kind: "" | "vulnerability" | "advisory";
  exploited: boolean;
  page: number;
}

export function parseAdvisoryQuery(sp: Params): AdvisoryQuery {
  const kind = first(sp.kind);
  const page = Number.parseInt(first(sp.page), 10);
  return {
    q: first(sp.q).trim().slice(0, 120),
    kind: kind === "vulnerability" || kind === "advisory" ? kind : "",
    exploited: first(sp.exploited) === "1",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

export async function getAdvisories(q: AdvisoryQuery): Promise<{ rows: Advisory[]; total: number }> {
  const m = await memory();
  if (m) return mem.advisories(m, q);
  let query = publicDb().from("advisory_feed").select("*", { count: "exact" });
  if (q.kind) query = query.eq("kind", q.kind);
  if (q.exploited) query = query.eq("exploited_in_wild", true);
  const term = likeTerm(q.q);
  if (term) {
    const cve = /^cve-\d{4}-\d{4,}$/i.test(q.q.trim()) ? q.q.trim().toUpperCase() : null;
    query = cve ? query.contains("cve_ids", [cve]) : query.ilike("title", `%${term}%`);
  }
  const from = (q.page - 1) * PAGE_SIZE;
  const res = await query.order("published_date", { ascending: false }).order("id").range(from, from + PAGE_SIZE - 1);
  if (res.error && (res.status === 416 || res.error.message.includes("Requested range"))) return { rows: [], total: res.count ?? 0 };
  const rows = check(res, "advisories") as Advisory[];
  return { rows, total: res.count ?? rows.length };
}

export async function getSources(): Promise<PublicSource[]> {
  const m = await memory();
  if (m) return mem.sources(m);
  return check(
    await publicDb().from("sources").select(
      "id,slug,name,homepage_url,feed_url,source_type,integration_method,content_kind,reliability,enabled,last_fetch_at,last_success_at,last_status",
    ).neq("slug", "manual").order("source_type").order("name"),
    "sources",
  ) as PublicSource[];
}
