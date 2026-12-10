import Link from "next/link";
import type { IncidentListRow } from "@/lib/data";
import { formatCompact, formatDate, NOT_DISCLOSED } from "@/lib/format";
import { CATEGORY_LABEL, VERIFICATION_LABEL, industryName } from "@/lib/taxonomy";

/**
 * Plain bordered table of incidents.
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
  /** Reported on/after this date (YYYY-MM-DD) is marked "New". */
  highlightSince?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse border-2 border-ink text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="label bg-surface">
            <th scope="col" className="border border-ink px-2 py-1.5">Reported</th>
            <th scope="col" className="border border-ink px-2 py-1.5">Organisation</th>
            <th scope="col" className="hidden border border-ink px-2 py-1.5 md:table-cell">Country</th>
            <th scope="col" className="hidden border border-ink px-2 py-1.5 lg:table-cell">Industry</th>
            <th scope="col" className="hidden border border-ink px-2 py-1.5 sm:table-cell">Category</th>
            {showAffected && <th scope="col" className="hidden border border-ink px-2 py-1.5 text-right md:table-cell">Affected</th>}
            <th scope="col" className="hidden border border-ink px-2 py-1.5 md:table-cell">Status</th>
            <th scope="col" className="hidden border border-ink px-2 py-1.5 xl:table-cell">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const fresh = highlightSince ? r.reported_date >= highlightSince : false;
            return (
              <tr key={r.id} className="group relative hover:bg-mark">
                <td className="mono whitespace-nowrap border border-ink px-2 py-1.5 align-top text-[0.8125rem]">
                  {formatDate(r.reported_date)}
                  {fresh && <span className="ml-2 font-bold text-accent">New</span>}
                </td>
                <td className="border border-ink px-2 py-1.5 align-top">
                  <Link
                    href={`/incidents/${r.slug}`}
                    className="font-bold after:absolute after:inset-0 after:content-['']"
                  >
                    {r.organisation_name}
                  </Link>
                  <span className="mt-0.5 block text-[0.8125rem] text-muted-strong sm:hidden">
                    {CATEGORY_LABEL[r.category]}, {r.country_name ?? NOT_DISCLOSED}
                  </span>
                </td>
                <td className="hidden border border-ink px-2 py-1.5 align-top md:table-cell">
                  {r.country_name ?? <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                </td>
                <td className="hidden border border-ink px-2 py-1.5 align-top lg:table-cell">
                  {r.industry_name ?? industryName(r.industry_slug) ?? <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                </td>
                <td className="hidden border border-ink px-2 py-1.5 align-top sm:table-cell">{CATEGORY_LABEL[r.category]}</td>
                {showAffected && (
                  <td className="mono hidden border border-ink px-2 py-1.5 text-right align-top md:table-cell">
                    {r.affected_count !== null ? formatCompact(r.affected_count) : <span className="text-muted-strong">{NOT_DISCLOSED}</span>}
                  </td>
                )}
                <td className={`hidden border border-ink px-2 py-1.5 align-top md:table-cell ${r.verification_status === "confirmed" ? "" : "text-muted-strong"}`}>
                  {VERIFICATION_LABEL[r.verification_status]}
                </td>
                <td className="hidden max-w-[14rem] truncate border border-ink px-2 py-1.5 align-top text-muted-strong xl:table-cell">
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
