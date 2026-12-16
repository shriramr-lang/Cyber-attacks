import Link from "next/link";
import type { ReactNode } from "react";
import { IncidentTable } from "@/components/IncidentTable";
import { EmptyState } from "@/components/NotConfigured";
import { Pagination } from "@/components/Pagination";
import { CategoryTag, StatusTag, Tag } from "@/components/Tag";
import { categoryHref, countryHref, industryHref, tally } from "@/lib/browse";
import { PAGE_SIZE, SITE_URL } from "@/lib/config";
import { countryName } from "@/lib/countries";
import type { IncidentListRow } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { industryName } from "@/lib/taxonomy";
import type { AttackCategory, IndexEntry, VerificationStatus } from "@/lib/types";

export interface Crumb {
  name: string;
  href: string;
}

type Facet = "category" | "country" | "industry";

const GREY = { bg: "#F1F1EF", fg: "#55534E" };

/** A browse page: breadcrumb, title, a short data-led intro, a property list of breakdowns and the incident table. */
export function CollectionView({
  crumbs,
  title,
  intro,
  entries,
  facets,
  rows,
  total,
  page,
  basePath,
  databaseHref,
  emptyText,
  jsonLd,
  showCountry = true,
}: {
  crumbs: Crumb[];
  title: string;
  intro: ReactNode;
  entries: IndexEntry[];
  facets: Facet[];
  rows: IncidentListRow[];
  total: number;
  page: number;
  basePath: string;
  databaseHref: string;
  emptyText: string;
  jsonLd: object | null;
  showCountry?: boolean;
}) {
  return (
    <div className="container-page pt-8 sm:pt-12">
      {jsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      )}
      <Breadcrumbs crumbs={crumbs} />
      <header className="mt-4 max-w-3xl">
        <h1 className="text-headline font-bold">{title}</h1>
        <div className="mt-3 text-lg text-muted-strong">{intro}</div>
      </header>

      {entries.length > 0 && (
        <dl className="mt-6 max-w-4xl border-t border-rule pt-2 text-sm">
          {facets.map((f) => (
            <FacetRow key={f} facet={f} entries={entries} />
          ))}
          <StatusRow entries={entries} />
        </dl>
      )}

      <div className="mt-8">
        {rows.length > 0 ? (
          <IncidentTable rows={rows} caption={title} showCountry={showCountry} />
        ) : (
          <EmptyState title={emptyText}>
            Only publicly reported incidents with at least one traceable source are listed.
          </EmptyState>
        )}
      </div>
      <Pagination page={page} total={total} pageSize={PAGE_SIZE} basePath={basePath} params={{}} />

      <p className="mt-8 max-w-2xl text-[0.8125rem] leading-relaxed text-muted">
        The database covers publicly reported incidents only. Absence from this list does not mean an organisation has not been attacked.{" "}
        <Link href={databaseHref}>Search and filter these records in the database</Link>.
      </p>
    </div>
  );
}

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      {crumbs.map((c, n) => (
        <span key={c.href}>
          {n > 0 && <span aria-hidden="true" className="px-1.5">/</span>}
          {n === crumbs.length - 1 ? (
            <span aria-current="page">{c.name}</span>
          ) : (
            <Link href={c.href} className="no-underline hover:underline">
              {c.name}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

const FACET_LABEL: Record<Facet, string> = {
  category: "Attack types",
  country: "Countries",
  industry: "Industries",
};
const FACET_LIMIT: Record<Facet, number> = { category: 11, country: 8, industry: 6 };

function FacetRow({ facet, entries }: { facet: Facet; entries: IndexEntry[] }) {
  const counts = tally(entries, (e) => (facet === "category" ? e.category : facet === "country" ? e.country : e.industry));
  if (!counts.length) return null;
  const shown = counts.slice(0, FACET_LIMIT[facet]);
  const more = counts.length - shown.length;
  return (
    <div className="-mx-1.5 grid gap-1 rounded px-1.5 py-1.5 sm:grid-cols-[9rem_1fr] sm:gap-2">
      <dt className="text-muted">{FACET_LABEL[facet]}</dt>
      <dd className="flex flex-wrap items-center gap-1.5">
        {shown.map(({ key, n }) =>
          facet === "category" ? (
            <span key={key} className="inline-flex items-center gap-1">
              <CategoryTag category={key as AttackCategory} href={categoryHref(key as AttackCategory)} />
              <span className="mono text-muted">{formatNumber(n)}</span>
            </span>
          ) : (
            <span key={key} className="inline-flex items-center gap-1">
              <Tag tone={GREY} href={facet === "country" ? countryHref(key) : industryHref(key)}>
                {facet === "country" ? (countryName(key) ?? key) : (industryName(key) ?? key)}
              </Tag>
              <span className="mono text-muted">{formatNumber(n)}</span>
            </span>
          ),
        )}
        {more > 0 && <span className="text-muted">and {formatNumber(more)} more</span>}
      </dd>
    </div>
  );
}

function StatusRow({ entries }: { entries: IndexEntry[] }) {
  const counts = tally(entries, (e) => e.verification);
  const order: VerificationStatus[] = ["confirmed", "reported", "alleged"];
  return (
    <div className="-mx-1.5 grid gap-1 rounded px-1.5 py-1.5 sm:grid-cols-[9rem_1fr] sm:gap-2">
      <dt className="text-muted">Status</dt>
      <dd className="flex flex-wrap items-center gap-1.5">
        {order.map((v) => {
          const n = counts.find((c) => c.key === v)?.n ?? 0;
          return n ? (
            <span key={v} className="inline-flex items-center gap-1">
              <StatusTag status={v} />
              <span className="mono text-muted">{formatNumber(n)}</span>
            </span>
          ) : null;
        })}
      </dd>
    </div>
  );
}

/** Structured data for a browse page: the page as a collection of incident records, and its breadcrumb trail. */
export function collectionJsonLd({
  path,
  name,
  description,
  crumbs,
  rows,
  total,
  about,
}: {
  path: string;
  name: string;
  description: string;
  crumbs: Crumb[];
  rows: IncidentListRow[];
  total: number;
  about?: object;
}) {
  const url = `${SITE_URL}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": url,
        url,
        name,
        description,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        ...(about ? { about } : {}),
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: rows.slice(0, 20).map((r, n) => ({
            "@type": "ListItem",
            position: n + 1,
            url: `${SITE_URL}/incidents/${r.slug}`,
            name: r.organisation_name,
          })),
        },
      },
      breadcrumbJsonLd(crumbs),
    ],
  };
}

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, n) => ({
      "@type": "ListItem",
      position: n + 1,
      name: c.name,
      item: `${SITE_URL}${c.href === "/" ? "" : c.href}`,
    })),
  };
}
