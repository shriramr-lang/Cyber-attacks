import type { Metadata } from "next";
import { NotConfigured } from "@/components/NotConfigured";
import { StaticPage } from "@/components/StaticPage";
import { isConfigured } from "@/lib/config";
import { getSources, getSiteStatus } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { SOURCE_TYPE_LABEL } from "@/lib/taxonomy";
import type { PublicSource } from "@/lib/types";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "Data sources",
  description: "Every source Cyberattacks.fyi reads, how it is integrated, how reliable it is considered, and when it was last fetched.",
  alternates: { canonical: "/sources" },
};

const RELIABILITY: Record<string, string> = { high: "High", medium: "Medium", low: "Low", unreliable: "Unreliable" };
const METHOD: Record<string, string> = { rss: "RSS / Atom feed", json_api: "API", manual: "Manual" };

export default async function SourcesPage() {
  const [sources, status] = isConfigured ? await Promise.all([getSources(), getSiteStatus()]) : [null, null];
  return (
    <>
    <StaticPage
      title="Data sources"
      lead="These are the sources the daily pipeline reads, how it reads them and whether the last fetch worked."
    >
      <p>
        Sources are read through their official feeds and APIs, within their terms of use. Cyberattacks.fyi stores structured facts and links
        to the original reporting; it does not republish articles. Reliability ratings decide whether incidents from a source can be
        published automatically or need an editor&rsquo;s review first.
      </p>
      {status?.last_refreshed_at && (
        <p className="mono text-sm text-muted-strong">Last successful refresh: {formatDateTime(status.last_refreshed_at)}</p>
      )}
      {!sources && <NotConfigured what="sources" />}
    </StaticPage>
    {sources && (
      <div className="container-page mt-10">
        <SourceTable sources={sources} />
      </div>
    )}
    </>
  );
}

function SourceTable({ sources }: { sources: PublicSource[] }) {
  const groups = new Map<string, PublicSource[]>();
  for (const s of sources) groups.set(s.source_type, [...(groups.get(s.source_type) ?? []), s]);
  return (
    <div className="overflow-x-auto">
      {[...groups].map(([type, list]) => (
        <section key={type} className="mb-10">
          <h2 className="label text-muted-strong">{SOURCE_TYPE_LABEL[type] ?? type}</h2>
          <table className="mt-2 w-full min-w-[40rem] border-collapse border-2 border-ink text-left text-sm">
            <thead>
              <tr className="label bg-surface">
                <th scope="col" className="border border-ink px-2 py-1.5">Source</th>
                <th scope="col" className="border border-ink px-2 py-1.5">Method</th>
                <th scope="col" className="border border-ink px-2 py-1.5">Reliability</th>
                <th scope="col" className="border border-ink px-2 py-1.5">Status</th>
                <th scope="col" className="border border-ink px-2 py-1.5">Last successful fetch</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <td className="border border-ink px-2 py-1.5">
                    <a href={s.homepage_url} target="_blank" rel="noopener noreferrer" className="link">{s.name}</a>
                  </td>
                  <td className="border border-ink px-2 py-1.5 text-muted-strong">{METHOD[s.integration_method] ?? s.integration_method}</td>
                  <td className="border border-ink px-2 py-1.5">{RELIABILITY[s.reliability] ?? s.reliability}</td>
                  <td className="border border-ink px-2 py-1.5">
                    {!s.enabled ? (
                      <span className="text-muted-strong">Not active</span>
                    ) : s.last_status === "ok" ? (
                      "Working"
                    ) : s.last_status === "error" ? (
                      <span className="text-accent">Last fetch failed</span>
                    ) : (
                      <span className="text-muted-strong">Not fetched yet</span>
                    )}
                  </td>
                  <td className="mono border border-ink px-2 py-1.5 text-[0.8125rem] text-muted-strong">{s.last_success_at ? formatDateTime(s.last_success_at) : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
