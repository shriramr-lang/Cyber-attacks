import type { Metadata } from "next";
import { Breadcrumbs, breadcrumbJsonLd } from "@/components/browse/CollectionView";
import { CountTable } from "@/components/browse/CountTable";
import { NotConfigured } from "@/components/NotConfigured";
import { industryHref, latestReported } from "@/lib/browse";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { getIndex } from "@/lib/data";
import { formatNumber, plural } from "@/lib/format";
import { INDUSTRIES } from "@/lib/taxonomy";

export const revalidate = 300;

const TITLE = "Cyberattacks by industry";
const LEAD = "Publicly reported cyberattacks in the database, grouped by the industry of the organisation attacked.";

export const metadata: Metadata = {
  title: TITLE,
  description: "Publicly reported cyberattacks on hospitals, banks, schools, government bodies and other organisations, grouped by industry. Each record links to its sources.",
  alternates: { canonical: "/industries" },
  openGraph: { type: "website", title: TITLE, url: "/industries" },
};

export default async function IndustriesPage() {
  const crumbs = [{ name: "Home", href: "/" }, { name: "Industries", href: "/industries" }];
  const index = isConfigured ? await getIndex() : null;
  const rows = INDUSTRIES.map((i) => {
    const list = (index ?? []).filter((e) => e.industry === i.slug);
    return { key: i.slug, name: i.name, href: industryHref(i.slug), n: list.length, latest: latestReported(list) };
  })
    .filter((r) => r.n > 0)
    .sort((a, b) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.n - a.n));
  const unknown = (index ?? []).filter((e) => !e.industry).length;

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
            <CountTable rows={rows} nameLabel="Industry" caption={TITLE} />
            <p className="mt-3 text-[0.8125rem] text-muted">
              {plural(rows.length, "industry", "industries")}, {formatNumber(index.length - unknown)} incidents
              {unknown > 0 && <>. {plural(unknown, "incident")} without a disclosed industry</>}.
            </p>
          </>
        ) : (
          <NotConfigured what="incidents" />
        )}
      </div>
    </div>
  );
}
