// In-memory versions of the public queries in ../data.ts, over a Dataset
// (the fictional demo data, or the published rows of the Google Sheet).
import { PAGE_SIZE } from "../config";
import type { AdvisoryQuery, IncidentListRow, IncidentQuery } from "../data";
import { rangeStart } from "../index-data";
import type { Advisory, Briefing, Incident, PublicSource, Revision, SiteStatus, SourceLink } from "../types";
import type { Dataset } from "./dataset";

const LIST_KEYS = [
  "id", "public_id", "slug", "organisation_name", "country_code", "country_name", "industry_slug", "industry_name", "category",
  "reported_date", "attack_date", "attack_date_precision", "verification_status", "severity", "severity_rank", "affected_count",
  "threat_actor_name", "primary_source_name", "primary_source_url", "source_count", "updated_at",
] as const;

function toRow(i: Incident): IncidentListRow {
  const row = {} as Record<string, unknown>;
  for (const k of LIST_KEYS) row[k] = i[k];
  return row as IncidentListRow;
}

const words = (text: string) =>
  text.toLowerCase().replace(/[\\%_*]/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

const page = <T,>(list: T[], n: number) => list.slice((n - 1) * PAGE_SIZE, n * PAGE_SIZE);

export const siteStatus = (data: Dataset): SiteStatus => data.status;
export const indexRaw = (data: Dataset) => data.index;

export function recentIncidents(data: Dataset, limit: number): IncidentListRow[] {
  return data.incidents.slice(0, limit).map(toRow);
}

export function searchIncidents(data: Dataset, q: IncidentQuery): { rows: IncidentListRow[]; total: number } {
  const terms = words(q.q).slice(0, 6);
  const actor = q.actor ? words(q.actor).join(" ") : "";
  const start = q.range ? rangeStart(q.range) : q.from || null;
  const end = !q.range && q.to ? q.to : null;
  const list = data.incidents.filter((i) => {
    if (terms.length) {
      const text = data.searchText.get(i.id) ?? "";
      if (!terms.every((t) => text.includes(t))) return false;
    }
    if (q.country && i.country_code !== q.country) return false;
    if (q.industry && i.industry_slug !== q.industry) return false;
    if (q.category && i.category !== q.category) return false;
    if (q.verification && i.verification_status !== q.verification) return false;
    if (q.severity && i.severity !== q.severity) return false;
    if (actor && (i.threat_actor_name ?? "").toLowerCase() !== actor) return false;
    if (start && i.reported_date < start) return false;
    if (end && i.reported_date > end) return false;
    return true;
  });
  const byRecent = (a: Incident, b: Incident) => b.reported_date.localeCompare(a.reported_date) || b.public_id.localeCompare(a.public_id);
  switch (q.sort) {
    case "oldest":
      list.sort((a, b) => -byRecent(a, b));
      break;
    case "updated":
      list.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || byRecent(a, b));
      break;
    case "severity":
      list.sort((a, b) => b.severity_rank - a.severity_rank || byRecent(a, b));
      break;
    case "affected":
      list.sort((a, b) => (b.affected_count ?? -1) - (a.affected_count ?? -1) || byRecent(a, b));
      break;
    default:
      list.sort(byRecent);
  }
  return { rows: page(list, q.page).map(toRow), total: list.length };
}

export const incident = (data: Dataset, publicId: string): Incident | null => data.byPublicId.get(publicId) ?? null;
export const incidentSources = (data: Dataset, id: string): SourceLink[] => data.sources.get(id) ?? [];
export const incidentRevisions = (data: Dataset, id: string): Revision[] => (data.revisions.get(id) ?? []).slice(0, 25);

export function relatedIncidents(data: Dataset, incident: Incident) {
  const all = data.incidents;
  const sameOrg = all.filter((i) => i.organisation_id === incident.organisation_id && i.id !== incident.id).slice(0, 6);
  const sameActor = incident.threat_actor_id
    ? all.filter((i) => i.threat_actor_id === incident.threat_actor_id && i.id !== incident.id && i.organisation_id !== incident.organisation_id).slice(0, 6)
    : [];
  return { sameOrg: sameOrg.map(toRow), sameActor: sameActor.map(toRow) };
}

export function briefingArchive(data: Dataset, limit: number): Pick<Briefing, "edition_date" | "title" | "summary">[] {
  return data.briefings.slice(0, limit).map(({ edition_date, title, summary }) => ({ edition_date, title, summary }));
}
export const briefing = (data: Dataset, date: string): Briefing | null => data.briefings.find((b) => b.edition_date === date) ?? null;
export const latestBriefing = (data: Dataset): Briefing | null => data.briefings[0] ?? null;

export function advisories(data: Dataset, q: AdvisoryQuery): { rows: Advisory[]; total: number } {
  const trimmed = q.q.trim();
  const cve = /^cve-\d{4}-\d{4,}$/i.test(trimmed) ? trimmed.toUpperCase() : null;
  const term = words(trimmed).join(" ");
  const list = data.advisories.filter((a) => {
    if (q.kind && a.kind !== q.kind) return false;
    if (q.exploited && a.exploited_in_wild !== true) return false;
    if (cve) return a.cve_ids?.includes(cve) ?? false;
    if (term && !a.title.toLowerCase().includes(term)) return false;
    return true;
  });
  return { rows: page(list, q.page), total: list.length };
}

export const sources = (data: Dataset): PublicSource[] =>
  data.registry.slice().sort((a, b) => a.source_type.localeCompare(b.source_type) || a.name.localeCompare(b.name));
