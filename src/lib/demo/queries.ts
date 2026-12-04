// In-memory versions of the public queries in ../data.ts, over the fictional
// demo dataset. Only used when NEXT_PUBLIC_DEMO_MODE=1.
import { PAGE_SIZE } from "../config";
import type { AdvisoryQuery, IncidentListRow, IncidentQuery } from "../data";
import { rangeStart } from "../index-data";
import type { Advisory, Briefing, Incident, PublicSource, Revision, SiteStatus, SourceLink } from "../types";
import { demoDataset } from "./dataset";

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

export const demoSiteStatus = (): SiteStatus => demoDataset().status;
export const demoIndexRaw = () => demoDataset().index;

export function demoRecentIncidents(limit: number): IncidentListRow[] {
  return demoDataset().incidents.slice(0, limit).map(toRow);
}

export function demoSearchIncidents(q: IncidentQuery): { rows: IncidentListRow[]; total: number } {
  const data = demoDataset();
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

export const demoIncident = (publicId: string): Incident | null => demoDataset().byPublicId.get(publicId) ?? null;
export const demoIncidentSources = (id: string): SourceLink[] => demoDataset().sources.get(id) ?? [];
export const demoIncidentRevisions = (id: string): Revision[] => (demoDataset().revisions.get(id) ?? []).slice(0, 25);

export function demoRelatedIncidents(incident: Incident) {
  const all = demoDataset().incidents;
  const sameOrg = all.filter((i) => i.organisation_id === incident.organisation_id && i.id !== incident.id).slice(0, 6);
  const sameActor = incident.threat_actor_id
    ? all.filter((i) => i.threat_actor_id === incident.threat_actor_id && i.id !== incident.id && i.organisation_id !== incident.organisation_id).slice(0, 6)
    : [];
  return { sameOrg: sameOrg.map(toRow), sameActor: sameActor.map(toRow) };
}

export function demoBriefingArchive(limit: number): Pick<Briefing, "edition_date" | "title" | "summary">[] {
  return demoDataset().briefings.slice(0, limit).map(({ edition_date, title, summary }) => ({ edition_date, title, summary }));
}
export const demoBriefing = (date: string): Briefing | null => demoDataset().briefings.find((b) => b.edition_date === date) ?? null;
export const demoLatestBriefing = (): Briefing | null => demoDataset().briefings[0] ?? null;

export function demoAdvisories(q: AdvisoryQuery): { rows: Advisory[]; total: number } {
  const trimmed = q.q.trim();
  const cve = /^cve-\d{4}-\d{4,}$/i.test(trimmed) ? trimmed.toUpperCase() : null;
  const term = words(trimmed).join(" ");
  const list = demoDataset().advisories.filter((a) => {
    if (q.kind && a.kind !== q.kind) return false;
    if (q.exploited && a.exploited_in_wild !== true) return false;
    if (cve) return a.cve_ids?.includes(cve) ?? false;
    if (term && !a.title.toLowerCase().includes(term)) return false;
    return true;
  });
  return { rows: page(list, q.page), total: list.length };
}

export const demoSources = (): PublicSource[] =>
  demoDataset().registry.slice().sort((a, b) => a.source_type.localeCompare(b.source_type) || a.name.localeCompare(b.name));
