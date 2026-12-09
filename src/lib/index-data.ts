import type { AttackCategory, IndexEntry, InitialAccess, Severity, VerificationStatus } from "./types";

/** Column-oriented payload returned by the `incident_index()` RPC. */
export interface RawIndex {
  generated_at: string;
  columns: string[];
  rows: unknown[][];
}

export function decodeIndex(raw: RawIndex | null | undefined): IndexEntry[] {
  if (!raw?.rows?.length) return [];
  const col = new Map(raw.columns.map((c, i) => [c, i]));
  const get = (row: unknown[], name: string) => row[col.get(name) ?? -1] ?? null;
  return raw.rows.map((r) => ({
    id: String(get(r, "public_id")),
    slug: String(get(r, "slug")),
    org: String(get(r, "organisation")),
    orgId: String(get(r, "organisation_id")),
    country: (get(r, "country") as string | null) ?? null,
    industry: (get(r, "industry") as string | null) ?? null,
    category: get(r, "category") as AttackCategory,
    reported: String(get(r, "reported")),
    attack: (get(r, "attack") as string | null) ?? null,
    severity: (get(r, "severity") as Severity) ?? "unknown",
    verification: get(r, "verification") as VerificationStatus,
    affected: toNum(get(r, "affected")),
    financial: toNum(get(r, "financial")),
    actor: (get(r, "actor") as string | null) ?? null,
    added: String(get(r, "added")),
    access: (get(r, "access") as InitialAccess | null) ?? null,
  }));
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export type RangeKey = "7d" | "30d" | "90d" | "12m" | "all";
export const RANGES: { key: RangeKey; label: string; days: number | null }[] = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "12m", label: "12 months", days: 365 },
  { key: "all", label: "All time", days: null },
];

/** First day (inclusive, YYYY-MM-DD) of a range ending today (UTC). */
export function rangeStart(key: RangeKey, today = new Date()): string | null {
  const r = RANGES.find((x) => x.key === key);
  if (!r?.days) return null;
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - (r.days - 1));
  return d.toISOString().slice(0, 10);
}

export function filterByRange(entries: IndexEntry[], key: RangeKey, today = new Date()) {
  const start = rangeStart(key, today);
  return start ? entries.filter((e) => e.reported >= start) : entries;
}

let clientIndex: Promise<{ entries: IndexEntry[]; generatedAt: string | null; configured: boolean }> | null = null;

/** Client-side loader for /api/index (fetched once per page view). */
export function loadIndex() {
  clientIndex ??= fetch("/api/index")
    .then(async (res) => {
      if (!res.ok) throw new Error(`Index request failed (${res.status})`);
      const body = (await res.json()) as RawIndex & { configured?: boolean };
      return { entries: decodeIndex(body), generatedAt: body.generated_at ?? null, configured: body.configured !== false };
    })
    .catch((err) => {
      clientIndex = null; // allow a retry on the next mount
      throw err;
    });
  return clientIndex;
}
