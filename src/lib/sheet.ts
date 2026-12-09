import "server-only";
// The Google Sheet backend: reads the published rows from the sheet's Apps
// Script web app (sheet/Code.gs, doGet) and turns them into a Dataset.
//
// SHEET_API_URL is the web app's /exec URL. It is server-only: the read views
// only ever return published data, but the same URL also takes writes (with a
// key), so it is not shown to browsers.
import { countryByCode } from "./countries";
import { PUBLIC_DATA_TAG, REVALIDATE_SECONDS } from "./config";
import { buildIndex, slugify, type Dataset } from "./memory/dataset";
import { CATEGORIES, industryName, INITIAL_ACCESS_LABEL, SEVERITY_RANK } from "./taxonomy";
import type {
  Advisory, AttackCategory, AttributionBasis, Briefing, BriefingItem, DatePrecision, Incident, IncidentStatus, IncidentTechnical,
  InitialAccess, OrganisationType,
  PublicSource, Severity, SiteStatus, SourceLink, VerificationStatus,
} from "./types";

const SHEET_API_URL = (process.env.SHEET_API_URL || "").trim();

// --- What the web app returns (see siteView_ and advisoryOut_ in sheet/Code.gs) ---
interface SheetIncident {
  public_id: string;
  organisation: string;
  organisation_type: string;
  industry: string | null;
  country: string | null;
  city: string | null;
  category: string;
  secondary_categories: string[];
  attack_date: string | null;
  attack_date_precision: string | null;
  reported_date: string;
  description: string;
  threat_actor: string | null;
  threat_actor_type: string | null;
  attribution_basis: string | null;
  affected_count: number | null;
  affected_count_note: string | null;
  financial_impact_usd: number | null;
  financial_impact_note: string | null;
  data_compromised: string[];
  severity: string;
  verification: string;
  incident_status: string;
  created_at: string;
  updated_at: string;
  // Added with the technical analysis; absent from older script versions.
  initial_access?: string | null;
  exploited_cves?: string[];
  affected_technology?: string[];
  how_it_happened?: string | null;
  root_cause?: string | null;
  response?: string | null;
  discovered_date?: string | null;
}
interface SheetLink {
  public_id: string;
  role: "primary" | "additional";
  url: string;
  title: string;
  publication: string;
  source: string;
  published_at: string | null;
  added_at: string;
}
interface SheetBriefingItem {
  public_id?: string;
  headline?: string;
  what_happened?: string;
  impact?: string;
  why_noteworthy?: string;
}
interface SheetBriefing {
  edition_date: string;
  title: string;
  summary: string;
  items: SheetBriefingItem[];
  generated_at: string;
}
interface SheetFeed {
  slug: string;
  name: string;
  type: string;
  feed_url: string | null;
  homepage_url: string;
  source_type: string;
  content_kind: string;
  reliability: string;
  enabled: boolean;
  last_fetch_at: string | null;
  last_status: string;
}
interface SheetStatus {
  last_run_finished_at: string | null;
  last_run_status: string | null;
  last_run_summary: string | null;
  queue_waiting: number;
}
interface SiteView {
  generated_at: string;
  incidents: SheetIncident[];
  links: SheetLink[];
  briefings: SheetBriefing[];
  feeds: SheetFeed[];
  status: SheetStatus;
}
interface SheetAdvisory {
  external_id: string;
  kind: string;
  title: string;
  summary: string | null;
  url: string;
  published_date: string;
  cve_ids: string[];
  vendor: string | null;
  product: string | null;
  cvss_score: number | null;
  severity: string;
  exploited_in_wild: boolean | null;
  ransomware_use: boolean | null;
  remediation_due: string | null;
  source: string | null;
}

export class SheetError extends Error {}

async function view<T>(name: "site" | "advisories"): Promise<T> {
  if (!SHEET_API_URL) throw new SheetError("SHEET_API_URL is not set.");
  const url = `${SHEET_API_URL}${SHEET_API_URL.includes("?") ? "&" : "?"}view=${name}`;
  // Apps Script answers with a redirect to script.googleusercontent.com; fetch follows it.
  const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_DATA_TAG] } });
  if (!res.ok) throw new SheetError(`The sheet answered HTTP ${res.status} for the ${name} view.`);
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // A sign-in page instead of JSON means the web app is not deployed for "Anyone".
    throw new SheetError(`The sheet's ${name} view did not return JSON. Is the web app deployed with access for "Anyone"?`);
  }
  if (body && typeof body === "object" && "error" in body) throw new SheetError(`The sheet's ${name} view failed: ${(body as { error: string }).error}`);
  return body as T;
}

// --- Validation helpers: the sheet is edited by hand, so nothing is assumed ---
const CATEGORY_SET = new Set<string>(CATEGORIES.map((c) => c.value));
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const orNull = <T extends string>(v: unknown, allowed: readonly T[]): T | null => (allowed.includes(v as T) ? (v as T) : null);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
const text = (v: unknown) => (typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v));
const textOrNull = (v: unknown) => text(v) || null;
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const httpUrl = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v) ? v : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
const normName = (s: string) =>
  slugify(s.replace(/\b(inc|ltd|llc|plc|corp|corporation|co|limited|gmbh|sa|ag|group|holdings)\b\.?/gi, " ")) || slugify(s);

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "unknown"];
const VERIFICATIONS: VerificationStatus[] = ["confirmed", "reported", "alleged"];
const STATUSES: IncidentStatus[] = ["ongoing", "under_investigation", "contained", "resolved", "unknown"];
const ORG_TYPES: OrganisationType[] = ["company", "government", "public_institution", "non_profit", "individual", "other", "unknown"];
const ATTRIBUTIONS: AttributionBasis[] = [
  "claimed_by_actor", "attributed_by_authorities", "attributed_by_researchers", "attributed_by_victim", "reported",
];
const PRECISIONS: DatePrecision[] = ["day", "month", "year"];
const INITIAL_ACCESS: InitialAccess[] = [
  "phishing", "stolen_credentials", "exploited_vulnerability", "third_party", "misconfiguration", "brute_force", "social_engineering",
  "insider", "malicious_software", "other",
];

function toTechnical(s: SheetIncident, attackDate: string | null): IncidentTechnical | null {
  const discovered = isDay(s.discovered_date) && (!attackDate || s.discovered_date >= attackDate) ? s.discovered_date : null;
  const t: IncidentTechnical = {
    initial_access: orNull(s.initial_access, INITIAL_ACCESS),
    exploited_cves: strings(s.exploited_cves).map((c) => c.toUpperCase()).filter((c) => /^CVE-\d{4}-\d{4,7}$/.test(c)),
    affected_technology: strings(s.affected_technology),
    how_it_happened: textOrNull(s.how_it_happened),
    root_cause: textOrNull(s.root_cause),
    response: textOrNull(s.response),
    discovered_date: discovered,
  };
  const empty = !t.initial_access && !t.exploited_cves.length && !t.affected_technology.length && !t.how_it_happened && !t.root_cause &&
    !t.response && !t.discovered_date;
  return empty ? null : t;
}

function toIncident(s: SheetIncident, links: SheetLink[]): Incident | null {
  const publicId = text(s.public_id).toUpperCase();
  const organisation = text(s.organisation);
  if (!/^CA-\d{6,}$/.test(publicId) || !organisation || !isDay(s.reported_date) || !CATEGORY_SET.has(s.category)) return null;
  const country = countryByCode(text(s.country));
  const actor = textOrNull(s.threat_actor);
  const primary = links.find((l) => l.role === "primary") ?? links[0];
  const severity = oneOf(s.severity, SEVERITIES, "unknown");
  const created = isIso(s.created_at) ? s.created_at : `${s.reported_date}T00:00:00.000Z`;
  const attack = isDay(s.attack_date) && s.attack_date <= s.reported_date ? s.attack_date : null;
  return {
    id: publicId,
    public_id: publicId,
    slug: `${publicId.toLowerCase()}-${slugify(organisation).slice(0, 60)}`,
    organisation_id: `org-${normName(organisation)}`,
    organisation_name: organisation,
    organisation_type: oneOf(s.organisation_type, ORG_TYPES, "unknown"),
    industry_slug: textOrNull(s.industry),
    industry_name: industryName(textOrNull(s.industry)),
    country_code: country?.code ?? null,
    country_name: country?.name ?? null,
    region: country?.region ?? null,
    city: textOrNull(s.city),
    attack_date: attack,
    attack_date_precision: attack ? orNull(s.attack_date_precision, PRECISIONS) ?? "day" : null,
    reported_date: s.reported_date,
    created_at: created,
    updated_at: isIso(s.updated_at) ? s.updated_at : created,
    category: s.category as AttackCategory,
    secondary_categories: strings(s.secondary_categories).filter((c) => CATEGORY_SET.has(c) && c !== s.category) as AttackCategory[],
    description: text(s.description),
    threat_actor_id: actor ? `actor-${slugify(actor)}` : null,
    threat_actor_name: actor,
    attribution_basis: actor ? orNull(s.attribution_basis, ATTRIBUTIONS) : null,
    affected_count: numOrNull(s.affected_count),
    affected_count_note: textOrNull(s.affected_count_note),
    financial_impact_usd: numOrNull(s.financial_impact_usd),
    financial_impact_note: textOrNull(s.financial_impact_note),
    data_compromised: strings(s.data_compromised),
    severity,
    severity_rank: SEVERITY_RANK[severity],
    verification_status: oneOf(s.verification, VERIFICATIONS, "reported"),
    incident_status: oneOf(s.incident_status, STATUSES, "unknown"),
    primary_source_url: primary?.url ?? null,
    primary_source_title: primary?.title || null,
    primary_source_name: primary?.publication || null,
    source_count: links.length,
    technical: toTechnical(s, attack),
  };
}

function toBriefing(b: SheetBriefing, data: Pick<Dataset, "byPublicId" | "sources">): Briefing | null {
  if (!isDay(b.edition_date) || !text(b.title)) return null;
  const items: BriefingItem[] = [];
  for (const raw of Array.isArray(b.items) ? b.items : []) {
    const incident = data.byPublicId.get(text(raw?.public_id).toUpperCase());
    if (!incident) continue; // only published records appear in a briefing
    const sources = (data.sources.get(incident.id) ?? []).slice(0, 3).map((s) => ({ title: s.title, url: s.url, publication: s.publication }));
    items.push({
      incident_id: incident.id,
      public_id: incident.public_id,
      slug: incident.slug,
      organisation: incident.organisation_name,
      headline: text(raw.headline) || incident.organisation_name,
      what_happened: text(raw.what_happened) || incident.description,
      impact: text(raw.impact),
      why_noteworthy: text(raw.why_noteworthy),
      sources,
    });
  }
  const generated = isIso(b.generated_at) ? b.generated_at : `${b.edition_date}T06:00:00.000Z`;
  return {
    id: `briefing-${b.edition_date}`,
    edition_date: b.edition_date,
    title: text(b.title),
    summary: text(b.summary),
    items,
    status: "published",
    generator: "llm",
    model: null,
    generated_at: generated,
    published_at: generated,
  };
}

function toAdvisory(a: SheetAdvisory, feedNames: Map<string, string>): Advisory | null {
  const url = httpUrl(a.url);
  if (!text(a.external_id) || !text(a.title) || !url || !isDay(a.published_date)) return null;
  const source = textOrNull(a.source);
  return {
    id: text(a.external_id),
    external_id: text(a.external_id),
    kind: a.kind === "advisory" ? "advisory" : "vulnerability",
    title: text(a.title),
    summary: textOrNull(a.summary),
    url,
    published_date: a.published_date,
    cve_ids: strings(a.cve_ids).map((c) => c.toUpperCase()),
    vendor: textOrNull(a.vendor),
    product: textOrNull(a.product),
    cvss_score: typeof a.cvss_score === "number" && a.cvss_score >= 0 && a.cvss_score <= 10 ? a.cvss_score : null,
    severity: oneOf(a.severity, SEVERITIES, "unknown"),
    exploited_in_wild: typeof a.exploited_in_wild === "boolean" ? a.exploited_in_wild : null,
    ransomware_use: typeof a.ransomware_use === "boolean" ? a.ransomware_use : null,
    remediation_due: isDay(a.remediation_due) ? a.remediation_due : null,
    source_name: source ? feedNames.get(source) ?? source : null,
    source_slug: source,
  };
}

function toSource(f: SheetFeed): PublicSource | null {
  const homepage = httpUrl(f.homepage_url) ?? httpUrl(f.feed_url);
  if (!text(f.slug) || !text(f.name) || !homepage) return null;
  return {
    id: text(f.slug),
    slug: text(f.slug),
    name: text(f.name),
    homepage_url: homepage,
    feed_url: httpUrl(f.feed_url),
    source_type: text(f.source_type) || "publication",
    integration_method: f.type === "rss" ? "rss" : "json_api",
    content_kind: text(f.content_kind) || "incidents",
    reliability: text(f.reliability) || "medium",
    enabled: f.enabled === true,
    last_fetch_at: isIso(f.last_fetch_at) ? f.last_fetch_at : null,
    last_success_at: f.last_status === "ok" && isIso(f.last_fetch_at) ? f.last_fetch_at : null,
    last_status: text(f.last_status) || "never",
  };
}

/** Builds a Dataset from the web app's site and advisories views. Exported for tests. */
export function datasetFromViews(site: SiteView, rawAdvisories: SheetAdvisory[], now = new Date().toISOString()): Dataset {
  const linksById = new Map<string, SheetLink[]>();
  for (const l of Array.isArray(site.links) ? site.links : []) {
    const id = text(l?.public_id).toUpperCase();
    if (!id || !httpUrl(l.url)) continue;
    linksById.set(id, [...(linksById.get(id) ?? []), l]);
  }

  const incidents: Incident[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(site.incidents) ? site.incidents : []) {
    const id = text(s?.public_id).toUpperCase();
    const incident = toIncident(s, linksById.get(id) ?? []);
    if (incident && !seen.has(incident.id)) {
      seen.add(incident.id);
      incidents.push(incident);
    }
  }
  incidents.sort((a, b) => b.reported_date.localeCompare(a.reported_date) || b.public_id.localeCompare(a.public_id));
  const byPublicId = new Map(incidents.map((i) => [i.public_id, i]));

  const feeds = Array.isArray(site.feeds) ? site.feeds : [];
  const feedBySlug = new Map(feeds.map((f) => [f.slug, f]));
  const sources = new Map<string, SourceLink[]>();
  const searchText = new Map<string, string>();
  for (const i of incidents) {
    const links = (linksById.get(i.public_id) ?? [])
      .map((l, n): SourceLink => ({
        incident_id: i.id,
        source_item_id: `${i.id}-${n}`,
        role: l.role === "primary" ? "primary" : "additional",
        added_at: isIso(l.added_at) ? l.added_at : i.created_at,
        url: l.url,
        title: text(l.title) || l.url,
        published_at: isIso(l.published_at) ? l.published_at : null,
        publication: text(l.publication) || feedBySlug.get(l.source)?.name || new URL(l.url).hostname,
        source_slug: text(l.source),
        source_type: feedBySlug.get(l.source)?.source_type ?? "publication",
      }))
      .sort((a, b) => (a.role === b.role ? (a.published_at ?? "~").localeCompare(b.published_at ?? "~") : a.role === "primary" ? -1 : 1));
    sources.set(i.id, links);
    searchText.set(
      i.id,
      [
        i.organisation_name, i.description, i.threat_actor_name, i.country_name, i.city, i.industry_name, i.category.replace(/_/g, " "),
        ...(i.technical ? [
          i.technical.initial_access ? INITIAL_ACCESS_LABEL[i.technical.initial_access] : null, ...i.technical.exploited_cves,
          ...i.technical.affected_technology, i.technical.how_it_happened, i.technical.root_cause,
        ] : []),
      ]
        .filter(Boolean).join(" ").toLowerCase(),
    );
  }

  const partial = { byPublicId, sources };
  const briefings = (Array.isArray(site.briefings) ? site.briefings : [])
    .map((b) => toBriefing(b, partial))
    .filter((b): b is Briefing => b !== null)
    .sort((a, b) => b.edition_date.localeCompare(a.edition_date));

  const feedNames = new Map(feeds.map((f) => [f.slug, f.name]));
  const advisories = (Array.isArray(rawAdvisories) ? rawAdvisories : [])
    .map((a) => toAdvisory(a, feedNames))
    .filter((a): a is Advisory => a !== null)
    .sort((a, b) => b.published_date.localeCompare(a.published_date) || a.id.localeCompare(b.id));

  const registry = feeds.map(toSource).filter((s): s is PublicSource => s !== null);
  const st = site.status ?? ({} as SheetStatus);
  const monthStart = `${now.slice(0, 7)}-01`;
  const lastFetch = registry.map((r) => r.last_fetch_at).filter(Boolean).sort().pop() ?? null;
  const status: SiteStatus = {
    last_refreshed_at: isIso(st.last_run_finished_at) ? st.last_run_finished_at : lastFetch,
    last_refresh_status: st.last_run_status ?? (lastFetch ? "succeeded" : null),
    last_run_started_at: isIso(st.last_run_finished_at) ? st.last_run_finished_at : lastFetch,
    last_run_status: st.last_run_status ?? null,
    total_incidents: incidents.length,
    incidents_this_month: incidents.filter((i) => i.reported_date >= monthStart).length,
    countries_affected: new Set(incidents.map((i) => i.country_code).filter(Boolean)).size,
    organisations: new Set(incidents.map((i) => i.organisation_id)).size,
    advisories: advisories.length,
    active_sources: registry.filter((r) => r.enabled).length,
    latest_briefing_date: briefings[0]?.edition_date ?? null,
    first_reported_date: incidents[incidents.length - 1]?.reported_date ?? null,
  };

  return {
    incidents, byPublicId, sources, revisions: new Map(), searchText, briefings, advisories, registry, status,
    index: buildIndex(incidents, isIso(site.generated_at) ? site.generated_at : now),
  };
}

// One dataset per server instance, rebuilt at most every REVALIDATE_SECONDS.
// If the sheet cannot be reached, the last good copy keeps being served.
let memo: { at: number; data: Dataset } | null = null;
let pending: Promise<Dataset> | null = null;

export async function sheetDataset(): Promise<Dataset> {
  if (memo && Date.now() - memo.at < REVALIDATE_SECONDS * 1000) return memo.data;
  pending ??= (async () => {
    try {
      const [site, adv] = await Promise.all([view<SiteView>("site"), view<{ advisories: SheetAdvisory[] }>("advisories")]);
      memo = { at: Date.now(), data: datasetFromViews(site, adv.advisories) };
      return memo.data;
    } catch (err) {
      if (memo) {
        console.error("Serving the last good copy of the sheet:", err);
        return memo.data;
      }
      throw err;
    } finally {
      pending = null;
    }
  })();
  return pending;
}
