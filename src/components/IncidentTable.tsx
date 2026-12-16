import Link from "next/link";
import type { IncidentListRow } from "@/lib/data";
import { formatCompact, formatDate, NOT_DISCLOSED } from "@/lib/format";
import { CATEGORY_LABEL, industryName } from "@/lib/taxonomy";
import { CategoryTag, StatusTag, Tag } from "./Tag";

const TH = "whitespace-nowrap border-b border-rule px-2.5 py-2 font-normal text-muted";
const TD = "border-b border-rule px-2.5 py-2 align-top";
const NEW_TONE = { bg: "#FDEBEC", fg: "#9F2F2D" };

/** Small grey glyphs before column names, in the manner of a Notion table. */
function Glyph({ children }: { children: string }) {
  return (
    <span className="mr-1.5 inline-block w-3.5 text-center text-[0.75rem] opacity-70" aria-hidden="true">
      {children}
    </span>
  );
}

/**
 * Table of incidents with colour-coded attack types and statuses.
 * Each row links to the incident record (the organisation link stretches over the row).
 */
export function IncidentTable({
  rows,
  caption,
  showAffected = false,
  showCountry = true,
  highlightSince,
}: {
  rows: IncidentListRow[];
  caption: string;
  showAffected?: boolean;
  /** Off on a country's own page, where every row has the same country. */
  showCountry?: boolean;
  /** Reported on/after this date (YYYY-MM-DD) is marked "New". */
  highlightSince?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse border-t border-rule text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="label">
            <th scope="col" className={TH}><Glyph>◷</Glyph>Reported</th>
            <th scope="col" className={TH}><Glyph>Aa</Glyph>Organisation</th>
            {showCountry && <th scope="col" className={`${TH} hidden md:table-cell`}><Glyph>⌖</Glyph>Country</th>}
            <th scope="col" className={`${TH} hidden lg:table-cell`}><Glyph>▤</Glyph>Industry</th>
            <th scope="col" className={`${TH} hidden sm:table-cell`}><Glyph>◇</Glyph>Attack type</th>
            {showAffected && <th scope="col" className={`${TH} hidden text-right md:table-cell`}><Glyph>#</Glyph>Affected</th>}
            <th scope="col" className={`${TH} hidden md:table-cell`}><Glyph>◉</Glyph>Status</th>
            <th scope="col" className={`${TH} hidden xl:table-cell`}><Glyph>↗</Glyph>Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const fresh = highlightSince ? r.reported_date >= highlightSince : false;
            return (
              <tr key={r.id} className="group relative transition-colors hover:bg-surface">
                <td className={`${TD} mono whitespace-nowrap text-[0.8125rem] text-muted-strong`}>
                  {formatDate(r.reported_date)}
                  {fresh && (
                    <span className="ml-2">
                      <Tag tone={NEW_TONE}>New</Tag>
                    </span>
                  )}
                </td>
                <td className={TD}>
                  <Link
                    href={`/incidents/${r.slug}`}
                    className="font-medium no-underline after:absolute after:inset-0 after:content-[''] group-hover:underline"
                  >
                    {r.organisation_name}
                  </Link>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted-strong sm:hidden">
                    <CategoryTag category={r.category} />
                    {showCountry && (r.country_name ?? NOT_DISCLOSED)}
                  </span>
                </td>
                {showCountry && (
                  <td className={`${TD} hidden md:table-cell`}>
                    {r.country_name ?? <span className="text-muted">{NOT_DISCLOSED}</span>}
                  </td>
                )}
                <td className={`${TD} hidden lg:table-cell`}>
                  {r.industry_name ?? industryName(r.industry_slug) ?? <span className="text-muted">{NOT_DISCLOSED}</span>}
                </td>
                <td className={`${TD} hidden sm:table-cell`} title={CATEGORY_LABEL[r.category]}>
                  <CategoryTag category={r.category} />
                </td>
                {showAffected && (
                  <td className={`${TD} mono hidden whitespace-nowrap text-right md:table-cell`}>
                    {r.affected_count !== null ? formatCompact(r.affected_count) : <span className="text-muted">{NOT_DISCLOSED}</span>}
                  </td>
                )}
                <td className={`${TD} hidden md:table-cell`}>
                  <StatusTag status={r.verification_status} />
                </td>
                <td className={`${TD} hidden max-w-[14rem] truncate text-muted-strong xl:table-cell`}>
                  {r.primary_source_name ?? "Not recorded"}
                  {r.source_count > 1 && <span className="mono text-muted"> +{r.source_count - 1}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
