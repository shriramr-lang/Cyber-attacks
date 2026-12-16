import type { Metadata } from "next";
import { Breadcrumbs, breadcrumbJsonLd } from "@/components/browse/CollectionView";
import { CountTable } from "@/components/browse/CountTable";
import { NotConfigured } from "@/components/NotConfigured";
import { countryHref, latestReported } from "@/lib/browse";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { countryName } from "@/lib/countries";
import { getIndex } from "@/lib/data";
import { formatNumber, plural } from "@/lib/format";
import type { IndexEntry } from "@/lib/types";

export const revalidate = 300;

const TITLE = "Cyberattacks by country";
const LEAD =
  "Publicly reported cyberattacks in the database, grouped by the country of the organisation attacked. Reporting is uneven across countries and languages, so these counts reflect coverage as much as attacks.";

export const metadata: Metadata = {
  title: TITLE,
  description: "Publicly reported cyberattacks grouped by the country of the organisation attacked, from India to the United States. Each record links to its sources.",
  alternates: { canonical: "/countries" },
  openGraph: { type: "website", title: TITLE, url: "/countries" },
};

export default async function CountriesPage() {
  const crumbs = [{ name: "Home", href: "/" }, { name: "Countries", href: "/countries" }];
  const index = isConfigured ? await getIndex() : null;
  const groups = new Map<string, IndexEntry[]>();
  for (const e of index ?? []) if (e.country) groups.set(e.country, [...(groups.get(e.country) ?? []), e]);
  const rows = [...groups.entries()]
    .map(([code, list]) => ({ key: code, name: countryName(code) ?? code, href: countryHref(code), n: list.length, latest: latestReported(list) }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const unlocated = (index ?? []).filter((e) => !e.country).length;

  return (
    <div className="container-page pt-8 sm:pt-12">
      {!DEMO_MODE && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...breadcrumbJsonLd(crumbs) }).replace(/</g, "\\u003c") }}
        />
      )}
      <Breadcrumbs crumbs={crumbs} />
      <header className="mt-4 max-w-3xl">
        <h1 className="text-headline font-bold">{TITLE}</h1>
        <p className="mt-3 text-lg text-muted-strong">{LEAD}</p>
      </header>
      <div className="mt-8 max-w-4xl">
        {index ? (
          <>
            <CountTable rows={rows} nameLabel="Country" caption={TITLE} />
            <p className="mt-3 text-[0.8125rem] text-muted">
              {plural(rows.length, "country", "countries")}, {formatNumber(index.length - unlocated)} incidents
              {unlocated > 0 && <>. {plural(unlocated, "incident")} without a disclosed country</>}.
            </p>
          </>
        ) : (
          <NotConfigured what="incidents" />
        )}
      </div>
    </div>
  );
}
