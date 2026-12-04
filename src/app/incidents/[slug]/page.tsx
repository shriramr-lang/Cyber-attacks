import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { IncidentTable } from "@/components/IncidentTable";
import { NotConfigured } from "@/components/NotConfigured";
import { DEMO_MODE, isConfigured, SITE_NAME, SITE_URL } from "@/lib/config";
import { getIncident, getIncidentRevisions, getIncidentSources, getRelatedIncidents, publicIdFromSlug } from "@/lib/data";
import { formatDate, formatDateTime, formatNumber, formatUsd, NOT_DISCLOSED } from "@/lib/format";
import {
  ATTRIBUTION_LABEL,
  CATEGORY_LABEL,
  INCIDENT_STATUS_LABEL,
  ORGANISATION_TYPE_LABEL,
  SEVERITY_LABEL,
  VERIFICATION,
  VERIFICATION_LABEL,
  industryName,
} from "@/lib/taxonomy";
import type { Incident, Revision, SourceLink } from "@/lib/types";

export const revalidate = 300;
export async function generateStaticParams() {
  return []; // rendered on first request, then cached and revalidated
}

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  if (!isConfigured) return null;
  const publicId = publicIdFromSlug(slug);
  if (!publicId) notFound();
  const incident = await getIncident(publicId);
  if (!incident) notFound();
  if (incident.slug !== slug) permanentRedirect(`/incidents/${incident.slug}`);
  return incident;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const incident = await load(slug);
  if (!incident) return { title: "Incident" };
  const title = `${incident.organisation_name}: ${CATEGORY_LABEL[incident.category].toLowerCase()} (${incident.public_id})`;
  const description = incident.description.length > 200 ? `${incident.description.slice(0, 197)}…` : incident.description;
  return {
    title,
    description,
    alternates: { canonical: `/incidents/${incident.slug}` },
    openGraph: { type: "article", title, description, url: `/incidents/${incident.slug}`, modifiedTime: incident.updated_at },
  };
}

export default async function IncidentPage({ params }: Props) {
  const { slug } = await params;
  const incident = await load(slug);
  if (!incident) {
    return (
      <div className="container-page pt-14">
        <NotConfigured what="incident records" />
      </div>
    );
  }
  const [sources, revisions, related] = await Promise.all([
    getIncidentSources(incident.id),
    getIncidentRevisions(incident.id),
    getRelatedIncidents(incident),
  ]);
  const i = incident;
  const verification = VERIFICATION.find((v) => v.value === i.verification_status)!;
  const industry = i.industry_name ?? industryName(i.industry_slug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${i.organisation_name}: ${CATEGORY_LABEL[i.category]}`,
    description: i.description,
    datePublished: i.created_at,
    dateModified: i.updated_at,
    url: `${SITE_URL}/incidents/${i.slug}`,
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    about: { "@type": "Organization", name: i.organisation_name },
    citation: sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url, publisher: s.publication })),
  };

  return (
    <article className="container-page pt-10 sm:pt-14">
      {!DEMO_MODE && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      )}
      <nav aria-label="Breadcrumb" className="label text-muted-strong">
        <Link href="/database" className="hover:text-accent">The database</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{i.public_id}</span>
      </nav>

      <header className="mt-8 border-b border-ink pb-10">
        <p className="label flex flex-wrap gap-x-3 gap-y-1 text-muted-strong">
          {DEMO_MODE && (
            <>
              <span className="text-accent">Fictional demo record</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{CATEGORY_LABEL[i.category]}</span>
          <span aria-hidden="true">·</span>
          <span className={i.verification_status === "confirmed" ? "text-ink" : ""}>{VERIFICATION_LABEL[i.verification_status]}</span>
          {i.severity !== "unknown" && (
            <>
              <span aria-hidden="true">·</span>
              <span className={i.severity === "critical" ? "text-accent" : ""}>{SEVERITY_LABEL[i.severity]} severity</span>
            </>
          )}
        </p>
        <h1 className="mt-4 max-w-5xl text-headline font-medium">{i.organisation_name}</h1>
        <p className="mt-5 text-lg text-muted-strong">
          {[i.country_name ?? "Country not disclosed", industry ?? "Industry not disclosed"].join(" · ")}
        </p>
        <dl className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-4">
          <KeyDate label="Date of attack" value={i.attack_date ? formatDate(i.attack_date, i.attack_date_precision) : NOT_DISCLOSED} muted={!i.attack_date} />
          <KeyDate label="Date reported" value={formatDate(i.reported_date)} />
          <KeyDate label="Affected individuals" value={i.affected_count !== null ? formatNumber(i.affected_count) : NOT_DISCLOSED} muted={i.affected_count === null} />
          <KeyDate label="Sources" value={String(i.source_count)} />
        </dl>
      </header>

      <div className="mt-12 grid gap-14 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {i.verification_status !== "confirmed" && (
            <p className="mb-8 border-l-2 border-accent pl-4 text-[0.9375rem] leading-relaxed">
              <strong className="font-medium">{verification.label}.</strong> {verification.description}
              {i.verification_status === "alleged" && " The details below describe the claim, not established facts."}
            </p>
          )}
          <h2 className="label text-muted-strong">What happened</h2>
          <p className="mt-3 text-xl leading-relaxed sm:text-2xl sm:leading-snug">{i.description}</p>

          <h2 className="label mt-12 text-muted-strong">Known impact</h2>
          <ImpactText incident={i} />

          <h2 className="label mt-12 text-muted-strong">Attribution</h2>
          <p className="mt-3 leading-relaxed">
            {i.threat_actor_name ? (
              <>
                <Link href={`/database?actor=${encodeURIComponent(i.threat_actor_name)}`} className="link font-medium">{i.threat_actor_name}</Link>
                {" — "}
                {i.attribution_basis ? ATTRIBUTION_LABEL[i.attribution_basis] : "basis not stated"}.
                {i.attribution_basis === "claimed_by_actor" && " A claim by a criminal group is not independent confirmation."}
              </>
            ) : (
              <span className="text-muted-strong">Not attributed. Cyberattacks.fyi only names a threat actor when the attribution is publicly reported.</span>
            )}
          </p>

          <Sources sources={sources} />
        </div>

        <aside className="lg:col-span-4 lg:col-start-9">
          <h2 className="label text-muted-strong">Record</h2>
          <dl className="mt-3 border-t border-ink text-sm">
            <Fact label="Record ID" mono>{i.public_id}</Fact>
            <Fact label="Organisation">{i.organisation_name}</Fact>
            <Fact label="Organisation type">{ORGANISATION_TYPE_LABEL[i.organisation_type]}</Fact>
            <Fact label="Country">{i.country_code ? <Link href={`/database?country=${i.country_code}`} className="link">{i.country_name}</Link> : null}</Fact>
            <Fact label="City">{i.city}</Fact>
            <Fact label="Industry">{i.industry_slug ? <Link href={`/database?industry=${i.industry_slug}`} className="link">{industry}</Link> : null}</Fact>
            <Fact label="Attack category"><Link href={`/database?category=${i.category}`} className="link">{CATEGORY_LABEL[i.category]}</Link></Fact>
            {i.secondary_categories?.length ? <Fact label="Also involves">{i.secondary_categories.map((c) => CATEGORY_LABEL[c]).join(", ")}</Fact> : null}
            <Fact label="Date of attack" mono>{i.attack_date ? formatDate(i.attack_date, i.attack_date_precision) : null}</Fact>
            <Fact label="Date reported" mono>{formatDate(i.reported_date)}</Fact>
            <Fact label="Incident status">{i.incident_status !== "unknown" ? INCIDENT_STATUS_LABEL[i.incident_status] : null}</Fact>
            <Fact label="Severity">{i.severity !== "unknown" ? SEVERITY_LABEL[i.severity] : null}</Fact>
            <Fact label="Verification">{VERIFICATION_LABEL[i.verification_status]}</Fact>
            <Fact label="Threat actor">{i.threat_actor_name}</Fact>
            <Fact label="Affected individuals" mono>{i.affected_count !== null ? formatNumber(i.affected_count) : null}</Fact>
            <Fact label="Financial impact" mono>{i.financial_impact_usd !== null ? formatUsd(i.financial_impact_usd) : null}</Fact>
            <Fact label="Data compromised">{i.data_compromised?.length ? i.data_compromised.join(", ") : null}</Fact>
            <Fact label="Last updated" mono>{formatDateTime(i.updated_at)}</Fact>
          </dl>
          <Link href="/methodology" className="label mt-4 inline-block text-muted-strong hover:text-accent">How records are verified →</Link>
        </aside>
      </div>

      {revisions.length > 0 && <History revisions={revisions} />}

      {related.sameOrg.length > 0 && (
        <section className="mt-20">
          <h2 className="label border-t border-ink pt-4 text-muted-strong">Other incidents involving {i.organisation_name}</h2>
          <div className="mt-2"><IncidentTable rows={related.sameOrg} caption={`Other incidents involving ${i.organisation_name}`} /></div>
        </section>
      )}
      {related.sameActor.length > 0 && i.threat_actor_name && (
        <section className="mt-16">
          <h2 className="label border-t border-ink pt-4 text-muted-strong">Other incidents attributed to {i.threat_actor_name}</h2>
          <div className="mt-2"><IncidentTable rows={related.sameActor} caption={`Other incidents attributed to ${i.threat_actor_name}`} /></div>
        </section>
      )}
    </article>
  );
}

function KeyDate({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <dt className="label text-muted-strong">{label}</dt>
      <dd className={`mono mt-1 text-lg ${muted ? "text-muted-strong" : ""}`}>{value}</dd>
    </div>
  );
}

function Fact({ label, children, mono = false }: { label: string; children: React.ReactNode; mono?: boolean }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className="grid grid-cols-[9.5rem_1fr] gap-3 border-b border-rule py-2.5">
      <dt className="text-muted-strong">{label}</dt>
      <dd className={`${mono && !empty ? "mono" : ""} ${empty ? "text-muted-strong" : ""}`}>{empty ? NOT_DISCLOSED : children}</dd>
    </div>
  );
}

function ImpactText({ incident: i }: { incident: Incident }) {
  const parts: React.ReactNode[] = [];
  if (i.affected_count !== null) {
    parts.push(
      <li key="a">
        <span className="mono">{formatNumber(i.affected_count)}</span> individuals affected{i.affected_count_note ? ` (${i.affected_count_note})` : ""}.
      </li>,
    );
  }
  if (i.financial_impact_usd !== null) {
    parts.push(
      <li key="f">
        Reported financial impact of <span className="mono">{formatUsd(i.financial_impact_usd)}</span>
        {i.financial_impact_note ? ` (${i.financial_impact_note})` : ""}.
      </li>,
    );
  }
  if (i.data_compromised?.length) parts.push(<li key="d">Data involved: {i.data_compromised.join(", ")}.</li>);
  if (i.incident_status !== "unknown") parts.push(<li key="s">Status: {INCIDENT_STATUS_LABEL[i.incident_status].toLowerCase()}.</li>);
  if (!parts.length) return <p className="mt-3 text-muted-strong">Not disclosed. No figures on people affected, data involved or costs have been published.</p>;
  return <ul className="prose-editorial mt-3 leading-relaxed">{parts}</ul>;
}

function Sources({ sources }: { sources: SourceLink[] }) {
  return (
    <section className="mt-12">
      <h2 className="label text-muted-strong">Sources</h2>
      <ol className="mt-3 border-t border-ink">
        {sources.map((s, n) => (
          <li key={s.source_item_id} className="grid grid-cols-[2rem_1fr] gap-2 border-b border-rule py-4">
            <span className="mono text-[0.8125rem] text-muted-strong">{String(n + 1).padStart(2, "0")}</span>
            <div>
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link font-medium">
                {s.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <p className="mt-1 text-[0.8125rem] text-muted-strong">
                {s.publication}
                {s.published_at && <span className="mono"> · {formatDate(s.published_at)}</span>}
                {s.role === "primary" && " · primary source"}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[0.8125rem] text-muted-strong">
        Cyberattacks.fyi stores structured facts and links to the original reporting; it does not republish articles.
      </p>
    </section>
  );
}

const REVISION_LABEL: Record<string, string> = {
  created: "Record created",
  source_added: "Additional source added",
  fields_updated: "Details updated from new reporting",
  merged: "Duplicate record merged",
  published: "Published",
  verified: "Checked against its sources by an editor",
  edited: "Corrected by an editor",
};
const FIELD_LABEL: Record<string, string> = {
  attack_date: "attack date", threat_actor: "threat actor", affected_count: "affected individuals", financial_impact_usd: "financial impact",
  data_compromised: "data compromised", severity: "severity", verification_status: "verification", incident_status: "status",
  country_code: "country", industry_slug: "industry", city: "city", secondary_categories: "categories", description: "description",
  category: "category", organisation_id: "organisation", organisation: "organisation name", organisation_type: "organisation type",
  attribution_basis: "attribution", reported_date: "date reported", attack_date_precision: "attack date",
  affected_count_note: "affected individuals", financial_impact_note: "financial impact",
};

function History({ revisions }: { revisions: Revision[] }) {
  return (
    <section className="mt-20 max-w-3xl">
      <h2 className="label border-t border-ink pt-4 text-muted-strong">Record history</h2>
      <ol className="mt-2">
        {revisions.map((r) => {
          const fields = [...new Set(Object.keys(r.changes ?? {}).filter((k) => FIELD_LABEL[k]).map((k) => FIELD_LABEL[k]))];
          return (
            <li key={String(r.id)} className="grid grid-cols-[8.5rem_1fr] gap-3 border-b border-rule py-3 text-sm">
              <span className="mono text-[0.8125rem] text-muted-strong">{formatDate(r.created_at)}</span>
              <span>
                {REVISION_LABEL[r.kind] ?? r.kind}
                {fields.length > 0 && <span className="text-muted-strong"> — {fields.join(", ")}</span>}
                {r.source_url && (
                  <>
                    {" · "}
                    <a href={r.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link text-muted-strong">
                      {r.source_title ?? "source"}
                    </a>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
