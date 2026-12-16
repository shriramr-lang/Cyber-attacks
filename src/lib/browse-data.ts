import "server-only";
import { getIndex, parseIncidentQuery, searchIncidents, type IncidentQuery } from "./data";
import type { IndexEntry } from "./types";

type Filter = Pick<IncidentQuery, "country" | "category" | "industry">;

/** The index entries and one page of table rows for a browse page. */
export async function loadCollection(filter: Partial<Filter>, page: number) {
  const q: IncidentQuery = { ...parseIncidentQuery({}), ...filter, page };
  const [index, { rows, total }] = await Promise.all([getIndex(), searchIncidents(q)]);
  const entries = index.filter(
    (e: IndexEntry) =>
      (!filter.country || e.country === filter.country) &&
      (!filter.category || e.category === filter.category) &&
      (!filter.industry || e.industry === filter.industry),
  );
  return { entries, rows, total };
}

export function pageFrom(sp: Record<string, string | string[] | undefined>): number {
  const raw = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : 1;
}
