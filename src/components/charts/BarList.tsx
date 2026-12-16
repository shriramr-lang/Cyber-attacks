import Link from "next/link";
import { formatNumber } from "@/lib/format";

export interface BarItem {
  key: string;
  label: string;
  value: number;
  href?: string;
  note?: string;
}

/** Ranked horizontal bars (HTML, so it reflows on small screens and reads well with a screen reader). */
export function BarList({
  items,
  dark = false,
  format = formatNumber,
  empty = "No data for this period.",
  highlightFirst = true,
  title,
}: {
  items: BarItem[];
  dark?: boolean;
  format?: (n: number) => string;
  empty?: string;
  highlightFirst?: boolean;
  title: string;
}) {
  if (!items.length) return <p className={`py-6 text-sm ${dark ? "text-muted" : "text-muted-strong"}`}>{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ol className="space-y-2.5" aria-label={title}>
      {items.map((item, idx) => {
        const label = (
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{item.label}</span>
            <span className="mono shrink-0 text-[0.8125rem]">
              {format(item.value)}
              {item.note && <span className={dark ? "text-muted" : "text-muted-strong"}> {item.note}</span>}
            </span>
          </span>
        );
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className="block">
                {label}
              </Link>
            ) : (
              label
            )}
            <span className={`mt-1 block h-1.5 overflow-hidden rounded-full ${dark ? "bg-rule-dark" : "bg-surface"}`} aria-hidden="true">
              <span
                className={`block h-full rounded-full ${highlightFirst && idx === 0 ? "bg-[#E03E3E]" : dark ? "bg-paper/60" : "bg-[#C9C7C2]"}`}
                style={{ width: `${Math.max(1.5, (item.value / max) * 100)}%` }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
