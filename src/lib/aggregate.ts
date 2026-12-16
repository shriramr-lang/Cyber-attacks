import { bucketIndex, granularityFor, makeBuckets } from "@/components/charts/buckets";
import type { BarItem } from "@/components/charts/BarList";
import type { TimeValue } from "@/components/charts/TimeBars";
import { categoryHref, countryHref, industryHref } from "./browse";
import { countryName } from "./countries";
import { daysBetween, isoDay } from "./format";
import { rangeStart, type RangeKey } from "./index-data";
import { CATEGORIES, industryName, INITIAL_ACCESS_LABEL } from "./taxonomy";
import type { AttackCategory, IndexEntry } from "./types";

/** Earliest reported date in the full dataset: before it there is no data, not zero. */
export function coverageStart(all: IndexEntry[]): string | null {
  let min: string | null = null;
  for (const e of all) if (!min || e.reported < min) min = e.reported;
  return min;
}

/** Counts (or sums) per time bucket for the selected range. */
export function timeSeries(
  entries: IndexEntry[],
  range: RangeKey,
  coverage: string | null,
  value: (e: IndexEntry) => number | null = () => 1,
  today = new Date(),
): TimeValue[] {
  const to = isoDay(today);
  const from = rangeStart(range, today) ?? coverage ?? to;
  const g = granularityFor(range, Math.max(1, daysBetween(from, to)));
  const buckets = makeBuckets(from, to, g, coverage);
  const sums: (number | null)[] = buckets.map((b) => (b.covered ? 0 : null));
  for (const e of entries) {
    const i = bucketIndex(buckets, e.reported);
    if (i < 0 || sums[i] === null) continue;
    const v = value(e);
    if (v === null) continue;
    sums[i] = (sums[i] ?? 0) + v;
  }
  return buckets.map((bucket, i) => ({ bucket, value: sums[i] }));
}

/** Like timeSeries, but periods where nothing was disclosed read as "no data". */
export function disclosedSeries(entries: IndexEntry[], range: RangeKey, coverage: string | null, value: (e: IndexEntry) => number | null) {
  const series = timeSeries(entries, range, coverage, value);
  const any = timeSeries(entries.filter((e) => value(e) !== null), range, coverage);
  return series.map((d, i) => ({ ...d, value: any[i].value ? d.value : null }));
}

export function countBy(entries: IndexEntry[], key: (e: IndexEntry) => string | null) {
  const counts = new Map<string, number>();
  let missing = 0;
  for (const e of entries) {
    const k = key(e);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    else missing++;
  }
  return { counts, missing };
}

export function ranked(counts: Map<string, number>, limit: number, label: (k: string) => string, href?: (k: string) => string): BarItem[] {
  return [...counts]
    .sort((a, b) => b[1] - a[1] || label(a[0]).localeCompare(label(b[0])))
    .slice(0, limit)
    .map(([k, v]) => ({ key: k, label: label(k), value: v, href: href?.(k) }));
}

export const byIndustry = (entries: IndexEntry[], limit = 8) => {
  const { counts, missing } = countBy(entries, (e) => e.industry);
  return { items: ranked(counts, limit, (k) => industryName(k) ?? k, (k) => industryHref(k)), missing };
};

export const byCountry = (entries: IndexEntry[], limit = 8) => {
  const { counts, missing } = countBy(entries, (e) => e.country);
  return { items: ranked(counts, limit, (k) => countryName(k) ?? k, (k) => countryHref(k)), missing };
};

export const byCategory = (entries: IndexEntry[]) => {
  const { counts } = countBy(entries, (e) => e.category);
  const order = CATEGORIES.map((c) => c.value as string);
  return ranked(counts, 20, (k) => CATEGORIES.find((c) => c.value === k)?.label ?? k, (k) => categoryHref(k as AttackCategory))
    .sort((a, b) => b.value - a.value || order.indexOf(a.key) - order.indexOf(b.key));
};

export const byAccess = (entries: IndexEntry[]) => {
  const { counts, missing } = countBy(entries, (e) => e.access);
  return { items: ranked(counts, 20, (k) => INITIAL_ACCESS_LABEL[k as keyof typeof INITIAL_ACCESS_LABEL] ?? k), missing };
};

export const byActor = (entries: IndexEntry[], limit = 10) => {
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  let unattributed = 0;
  for (const e of entries) {
    if (!e.actor) {
      unattributed++;
      continue;
    }
    const k = e.actor.toLowerCase();
    names.set(k, names.get(k) ?? e.actor);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return {
    items: ranked(counts, limit, (k) => names.get(k) ?? k, (k) => `/database?actor=${encodeURIComponent(names.get(k) ?? k)}`),
    unattributed,
  };
};
