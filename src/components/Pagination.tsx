import Link from "next/link";
import { formatNumber } from "@/lib/format";

export function Pagination({
  page,
  total,
  pageSize,
  basePath,
  params,
}: {
  page: number;
  total: number;
  pageSize: number;
  basePath: string;
  params: Record<string, string>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== ""));
    if (p > 1) sp.set("page", String(p));
    else sp.delete("page");
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const nearby = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((p) => p >= 1 && p <= pages));
  const list = [...nearby].sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  list.forEach((p, i) => {
    if (i > 0 && p - list[i - 1] > 1) items.push("gap");
    items.push(p);
  });
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-5">
      <p className="mono text-[0.8125rem] text-muted-strong">
        Page {formatNumber(page)} of {formatNumber(pages)}
      </p>
      <ul className="flex items-center gap-1">
        <li>
          {page > 1 ? (
            <Link href={href(page - 1)} className="mono px-2 py-1 text-[0.875rem]" rel="prev">Previous</Link>
          ) : (
            <span className="mono px-2 py-1 text-[0.875rem] text-muted" aria-disabled="true">Previous</span>
          )}
        </li>
        {items.map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} className="mono px-1 text-muted" aria-hidden="true">…</li>
          ) : (
            <li key={p}>
              <Link
                href={href(p)}
                aria-current={p === page ? "page" : undefined}
                className={`mono inline-block min-w-8 rounded px-2 py-1 text-center text-[0.875rem] no-underline hover:bg-hover ${p === page ? "bg-hover font-semibold" : ""}`}
              >
                {p}
              </Link>
            </li>
          ),
        )}
        <li>
          {page < pages ? (
            <Link href={href(page + 1)} className="mono px-2 py-1 text-[0.875rem]" rel="next">Next</Link>
          ) : (
            <span className="mono px-2 py-1 text-[0.875rem] text-muted" aria-disabled="true">Next</span>
          )}
        </li>
      </ul>
    </nav>
  );
}
