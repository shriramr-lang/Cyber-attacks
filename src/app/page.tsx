import Link from "next/link";
import { IncidentTable } from "@/components/IncidentTable";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { LazyAttacksByDay, LazyMap, LazyTrends } from "@/components/home/Islands";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { SectionHeading } from "@/components/SectionHeading";
import { Tag } from "@/components/Tag";
import { DEMO_MODE, isConfigured, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/config";
import { getIndex, getLatestBriefing, getRecentIncidents, getSiteStatus } from "@/lib/data";
import { formatDate, formatDateTime, formatNumber, isoDay } from "@/lib/format";

export const revalidate = 300;

export default async function HomePage() {
  const [status, recent, briefing, index] = isConfigured
    ? await Promise.all([getSiteStatus(), getRecentIncidents(10), getLatestBriefing(), getIndex()])
    : [null, [], null, null];
  const inIndia = index ? index.filter((e) => e.country === "IN").length : undefined;
  const weekAgo = isoDay(new Date(Date.now() - 6 * 86_400_000));

  const stats = [
    { label: "Incidents documented", value: status?.total_incidents, href: "/database" },
    { label: "Reported this month", value: status?.incidents_this_month, href: "/database" },
    { label: "Attacks in India", value: inIndia, href: "/countries/india" },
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

      {/* Hero: headline, the numbers and the last 30 days, all on the first screen */}
      <section className="container-page pt-8 sm:pt-12">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-[2.25rem] font-bold leading-tight sm:text-5xl sm:leading-[1.1]">Cyberattacks are happening everywhere.</h1>
            <p className="mt-2 text-base text-muted-strong sm:text-lg">A public record of cyberattacks happening around the world.</p>
          </div>
          <dl className="grid shrink-0 grid-cols-3 overflow-hidden rounded-md border border-rule">
            {stats.map((s, i) => (
              <div key={s.label} className={`flex flex-col-reverse gap-1 px-3 py-2.5 sm:px-4 ${i > 0 ? "border-l border-rule" : ""}`}>
                <dt className="label text-[0.75rem] leading-tight text-muted sm:text-[0.8125rem]">{s.label}</dt>
                <dd className="mono text-3xl font-semibold leading-none sm:text-4xl">
                  {s.value === undefined ? (
                    "No data"
                  ) : (
                    <Link href={s.href} className="no-underline hover:underline">
                      {formatNumber(s.value)}
                    </Link>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-baseline sm:justify-between">
          <p className="mono text-muted">
            Last updated: {status?.last_refreshed_at ? formatDateTime(status.last_refreshed_at) : "awaiting first refresh"}
          </p>
          {briefing && (
            <Link href={`/briefing/${briefing.edition_date}`} className="font-medium">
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

      {/* Every attack in the last 30 days */}
      <section className="container-page mt-8">
        <LazyAttacksByDay />
      </section>

      {/* Weekly email */}
      <div className="container-page mt-10">
        <NewsletterSignup variant="band" />
      </div>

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
        <div className="mt-5">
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
            <p className="mt-3 text-[0.8125rem] text-muted">
              <Tag tone={{ bg: "#FDEBEC", fg: "#9F2F2D" }}>New</Tag> means reported in the last 7 days.
            </p>
          )}
        </div>
      </section>

      {/* 03 Global overview */}
      <section className="mt-20" aria-labelledby="map-title">
        <div className="container-page">
          <SectionHeading title="Global overview" id="map-title">
            Where publicly reported incidents have hit. Reporting is uneven across countries and languages, so the map reflects coverage
            as much as attacks.
          </SectionHeading>
          <div className="mt-8">
            <LazyMap />
          </div>
        </div>
      </section>

      {/* 04 Trends */}
      <section className="container-page mt-20" aria-labelledby="trends-title">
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
