import { NewsletterSignup } from "@/components/NewsletterSignup";
import type { Metadata } from "next";
import { social } from "@/lib/seo";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { IncidentTable } from "@/components/IncidentTable";
import { NotConfigured } from "@/components/NotConfigured";
import { CategoryTag, SeverityTag, StatusTag, Tag } from "@/components/Tag";
import { categoryHref, countryHref, industryHref } from "@/lib/browse";
import { DEMO_MODE, isConfigured, plumCyberUrl, SITE_NAME, SITE_URL } from "@/lib/config";
import { coverFor } from "@/lib/cover";
import { hasRequestForm } from "@/lib/slack";
import { getIncident, getIncidentRevisions, getIncidentSources, getRelatedIncidents, publicIdFromSlug } from "@/lib/data";
import { formatDate, formatDateTime, formatNumber, formatUsd, NOT_DISCLOSED } from "@/lib/format";
import {
  ATTRIBUTION_LABEL,
  CATEGORY_LABEL,
  INCIDENT_STATUS_LABEL,
  INITIAL_ACCESS_LABEL,
  ORGANISATION_TYPE_LABEL,
  SEVERITY_LABEL,
  VERIFICATION,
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
    ...social(title, description, `/incidents/${incident.slug}`, { type: "article", image: false, extra: { modifiedTime: incident.updated_at } }),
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
    <article className="container-page pt-6 sm:pt-8">
      {!DEMO_MODE && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      )}
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href="/database" className="no-underline hover:underline">The database</Link>
        {i.country_code && (
          <>
            <span aria-hidden="true" className="px-1.5">/</span>
            <Link href={countryHref(i.country_code)} className="no-underline hover:underline">{i.country_name}</Link>
          </>
        )}
        <span aria-hidden="true" className="px-1.5">/</span>
        <span aria-current="page" className="mono">{i.public_id}</span>
      </nav>

      <header className="mt-5">
        <p className="flex flex-wrap items-center gap-1.5">
          {DEMO_MODE && <Tag tone={{ bg: "#FDEBEC", fg: "#9F2F2D" }}>Fictional demo record</Tag>}
          <CategoryTag category={i.category} href={categoryHref(i.category)} />
          <StatusTag status={i.verification_status} />
          {i.severity !== "unknown" && <Tag tone={{ bg: "#F1F1EF", fg: "#55534E" }}>{SEVERITY_LABEL[i.severity]} severity</Tag>}
        </p>
        <h1 className="mt-3 max-w-5xl text-headline font-bold">{i.organisation_name}</h1>
        <p className="mt-2 text-lg text-muted-strong">
          {i.country_code ? <Link href={countryHref(i.country_code)}>{i.country_name}</Link> : "Country not disclosed"}
          {", "}
          {i.industry_slug && industry ? <Link href={industryHref(i.industry_slug)}>{industry}</Link> : (industry ?? "Industry not disclosed")}
        </p>
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-4">
          <KeyDate label="Date of attack" value={i.attack_date ? formatDate(i.attack_date, i.attack_date_precision) : NOT_DISCLOSED} muted={!i.attack_date} />
          <KeyDate label="Date reported" value={formatDate(i.reported_date)} />
          <KeyDate label="Affected individuals" value={i.affected_count !== null ? formatNumber(i.affected_count) : NOT_DISCLOSED} muted={i.affected_count === null} />
          <KeyDate label="Sources" value={String(i.source_count)} />
        </dl>
      </header>

      <div className="mt-8 grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {i.verification_status !== "confirmed" && (
            <p className="mb-8 rounded-md bg-mark px-4 py-3 text-[0.9375rem]">
              <strong className="font-medium">{verification.label}.</strong> {verification.description}
              {i.verification_status === "alleged" && " The details below describe the claim, not established facts."}
            </p>
          )}
          <h2 className="text-xl font-semibold">What happened</h2>
          <p className="mt-2 text-lg leading-relaxed sm:text-xl">{i.description}</p>

          <Technical incident={i} />

          <h2 className="mt-10 text-xl font-semibold">Known impact</h2>
          <ImpactText incident={i} />

          <Cover incident={i} />

          <h2 className="mt-10 text-xl font-semibold">Attribution</h2>
          <p className="mt-2">
            {i.threat_actor_name ? (
              <>
                <Link href={`/database?actor=${encodeURIComponent(i.threat_actor_name)}`} className="link font-medium">{i.threat_actor_name}</Link>
                {": "}
                {i.attribution_basis ? ATTRIBUTION_LABEL[i.attribution_basis].toLowerCase() : "basis not stated"}.
                {i.attribution_basis === "claimed_by_actor" && " A claim by a criminal group is not independent confirmation."}
              </>
            ) : (
              <span className="text-muted-strong">Not attributed. Cyberattacks.fyi only names a threat actor when the attribution is publicly reported.</span>
            )}
          </p>

          <Sources sources={sources} />
        </div>

        <aside className="lg:col-span-4 lg:col-start-9">
          <h2 className="label pb-2 text-muted">Record</h2>
          <dl className="border-t border-rule pt-1.5 text-sm">
            <Fact label="Record ID" mono>{i.public_id}</Fact>
            <Fact label="Organisation">{i.organisation_name}</Fact>
            <Fact label="Organisation type">{ORGANISATION_TYPE_LABEL[i.organisation_type]}</Fact>
            <Fact label="Country">{i.country_code ? <Link href={countryHref(i.country_code)} className="link">{i.country_name}</Link> : null}</Fact>
            <Fact optional label="City">{i.city}</Fact>
            <Fact label="Industry">{i.industry_slug ? <Link href={industryHref(i.industry_slug)} className="link">{industry}</Link> : null}</Fact>
            <Fact label="Attack type"><CategoryTag category={i.category} href={categoryHref(i.category)} /></Fact>
            {i.secondary_categories?.length ? (
              <Fact label="Also involves">
                <span className="flex flex-wrap gap-1">
                  {i.secondary_categories.map((c) => <CategoryTag key={c} category={c} href={categoryHref(c)} />)}
                </span>
              </Fact>
            ) : null}
            <Fact optional label="Date of attack" mono>{i.attack_date ? formatDate(i.attack_date, i.attack_date_precision) : null}</Fact>
            <Fact label="Date reported" mono>{formatDate(i.reported_date)}</Fact>
            <Fact optional label="Incident status">{i.incident_status !== "unknown" ? INCIDENT_STATUS_LABEL[i.incident_status] : null}</Fact>
            <Fact label="Severity">{i.severity !== "unknown" ? <SeverityTag severity={i.severity} /> : null}</Fact>
            <Fact label="Verification"><StatusTag status={i.verification_status} /></Fact>
            <Fact optional label="Threat actor">{i.threat_actor_name}</Fact>
            <Fact optional label="Affected individuals" mono>{i.affected_count !== null ? formatNumber(i.affected_count) : null}</Fact>
            <Fact optional label="Financial impact" mono>{i.financial_impact_usd !== null ? formatUsd(i.financial_impact_usd) : null}</Fact>
            <Fact optional label="Data compromised">{i.data_compromised?.length ? i.data_compromised.join(", ") : null}</Fact>
            <Fact optional label="Initial access">{i.technical?.initial_access ? INITIAL_ACCESS_LABEL[i.technical.initial_access] : null}</Fact>
            <Fact optional label="Exploited CVEs" mono>
              {i.technical?.exploited_cves.length ? <CveLinks cves={i.technical.exploited_cves} /> : null}
            </Fact>
            <Fact optional label="Technology involved">{i.technical?.affected_technology.length ? i.technical.affected_technology.join(", ") : null}</Fact>
            <Fact optional label="Date detected" mono>{i.technical?.discovered_date ? formatDate(i.technical.discovered_date) : null}</Fact>
            <Fact label="Last updated" mono>{formatDateTime(i.updated_at)}</Fact>
          </dl>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-3 text-sm text-muted-strong">
            <Link href="/methodology">How records are verified</Link>
            {hasRequestForm && <Link href={`/contact?type=correction&record=${i.public_id}#request`}>Suggest a correction</Link>}
          </p>
        </aside>
      </div>

      {revisions.length > 0 && <History revisions={revisions} />}

      <NewsletterSignup variant="band" className="mt-12" />

      {related.sameOrg.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-semibold">Other incidents involving {i.organisation_name}</h2>
          <div className="mt-3"><IncidentTable rows={related.sameOrg} caption={`Other incidents involving ${i.organisation_name}`} /></div>
        </section>
      )}
      {related.sameActor.length > 0 && i.threat_actor_name && (
        <section className="mt-10">
          <h2 className="text-xl font-semibold">Other incidents attributed to {i.threat_actor_name}</h2>
          <div className="mt-3"><IncidentTable rows={related.sameActor} caption={`Other incidents attributed to ${i.threat_actor_name}`} /></div>
        </section>
      )}
    </article>
  );
}

function KeyDate({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="bg-paper px-3.5 py-3">
      <dt className="label text-muted">{label}</dt>
      <dd className={`mono mt-0.5 text-lg font-semibold ${muted ? "font-normal text-muted" : ""}`}>{value}</dd>
    </div>
  );
}

/**
 * One row of the Record panel. Core rows always show, with "Not disclosed" when empty. Optional rows
 * (facts that most reports leave out, such as costs or CVEs) show only when this record has them.
 */
function Fact({ label, children, mono = false, optional = false }: { label: string; children: React.ReactNode; mono?: boolean; optional?: boolean }) {
  const empty = children === null || children === undefined || children === "";
  if (empty && optional) return null;
  return (
    <div className="-mx-1.5 grid grid-cols-[9rem_1fr] gap-2 rounded px-1.5 py-1.5 hover:bg-surface">
      <dt className="text-muted">{label}</dt>
      <dd className={`min-w-0 break-words ${mono && !empty ? "mono" : ""} ${empty ? "text-muted" : ""}`}>{empty ? NOT_DISCLOSED : children}</dd>
    </div>
  );
}

/** Days between the start of the attack and its detection, when both are known to the day. */
function dwellDays(i: Incident): number | null {
  const found = i.technical?.discovered_date;
  if (!found || !i.attack_date || i.attack_date_precision !== "day") return null;
  const days = Math.round((Date.parse(`${found}T00:00:00Z`) - Date.parse(`${i.attack_date}T00:00:00Z`)) / 86_400_000);
  return days >= 0 ? days : null;
}

function CveLinks({ cves }: { cves: string[] }) {
  return (
    <>
      {cves.map((c, n) => (
        <span key={c}>
          {n > 0 && ", "}
          <Link href={`/advisories?q=${encodeURIComponent(c)}`} className="link">{c}</Link>
        </span>
      ))}
    </>
  );
}

/** How it happened, why, and the response: only what the sources state, with a plain note where they say nothing. */
function Technical({ incident: i }: { incident: Incident }) {
  const t = i.technical ?? null;
  const dwell = dwellDays(i);
  const tags: React.ReactNode[] = [];
  if (t?.initial_access) tags.push(<span key="a">Initial access: <span className="text-ink">{INITIAL_ACCESS_LABEL[t.initial_access]}</span></span>);
  if (t?.exploited_cves.length) tags.push(<span key="c" className="mono"><CveLinks cves={t.exploited_cves} /></span>);
  if (t?.affected_technology.length) tags.push(<span key="t">{t.affected_technology.join(", ")}</span>);
  const response = (t?.response ?? "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <>
      <h2 className="mt-10 text-xl font-semibold">How it happened</h2>
      {tags.length > 0 && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-strong">{tags}</p>}
      {t?.how_it_happened ? (
        <p className="mt-2">{t.how_it_happened}</p>
      ) : (
        <p className="mt-3 text-muted-strong">The sources do not describe how the attackers got in or what they did.</p>
      )}
      {(t?.discovered_date || dwell !== null) && (
        <p className="mt-3 text-sm text-muted-strong">
          Detected <span className="mono text-ink">{formatDate(t!.discovered_date)}</span>
          {dwell !== null && <>, {dwell === 0 ? "the day the attack began" : `${formatNumber(dwell)} day${dwell === 1 ? "" : "s"} after the attack began`}</>}.
        </p>
      )}

      <h2 className="mt-10 text-xl font-semibold">Why it happened</h2>
      {t?.root_cause ? (
        <p className="mt-2">{t.root_cause}</p>
      ) : (
        <p className="mt-3 text-muted-strong">Root cause not disclosed. Cyberattacks.fyi records a cause only when the organisation, investigators or the reporting state it.</p>
      )}

      <h2 className="mt-10 text-xl font-semibold">Response and remediation</h2>
      {response.length ? (
        <div className="mt-2 space-y-3">
          {response.map((p, n) => {
            const m = /^Update (\d{4}-\d{2}-\d{2}): ([\s\S]*)$/.exec(p);
            return m ? (
              <p key={n}><span className="mono text-[0.8125rem] text-muted-strong">Update {formatDate(m[1])}</span> {m[2]}</p>
            ) : (
              <p key={n}>{p}</p>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-muted-strong">No response measures have been reported.</p>
      )}
    </>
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
    <section className="mt-10">
      <h2 className="text-xl font-semibold">Sources</h2>
      <ol className="mt-2 border-t border-rule">
        {sources.map((s, n) => (
          <li key={s.source_item_id} className="grid grid-cols-[2rem_1fr] gap-2 border-b border-rule py-2">
            <span className="mono text-[0.875rem] text-muted">{n + 1}.</span>
            <div>
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link font-medium">
                {s.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <p className="mt-1 text-[0.8125rem] text-muted-strong">
                {s.publication}
                {s.published_at && <span className="mono">, {formatDate(s.published_at)}</span>}
                {s.role === "primary" && ", primary source"}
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
  how_it_happened: "how it happened", root_cause: "root cause", response: "response", initial_access: "initial access",
};

function History({ revisions }: { revisions: Revision[] }) {
  return (
    <section className="mt-12 max-w-3xl">
      <h2 className="text-xl font-semibold">Record history</h2>
      <ol className="mt-2 border-t border-rule">
        {revisions.map((r) => {
          const fields = [...new Set(Object.keys(r.changes ?? {}).filter((k) => FIELD_LABEL[k]).map((k) => FIELD_LABEL[k]))];
          return (
            <li key={String(r.id)} className="grid grid-cols-[8.5rem_1fr] gap-3 border-b border-rule py-2 text-sm">
              <span className="mono text-[0.8125rem] text-muted-strong">{formatDate(r.created_at)}</span>
              <span>
                {REVISION_LABEL[r.kind] ?? r.kind}
                {fields.length > 0 && <span className="text-muted-strong">: {fields.join(", ")}</span>}
                {r.source_url && (
                  <>
                    {" | "}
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

/** The sections of an Indian cyber policy that match this incident's facts, with the source document and a quote link. */
function Cover({ incident: i }: { incident: Incident }) {
  const { lines, watch } = coverFor(i);
  if (!lines.length) return null;
  return (
    <section className="mt-10 overflow-hidden rounded-md border border-rule" aria-labelledby="cover-title">
      <div className="border-b border-rule bg-surface px-4 py-3">
        <h2 id="cover-title" className="text-lg font-semibold">Where cyber insurance could have helped</h2>
        <p className="text-[0.875rem]">
          {i.verification_status === "alleged" ? "If the claim is true, these" : "These"} parts of a cyber insurance policy sold in India match what
          is known about this attack.
        </p>
      </div>
      <ul>
        {lines.map((l) => (
          <li key={l.section} className="grid gap-1 border-b border-rule px-4 py-3 sm:grid-cols-[7.5rem_1fr] sm:gap-3">
            <span className="self-start">
              <Tag tone={l.kind === "liability" ? { bg: "#FDEBEC", fg: "#9F2F2D" } : { bg: "#E7F3F8", fg: "#1F5A80" }}>
                {l.kind === "liability" ? "Liability" : "Own costs"}
              </Tag>
            </span>
            <div>
              <p className="font-medium">{l.section}</p>
              <p className="text-[0.9375rem]">{l.why}</p>
            </div>
          </li>
        ))}
      </ul>
      {watch.length > 0 && (
        <div className="border-b border-rule px-4 py-3 text-[0.875rem]">
          <p className="font-medium">Worth checking</p>
          <ul className="prose-editorial mt-1">
            {watch.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </div>
      )}
      <div className="px-4 py-3">
        <a href={plumCyberUrl("incident_cover")} className="btn btn-accent shrink-0">
          Get a cyber quote from Plum
        </a>
      </div>
    </section>
  );
}
