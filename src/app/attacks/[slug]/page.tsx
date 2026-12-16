import type { Metadata } from "next";
import { social } from "@/lib/seo";
import { notFound } from "next/navigation";
import { CollectionView, collectionJsonLd } from "@/components/browse/CollectionView";
import { NotConfigured } from "@/components/NotConfigured";
import { CATEGORY_TITLE, categoryFromSlug, latestReported, MIN_INDEXABLE } from "@/lib/browse";
import { loadCollection, pageFrom } from "@/lib/browse-data";
import { DEMO_MODE, isConfigured } from "@/lib/config";
import { formatDate, formatNumber, plural } from "@/lib/format";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function resolve(props: Props) {
  const { slug } = await props.params;
  const category = categoryFromSlug(slug);
  if (!category) notFound();
  const page = pageFrom(await props.searchParams);
  const data = isConfigured ? await loadCollection({ category: category.value }, page) : null;
  return { slug, category, page, data, names: CATEGORY_TITLE[category.value] };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, category, page, data, names } = await resolve(props);
  const n = data?.total ?? 0;
  const path = `/attacks/${slug}${page > 1 ? `?page=${page}` : ""}`;
  const title = `${names.title}: ${plural(n, "reported incident")}${page > 1 ? `, page ${page}` : ""}`;
  const description = `${category.description} A list of ${formatNumber(n)} publicly reported ${names.phrase}, each linked to the reporting it came from.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    ...social(names.title, description, path),
    robots: n >= MIN_INDEXABLE && !DEMO_MODE && category.value !== "other" ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function AttackTypePage(props: Props) {
  const { slug, category, page, data, names } = await resolve(props);
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Attack types", href: "/attacks" },
    { name: category.label, href: `/attacks/${slug}` },
  ];
  if (!data) {
    return (
      <div className="container-page pt-12">
        <h1 className="text-headline font-bold">{names.title}</h1>
        <div className="mt-8"><NotConfigured what="incidents" /></div>
      </div>
    );
  }
  const latest = latestReported(data.entries);
  const intro = (
    <p>
      {category.description} The database holds {formatNumber(data.total)} publicly reported {names.phrase}, each linked to the reporting it
      came from.{latest && <> The most recent was reported on {formatDate(latest)}.</>}
    </p>
  );
  return (
    <CollectionView
      crumbs={crumbs}
      title={names.title}
      intro={intro}
      entries={data.entries}
      facets={["country", "industry"]}
      rows={data.rows}
      total={data.total}
      page={page}
      basePath={`/attacks/${slug}`}
      databaseHref={`/database?category=${category.value}`}
      emptyText={data.total ? "No incidents on this page." : `No ${names.phrase} recorded yet.`}
      jsonLd={
        DEMO_MODE
          ? null
          : collectionJsonLd({
              path: `/attacks/${slug}`,
              name: names.title,
              description: `${formatNumber(data.total)} publicly reported ${names.phrase}.`,
              crumbs,
              rows: data.rows,
              total: data.total,
              about: { "@type": "Thing", name: category.label, description: category.description },
            })
      }
    />
  );
}
