import type { RangeKey } from "@/lib/index-data";

export type Granularity = "day" | "week" | "month";

export interface Bucket {
  key: string; // YYYY-MM-DD of the bucket start
  start: Date;
  end: Date; // exclusive
  label: string;
  /** False when the bucket lies entirely before the first record (no data, not zero). */
  covered: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const day = (d: Date) => d.toISOString().slice(0, 10);

export function granularityFor(range: RangeKey, spanDays: number): Granularity {
  if (range === "7d" || range === "30d") return "day";
  if (range === "90d") return "week";
  if (range === "12m") return spanDays > 120 ? "month" : "week";
  return spanDays > 400 ? "month" : spanDays > 60 ? "week" : "day";
}

function floor(d: Date, g: Granularity) {
  if (g === "month") return utc(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (g === "week") {
    const wd = (d.getUTCDay() + 6) % 7; // Monday-based weeks
    return utc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd);
  }
  return utc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function next(d: Date, g: Granularity) {
  if (g === "month") return utc(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  return utc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (g === "week" ? 7 : 1));
}

/**
 * Consecutive buckets from `from` to `to` (inclusive calendar dates).
 * `coverageStart` marks where records begin, so earlier buckets read as "no data".
 */
export function makeBuckets(from: string, to: string, g: Granularity, coverageStart: string | null): Bucket[] {
  const out: Bucket[] = [];
  const end = new Date(`${to}T00:00:00Z`);
  let cur = floor(new Date(`${from}T00:00:00Z`), g);
  while (cur <= end && out.length < 1000) {
    const nxt = next(cur, g);
    const label =
      g === "month" ? `${MONTHS[cur.getUTCMonth()]} ${String(cur.getUTCFullYear()).slice(2)}` : `${cur.getUTCDate()} ${MONTHS[cur.getUTCMonth()]}`;
    out.push({ key: day(cur), start: cur, end: nxt, label, covered: coverageStart ? day(nxt) > coverageStart : false });
    cur = nxt;
  }
  return out;
}

/** Index of the bucket containing a YYYY-MM-DD date, or -1. */
export function bucketIndex(buckets: Bucket[], date: string): number {
  let lo = 0;
  let hi = buckets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = buckets[mid];
    if (date < day(b.start)) hi = mid - 1;
    else if (date >= day(b.end)) lo = mid + 1;
    else return mid;
  }
  return -1;
}
