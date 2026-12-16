import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate, formatNumber } from "@/lib/format";

export interface CountRow {
  key: string;
  name: ReactNode;
  href: string;
  n: number;
  latest: string | null;
  note?: ReactNode;
}

const TH = "border-b border-rule px-2.5 py-2 font-normal text-muted";
const TD = "border-b border-rule px-2.5 py-2 align-top";

/** A plain table of groups with their incident counts, each row linking to its page. */
export function CountTable({ rows, nameLabel, noteLabel, caption }: { rows: CountRow[]; nameLabel: string; noteLabel?: string; caption: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse border-t border-rule text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="label">
            <th scope="col" className={TH}>{nameLabel}</th>
            {noteLabel && <th scope="col" className={`${TH} hidden md:table-cell`}>{noteLabel}</th>}
            <th scope="col" className={`${TH} text-right`}>Incidents</th>
            <th scope="col" className={`${TH} hidden whitespace-nowrap sm:table-cell`}>Most recent</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="relative transition-colors hover:bg-surface">
              <td className={TD}>
                <Link href={r.href} className="font-medium no-underline after:absolute after:inset-0 after:content-[''] hover:underline">
                  {r.name}
                </Link>
              </td>
              {noteLabel && <td className={`${TD} hidden text-muted-strong md:table-cell`}>{r.note}</td>}
              <td className={`${TD} mono text-right`}>{formatNumber(r.n)}</td>
              <td className={`${TD} mono hidden whitespace-nowrap text-muted-strong sm:table-cell`}>{r.latest ? formatDate(r.latest) : "None yet"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
