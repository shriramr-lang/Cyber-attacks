import Link from "next/link";
import type { IncidentListRow } from "@/lib/data";
import { formatCompact, formatDate, NOT_DISCLOSED } from "@/lib/format";
import { CATEGORY_LABEL, VERIFICATION_LABEL, industryName } from "@/lib/taxonomy";

/**
 * Editorial incident list: thin dividers, mono dates, no coloured badges.
 * Each row links to the incident record (the organisation link stretches over the row).
 */
export function IncidentTable({
  rows,
  caption,
  showAffected = false,
  highlightSince,
}: {
  rows: IncidentListRow[];
  caption: string;
  showAffected?: boolean;
  /** Reported on/after this date (YYYY-MM-DD) gets a small orange marker. */
  highlightSince?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="label border-b border-ink text-muted-strong">
            <th scope="col" className="py-3 pr-4 font-normal">Reported</th>
            <th scope="col" className="py-3 pr-4 font-normal">Organisation</th>
            <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell">Country</th>
            <th scope="col" className="hidden py-3 pr-4 font-normal lg:table-cell">Industry</th>
            <th scope="col" className="hidden py-3 pr-4 font-normal sm:table-cell">Category</th>
            {showAffected && <th scope="col" className="hidden py-3 pr-4 text-right font-normal md:table-cell">Affected</th>}
            <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell">Status</th>
            <th scope="col" className="hidden py-3 font-normal xl:table-cell">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const fresh = highlightSince ? r.reported_date >= highlightSince : false;
            return (
              <tr key={r.id} className="group relative border-b border-rule transition-colors hover:bg-surface/70">
                <td className="mono whitespace-nowrap py-3.5 pr-4 align-top text-[0.8125rem] text-muted-strong">
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-1.5 w-1.5 rounded-full ${fresh ? "bg-accent" : "bg-transparent"}`}
                    />
                    {formatDate(r.reported_date)}
                  </span>
                </td>
                <td className="py-3.5 pr-4 align-top">
                  <Link
                    href={`/incidents/${r.slug}`}
                    className="font-medium after:absolute after:inset-0 after:content-[''] group-hover:text-accent"
                  >
                    {r.organisation_name}
                  </Link>
                  <span className="mt-0.5 block text-[0.8125rem] text-muted-strong sm:hidden">
                    {CATEGORY_LABEL[r.category]} · {r.country_name ?? NOT_DISCLOSED}
                  </span>
                </td>
                <td className="hidden py-3.5 pr-4 align-top md:table-cell">
                  {r.country_name ?? <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                </td>
                <td className="hidden py-3.5 pr-4 align-top lg:table-cell">
                  {r.industry_name ?? industryName(r.industry_slug) ?? <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                </td>
                <td className="hidden py-3.5 pr-4 align-top sm:table-cell">{CATEGORY_LABEL[r.category]}</td>
                {showAffected && (
                  <td className="mono hidden py-3.5 pr-4 text-right align-top md:table-cell">
                    {r.affected_count !== null ? formatCompact(r.affected_count) : <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                  </td>
                )}
                <td className={`hidden py-3.5 pr-4 align-top md:table-cell ${r.verification_status === "confirmed" ? "" : "text-muted-strong"}`}>
                  {VERIFICATION_LABEL[r.verification_status]}
                </td>
                <td className="hidden max-w-[14rem] truncate py-3.5 align-top text-muted-strong xl:table-cell">
                  {r.primary_source_name ?? "Not recorded"}
                  {r.source_count > 1 && <span className="mono"> +{r.source_count - 1}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
