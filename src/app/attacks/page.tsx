import type { Metadata } from "next";
import { Breadcrumbs, breadcrumbJsonLd } from "@/components/browse/CollectionView";
import { CountTable } from "@/components/browse/CountTable";
import { NotConfigured } from "@/components/NotConfigured";
import { CategoryTag } from "@/components/Tag";
import { categoryHref, latestReported } from "@/lib/browse";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { getIndex } from "@/lib/data";
import { CATEGORIES } from "@/lib/taxonomy";

export const revalidate = 300;

const TITLE = "Cyberattacks by type";
const LEAD = "Publicly reported cyberattacks in the database, grouped by the main type of attack.";

export const metadata: Metadata = {
  title: TITLE,
  description: "Publicly reported ransomware attacks, data breaches, phishing, DDoS and other cyberattacks, grouped by type. Each record links to its sources.",
  alternates: { canonical: "/attacks" },
  openGraph: { type: "website", title: TITLE, url: "/attacks" },
};

export default async function AttackTypesPage() {
  const crumbs = [{ name: "Home", href: "/" }, { name: "Attack types", href: "/attacks" }];
  const index = isConfigured ? await getIndex() : null;
  const rows = CATEGORIES.map((c) => {
    const list = (index ?? []).filter((e) => e.category === c.value);
    return { key: c.value, name: <CategoryTag category={c.value} />, href: categoryHref(c.value), n: list.length, latest: latestReported(list), note: c.description };
  }).sort((a, b) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.n - a.n));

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
      <div className="mt-8 max-w-5xl">
        {index ? <CountTable rows={rows} nameLabel="Attack type" noteLabel="What it means" caption={TITLE} /> : <NotConfigured what="incidents" />}
      </div>
    </div>
  );
}
