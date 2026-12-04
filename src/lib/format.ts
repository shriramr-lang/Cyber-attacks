import type { DatePrecision } from "./types";

export const NOT_DISCLOSED = "Not disclosed";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function parse(value: string | Date): Date {
  if (value instanceof Date) return value;
  // Plain dates are calendar dates, not instants: read them as UTC midnight.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : new Date(value);
}

/** 04 Dec 2026 */
export function formatDate(value: string | Date | null | undefined, precision: DatePrecision | null = "day"): string {
  if (!value) return NOT_DISCLOSED;
  const d = parse(value);
  if (Number.isNaN(d.getTime())) return NOT_DISCLOSED;
  if (precision === "year") return String(d.getUTCFullYear());
  if (precision === "month") return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** 04 Dec 2026, 05:17 UTC */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return NOT_DISCLOSED;
  const d = parse(value);
  if (Number.isNaN(d.getTime())) return NOT_DISCLOSED;
  return `${formatDate(d)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** 2026-12-04 */
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return NOT_DISCLOSED;
  return new Intl.NumberFormat("en-GB").format(n);
}

/** 1.2M, 340K */
export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined) return NOT_DISCLOSED;
  return new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function formatUsd(n: number | null | undefined, compact = false): string {
  if (n === null || n === undefined) return NOT_DISCLOSED;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 1 : 0,
  }).format(n);
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/** Days between two calendar dates (b - a). */
export function daysBetween(a: string, b: string) {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
}
