import type { Metadata } from "next";
import { social } from "@/lib/seo";
import { notFound } from "next/navigation";
import { CollectionView, collectionJsonLd } from "@/components/browse/CollectionView";
import { NotConfigured } from "@/components/NotConfigured";
import { industryFromSlug, industryInSentence, latestReported, MIN_INDEXABLE, topCategoriesPhrase } from "@/lib/browse";
import { loadCollection, pageFrom } from "@/lib/browse-data";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { formatDate, formatNumber, plural } from "@/lib/format";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function resolve(props: Props) {
  const { slug } = await props.params;
  const industry = industryFromSlug(slug);
  if (!industry) notFound();
  const page = pageFrom(await props.searchParams);
  const data = isConfigured ? await loadCollection({ industry: industry.slug }, page) : null;
  const sector = industry.slug === "other" ? "other industries" : industryInSentence(industry.name);
  return { slug, industry, page, data, sector };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, industry, page, data, sector } = await resolve(props);
  const n = data?.total ?? 0;
  const top = data ? topCategoriesPhrase(data.entries) : null;
  const path = `/industries/${slug}${page > 1 ? `?page=${page}` : ""}`;
  const title = `Cyberattacks in ${sector}: ${plural(n, "reported incident")}${page > 1 ? `, page ${page}` : ""}`;
  const description = `${plural(n, "publicly reported cyberattack")} on organisations in ${sector}${top ? `, including ${top}` : ""}. Each record links to the reporting it came from.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    ...social(`Cyberattacks in ${sector}`, description, path),
    robots: n >= MIN_INDEXABLE && !DEMO_MODE && industry.slug !== "other" ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function IndustryPage(props: Props) {
  const { slug, industry, page, data, sector } = await resolve(props);
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Industries", href: "/industries" },
    { name: industry.name, href: `/industries/${slug}` },
  ];
  const title = `Cyberattacks in ${sector}`;
  if (!data) {
    return (
      <div className="container-page pt-12">
        <h1 className="text-headline font-bold">{title}</h1>
        <div className="mt-8"><NotConfigured what="incidents" /></div>
      </div>
    );
  }
  const latest = latestReported(data.entries);
  const intro = data.total ? (
    <p>
      The database holds {plural(data.total, "publicly reported cyberattack")} on organisations in {sector}, each linked to the reporting it
      came from.{latest && <> The most recent was reported on {formatDate(latest)}.</>}
    </p>
  ) : (
    <p>The database holds no publicly reported cyberattacks on organisations in {sector} yet.</p>
  );
  return (
    <CollectionView
      crumbs={crumbs}
      title={title}
      intro={intro}
      entries={data.entries}
      facets={["category", "country"]}
      rows={data.rows}
      total={data.total}
      page={page}
      basePath={`/industries/${slug}`}
      databaseHref={`/database?industry=${industry.slug}`}
      emptyText={data.total ? "No incidents on this page." : `No incidents in ${sector} yet.`}
      jsonLd={
        DEMO_MODE
          ? null
          : collectionJsonLd({
              path: `/industries/${slug}`,
              name: title,
              description: `${formatNumber(data.total)} publicly reported cyberattacks on organisations in ${sector}.`,
              crumbs,
              rows: data.rows,
              total: data.total,
            })
      }
    />
  );
}
