import Link from "next/link";
import { IncidentTable } from "@/components/IncidentTable";
import { LazyCloud, LazyMap, LazyTrends } from "@/components/home/Islands";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { SectionHeading } from "@/components/SectionHeading";
import { DEMO_MODE, isConfigured, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/config";
import { getLatestBriefing, getRecentIncidents, getSiteStatus } from "@/lib/data";
import { formatDate, formatDateTime, formatNumber, isoDay } from "@/lib/format";

export const revalidate = 300;

export default async function HomePage() {
  const [status, recent, briefing] = isConfigured
    ? await Promise.all([getSiteStatus(), getRecentIncidents(10), getLatestBriefing()])
    : [null, [], null];
  const weekAgo = isoDay(new Date(Date.now() - 6 * 86_400_000));

  const stats = [
    { label: "Incidents documented", value: status?.total_incidents },
    { label: "Reported this month", value: status?.incidents_this_month },
    { label: "Countries affected", value: status?.countries_affected },
  ];

  return (
    <>
      {!DEMO_MODE && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Dataset",
              name: SITE_NAME,
              description: SITE_DESCRIPTION,
              url: SITE_URL,
              isAccessibleForFree: true,
              dateModified: status?.last_refreshed_at ?? undefined,
              keywords: ["cyberattacks", "data breaches", "ransomware", "cybersecurity incidents"],
            }).replace(/</g, "\\u003c"),
          }}
        />
      )}

      {/* Hero */}
      <section className="container-page pb-12 pt-8 sm:pt-12">
        <h1 className="text-display font-bold">Cyberattacks are happening everywhere.</h1>
        <p className="mt-4 max-w-xl text-lg sm:text-xl">A public record of cyberattacks happening around the world.</p>

        <dl className="mt-8 grid grid-cols-1 border-2 border-ink sm:grid-cols-3">
          {stats.map((s, i) => (
            <div key={s.label} className={`flex flex-col-reverse gap-1 p-4 ${i > 0 ? "border-t-2 border-ink sm:border-l-2 sm:border-t-0" : ""}`}>
              <dt className="label">{s.label}</dt>
              <dd className="mono text-stat font-bold">{s.value === undefined ? "No data" : formatNumber(s.value)}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-baseline sm:justify-between">
          <p className="mono">
            Last updated: {status?.last_refreshed_at ? formatDateTime(status.last_refreshed_at) : "awaiting first refresh"}
          </p>
          {briefing && (
            <Link href={`/briefing/${briefing.edition_date}`} className="font-bold">
              Read the daily briefing for {formatDate(briefing.edition_date)}
            </Link>
          )}
        </div>
        {!isConfigured && (
          <div className="mt-10">
            <NotConfigured what="incidents" />
          </div>
        )}
      </section>

      {/* 01 The cyber cloud */}
      <section className="container-page" aria-labelledby="cloud-title">
        <SectionHeading title="The cyber cloud" id="cloud-title">
          Every circle is one publicly reported cyberattack in the database. Hover to see what happened, and click to open the record.
        </SectionHeading>
        <LazyCloud />
      </section>

      {/* 02 Recently reported */}
      <section className="container-page mt-16" aria-labelledby="recent-title">
        <SectionHeading
         
          title="Recently reported"
          id="recent-title"
          aside={
            <Link href="/database" className="btn">
              Explore the full database
            </Link>
          }
        />
        <div className="mt-6">
          {recent.length > 0 ? (
            <IncidentTable rows={recent} caption="Recently reported cyberattacks" highlightSince={weekAgo} />
          ) : (
            isConfigured && (
              <EmptyState title="No incidents published yet.">
                Incidents appear here once the daily pipeline has fetched, classified and verified them against at least one source.
              </EmptyState>
            )
          )}
          {recent.length > 0 && (
            <p className="mt-2 text-[0.8125rem]">
              <span className="font-bold text-accent">New</span> means reported in the last 7 days.
            </p>
          )}
        </div>
      </section>

      {/* 03 Global overview */}
      <section className="dark-section mt-16 bg-ink py-12 text-paper" aria-labelledby="map-title">
        <div className="container-page">
          <SectionHeading title="Global overview" id="map-title">
            Where publicly reported incidents have hit. Reporting is uneven across countries and languages, so the map reflects coverage
            as much as attacks.
          </SectionHeading>
          <div className="mt-10">
            <LazyMap />
          </div>
        </div>
      </section>

      {/* 04 Trends */}
      <section className="container-page mt-16" aria-labelledby="trends-title">
        <SectionHeading
         
          title="Trends"
          id="trends-title"
          aside={
            <Link href="/analytics" className="btn">
              More in Analytics
            </Link>
          }
        >
          Counts of publicly reported incidents in the database. Many attacks are never reported, so they do not appear here.
        </SectionHeading>
        <LazyTrends />
      </section>
    </>
  );
}
