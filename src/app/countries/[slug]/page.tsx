import type { Metadata } from "next";
import { social } from "@/lib/seo";
import { notFound } from "next/navigation";
import { CollectionView, collectionJsonLd } from "@/components/browse/CollectionView";
import { NotConfigured } from "@/components/NotConfigured";
import { countryFromSlug, countryInSentence, latestReported, MIN_INDEXABLE, topCategoriesPhrase } from "@/lib/browse";
import { loadCollection, pageFrom } from "@/lib/browse-data";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { formatDate, formatNumber, plural } from "@/lib/format";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function resolve(props: Props) {
  const { slug } = await props.params;
  const country = countryFromSlug(slug);
  if (!country) notFound();
  const page = pageFrom(await props.searchParams);
  const data = isConfigured ? await loadCollection({ country: country.code }, page) : null;
  return { slug, country, page, data, place: countryInSentence(country.name) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, country, page, data, place } = await resolve(props);
  const n = data?.total ?? 0;
  const top = data ? topCategoriesPhrase(data.entries) : null;
  const path = `/countries/${slug}${page > 1 ? `?page=${page}` : ""}`;
  const title = `Cyberattacks in ${place}: ${plural(n, "reported incident")}${page > 1 ? `, page ${page}` : ""}`;
  const description = n
    ? `${plural(n, "publicly reported cyberattack")} on organisations in ${place}${top ? `, including ${top}` : ""}. Each record links to the reporting it came from.`
    : `Publicly reported cyberattacks on organisations in ${place}. Each record links to the reporting it came from.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    ...social(`Cyberattacks in ${place}`, description, path),
    robots: n >= MIN_INDEXABLE && !DEMO_MODE ? { index: true, follow: true } : { index: false, follow: true },
    other: { "geo.country": country.code },
  };
}

export default async function CountryPage(props: Props) {
  const { slug, country, page, data, place } = await resolve(props);
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Countries", href: "/countries" },
    { name: country.name, href: `/countries/${slug}` },
  ];
  if (!data) {
    return (
      <div className="container-page pt-12">
        <h1 className="text-headline font-bold">Cyberattacks in {place}</h1>
        <div className="mt-8"><NotConfigured what="incidents" /></div>
      </div>
    );
  }
  const latest = latestReported(data.entries);
  const title = `Cyberattacks in ${place}`;
  const intro = data.total ? (
    <p>
      The database holds {plural(data.total, "publicly reported cyberattack")} on organisations in {place}, each linked to the reporting it
      came from.{latest && <> The most recent was reported on {formatDate(latest)}.</>}
    </p>
  ) : (
    <p>The database holds no publicly reported cyberattacks on organisations in {place} yet.</p>
  );
  return (
    <CollectionView
      crumbs={crumbs}
      title={title}
      intro={intro}
      entries={data.entries}
      facets={["category", "industry"]}
      showCountry={false}
      rows={data.rows}
      total={data.total}
      page={page}
      basePath={`/countries/${slug}`}
      databaseHref={`/database?country=${country.code}`}
      emptyText={data.total ? "No incidents on this page." : `No incidents in ${place} yet.`}
      jsonLd={
        DEMO_MODE
          ? null
          : collectionJsonLd({
              path: `/countries/${slug}`,
              name: title,
              description: `${formatNumber(data.total)} publicly reported cyberattacks on organisations in ${place}.`,
              crumbs,
              rows: data.rows,
              total: data.total,
              about: { "@type": "Country", name: country.name },
            })
      }
    />
  );
}
