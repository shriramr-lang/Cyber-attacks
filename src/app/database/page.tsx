import type { Metadata } from "next";
import { social } from "@/lib/seo";
import Link from "next/link";
import { AutoSubmit } from "@/components/AutoSubmit";
import { IncidentTable } from "@/components/IncidentTable";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { Pagination } from "@/components/Pagination";
import { isConfigured, PAGE_SIZE } from "@/lib/config";
import { countryName } from "@/lib/countries";
import { getIndex, parseIncidentQuery, searchIncidents, SORTS, type IncidentQuery } from "@/lib/data";
import { formatNumber, isoDay, plural } from "@/lib/format";
import { RANGES } from "@/lib/index-data";
import { CATEGORIES, CATEGORY_LABEL, INDUSTRIES, SEVERITIES, VERIFICATION, VERIFICATION_LABEL, industryName } from "@/lib/taxonomy";

type SP = Promise<Record<string, string | string[] | undefined>>;

// Search results and filtered views are not indexed: they repeat the records and the
// /countries, /attacks and /industries pages, which are written for search engines.
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const sp = await searchParams;
  const filtered = Object.values(sp).some((v) => (Array.isArray(v) ? v.some(Boolean) : Boolean(v)));
  return {
    title: "The database",
    description: "Search and filter every publicly reported cyberattack in the Cyberattacks.fyi database. Each record links to its original sources.",
    alternates: { canonical: "/database" },
    ...social("The database", "Search and filter every publicly reported cyberattack in the Cyberattacks.fyi database. Each record links to its original sources.", "/database"),
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function DatabasePage({ searchParams }: { searchParams: SP }) {
  const q = parseIncidentQuery(await searchParams);
  if (!isConfigured) {
    return (
      <div className="container-page pt-8">
        <Header />
        <div className="mt-10"><NotConfigured what="incidents" /></div>
      </div>
    );
  }
  const [{ rows, total }, index] = await Promise.all([searchIncidents(q), getIndex()]);
  const countryOptions = [...new Set(index.map((e) => e.country).filter(Boolean) as string[])]
    .map((c) => ({ value: c, label: countryName(c) ?? c }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (q.country && !countryOptions.some((c) => c.value === q.country)) countryOptions.unshift({ value: q.country, label: countryName(q.country) ?? q.country });
  const present = new Set(index.map((e) => e.industry));
  const industryOptions = INDUSTRIES.filter((i) => present.has(i.slug) || i.slug === q.industry);
  const params = toParams(q);
  const active = activeFilters(q);

  return (
    <div className="container-page pt-8 sm:pt-12">
      <Header total={index.length} />

      <form method="get" action="/database" className="mt-6 rounded-md border border-rule bg-surface p-3 sm:p-4" role="search" aria-label="Search incidents">
        <AutoSubmit />
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <label className="sr-only" htmlFor="q">Search</label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q.q}
            placeholder="Search organisation, country, industry, threat actor or category"
            className="field w-full text-base"
          />
          <button type="submit" className="btn justify-center">Search</button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[repeat(6,minmax(0,1fr))_minmax(13rem,1.2fr)]">
          <Select name="range" label="Date reported" value={q.range} options={[{ value: "", label: "Any date" }, ...RANGES.filter((r) => r.key !== "all").map((r) => ({ value: r.key, label: `Last ${r.label}` }))]} />
          <Select name="country" label="Country" value={q.country} options={[{ value: "", label: "All countries" }, ...countryOptions]} />
          <Select name="industry" label="Industry" value={q.industry} options={[{ value: "", label: "All industries" }, ...industryOptions.map((i) => ({ value: i.slug, label: i.name }))]} />
          <Select name="category" label="Attack type" value={q.category} options={[{ value: "", label: "All attack types" }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]} />
          <Select name="verification" label="Verification" value={q.verification} options={[{ value: "", label: "Any verification" }, ...VERIFICATION.map((v) => ({ value: v.value, label: v.label }))]} />
          <Select name="severity" label="Severity" value={q.severity} options={[{ value: "", label: "Any severity" }, ...SEVERITIES.map((s) => ({ value: s.value, label: s.label }))]} />
          <Select name="sort" label="Sort by" value={q.sort} options={SORTS.map((s) => ({ value: s.key, label: s.label }))} active={false} />
        </div>
        <details className="mt-3 text-sm" open={Boolean(q.from || q.to)}>
          <summary className="label cursor-pointer text-muted-strong">Custom date range</summary>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="label text-muted-strong">Reported from</span>
              <input type="date" name="from" defaultValue={q.from} max={isoDay(new Date())} className="field" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="label text-muted-strong">to</span>
              <input type="date" name="to" defaultValue={q.to} max={isoDay(new Date())} className="field" />
            </label>
            <p className="pb-2 text-[0.8125rem] text-muted-strong">Ignored when a preset date range is selected.</p>
          </div>
        </details>
        {q.actor && <input type="hidden" name="actor" value={q.actor} />}
        <noscript>
          <button type="submit" className="btn mt-3">Apply filters</button>
        </noscript>
      </form>

      <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
        <p className="text-sm">
          <span className="mono">{plural(total, "incident")}</span>
          {active.length > 0 && (
            <span className="text-muted-strong">
              {", filtered by "}{active.map((a, i) => (
                <span key={a.key}>
                  {i > 0 && ", "}
                  {a.label}{" "}
                  <Link href={href({ ...params, [a.key]: "", page: "" })} className="link" aria-label={`Remove filter ${a.label}`}>×</Link>
                </span>
              ))}
            </span>
          )}
        </p>
        {active.length > 0 && (
          <Link href="/database" className="label text-muted-strong">Clear all filters</Link>
        )}
      </div>

      <div className="mt-4">
        {rows.length > 0 ? (
          <IncidentTable rows={rows} caption="Incidents matching your search" showAffected />
        ) : (
          <EmptyState title={index.length === 0 ? "No incidents have been published yet." : "No incidents match this search."}>
            {index.length === 0
              ? "Records appear here once the daily pipeline publishes sourced incidents."
              : "Try a broader search or remove a filter. Only publicly reported incidents with at least one traceable source are listed."}
          </EmptyState>
        )}
      </div>
      <Pagination page={q.page} total={total} pageSize={PAGE_SIZE} basePath="/database" params={params} />
      <p className="mt-10 max-w-2xl text-[0.8125rem] leading-relaxed text-muted">
        The database covers publicly reported incidents only. Absence from this list does not mean an organisation has not been attacked.
        Looking for software vulnerabilities and security advisories? They are kept separately in{" "}
        <Link href="/advisories" className="link">Vulnerabilities &amp; advisories</Link>.
      </p>
    </div>
  );
}

function Header({ total }: { total?: number }) {
  return (
    <header>
      <h1 className="text-headline font-bold">The database</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-strong">
        {total !== undefined ? `${formatNumber(total)} publicly reported cyberattacks` : "Publicly reported cyberattacks"}, each linked to the
        reporting it came from. Search by organisation, country, industry, threat actor or attack type.
      </p>
      <p className="mt-2 text-sm text-muted">
        Or browse by <Link href="/countries">country</Link>, <Link href="/attacks">attack type</Link> or{" "}
        <Link href="/industries">industry</Link>.
      </p>
    </header>
  );
}

function Select({
  name,
  label,
  value,
  options,
  active,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  active?: boolean;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="label text-muted-strong">{label}</span>
      <select name={name} defaultValue={value} className="field w-full" data-active={active ?? value !== ""}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

function toParams(q: IncidentQuery): Record<string, string> {
  return {
    q: q.q, country: q.country, industry: q.industry, category: q.category, verification: q.verification, severity: q.severity,
    actor: q.actor, range: q.range, from: q.range ? "" : q.from, to: q.range ? "" : q.to, sort: q.sort === "recent" ? "" : q.sort,
  };
}

function href(params: Record<string, string>) {
  const sp = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const s = sp.toString();
  return s ? `/database?${s}` : "/database";
}

function activeFilters(q: IncidentQuery) {
  const out: { key: string; label: string }[] = [];
  if (q.q) out.push({ key: "q", label: `“${q.q}”` });
  if (q.range) out.push({ key: "range", label: `last ${RANGES.find((r) => r.key === q.range)?.label}` });
  if (!q.range && q.from) out.push({ key: "from", label: `from ${q.from}` });
  if (!q.range && q.to) out.push({ key: "to", label: `to ${q.to}` });
  if (q.country) out.push({ key: "country", label: countryName(q.country) ?? q.country });
  if (q.industry) out.push({ key: "industry", label: industryName(q.industry) ?? q.industry });
  if (q.category) out.push({ key: "category", label: CATEGORY_LABEL[q.category as keyof typeof CATEGORY_LABEL] ?? q.category });
  if (q.verification) out.push({ key: "verification", label: VERIFICATION_LABEL[q.verification as keyof typeof VERIFICATION_LABEL] ?? q.verification });
  if (q.severity) out.push({ key: "severity", label: `${q.severity} severity` });
  if (q.actor) out.push({ key: "actor", label: `threat actor ${q.actor}` });
  return out;
}
