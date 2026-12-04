import type { Metadata } from "next";
import Link from "next/link";
import { AutoSubmit } from "@/components/AutoSubmit";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { Pagination } from "@/components/Pagination";
import { isConfigured, PAGE_SIZE } from "@/lib/config";
import { getAdvisories, parseAdvisoryQuery } from "@/lib/data";
import { formatDate, plural } from "@/lib/format";
import { SEVERITY_LABEL } from "@/lib/taxonomy";

export const metadata: Metadata = {
  title: "Vulnerabilities & advisories",
  description: "Software vulnerabilities and security advisories from CISA, NIST NVD and other official sources — kept separate from confirmed attacks.",
  alternates: { canonical: "/advisories" },
};

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function AdvisoriesPage({ searchParams }: { searchParams: SP }) {
  const q = parseAdvisoryQuery(await searchParams);
  const data = isConfigured ? await getAdvisories(q) : null;
  const params = { q: q.q, kind: q.kind, exploited: q.exploited ? "1" : "" };

  return (
    <div className="container-page pt-14">
      <header>
        <p className="label text-muted-strong">Cyberattacks.fyi</p>
        <h1 className="mt-3 text-headline font-medium uppercase">Vulnerabilities &amp; advisories</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-strong">
          Security flaws and official warnings are not attacks. They are listed here, separately from the{" "}
          <Link href="/database" className="link text-ink">incident database</Link>, so that a disclosed vulnerability is never counted as a
          cyberattack.
        </p>
      </header>

      {!data ? (
        <div className="mt-10"><NotConfigured what="advisories" /></div>
      ) : (
        <>
          <form method="get" action="/advisories" className="mt-10 grid gap-3 border-t border-ink pt-6 md:grid-cols-[1fr_auto_auto_auto]" role="search">
            <AutoSubmit />
            <label className="sr-only" htmlFor="aq">Search advisories</label>
            <input id="aq" name="q" type="search" defaultValue={q.q} placeholder="Search by title or CVE ID (e.g. CVE-2026-12345)" className="field w-full" />
            <label className="sr-only" htmlFor="kind">Type</label>
            <select id="kind" name="kind" defaultValue={q.kind} className="field" data-active={q.kind !== ""}>
              <option value="">Vulnerabilities and advisories</option>
              <option value="vulnerability">Vulnerabilities</option>
              <option value="advisory">Advisories</option>
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="exploited" value="1" defaultChecked={q.exploited} className="accent-[#F15A24]" />
              Known exploited only
            </label>
            <button type="submit" className="btn justify-center">Search</button>
          </form>

          <p className="mono mt-8 text-sm">{plural(data.total, "entry", "entries")}</p>
          {data.rows.length === 0 ? (
            <EmptyState title="No advisories match.">
              Advisories are collected daily from CISA, NIST NVD and other official sources once the pipeline is running.
            </EmptyState>
          ) : (
            <ol className="mt-4 border-t border-ink">
              {data.rows.map((a) => (
                <li key={a.id} className="grid gap-2 border-b border-rule py-5 md:grid-cols-12 md:gap-6">
                  <div className="mono text-[0.8125rem] text-muted-strong md:col-span-2">
                    {formatDate(a.published_date)}
                    <span className="label mt-1 block">{a.kind === "vulnerability" ? "Vulnerability" : "Advisory"}</span>
                  </div>
                  <div className="md:col-span-7">
                    <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="link font-medium">
                      {a.title}
                    </a>
                    {a.summary && <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-muted-strong">{a.summary}</p>}
                    {a.cve_ids && a.cve_ids.length > 0 && <p className="mono mt-2 text-[0.75rem] text-muted-strong">{a.cve_ids.slice(0, 6).join(" · ")}</p>}
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem] md:col-span-3">
                    {(a.vendor || a.product) && (
                      <>
                        <dt className="text-muted-strong">Affects</dt>
                        <dd>{[a.vendor, a.product].filter(Boolean).join(" ")}</dd>
                      </>
                    )}
                    {a.cvss_score !== null && (
                      <>
                        <dt className="text-muted-strong">CVSS</dt>
                        <dd className="mono">{Number(a.cvss_score).toFixed(1)} {a.severity !== "unknown" && `· ${SEVERITY_LABEL[a.severity]}`}</dd>
                      </>
                    )}
                    {a.exploited_in_wild && (
                      <>
                        <dt className="text-muted-strong">Status</dt>
                        <dd className="text-accent">Known to be exploited</dd>
                      </>
                    )}
                    {a.remediation_due && (
                      <>
                        <dt className="text-muted-strong">Patch by</dt>
                        <dd className="mono">{formatDate(a.remediation_due)}</dd>
                      </>
                    )}
                    {a.source_name && (
                      <>
                        <dt className="text-muted-strong">Source</dt>
                        <dd>{a.source_name}</dd>
                      </>
                    )}
                  </dl>
                </li>
              ))}
            </ol>
          )}
          <Pagination page={q.page} total={data.total} pageSize={PAGE_SIZE} basePath="/advisories" params={params} />
        </>
      )}
    </div>
  );
}
