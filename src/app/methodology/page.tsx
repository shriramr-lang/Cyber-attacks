import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { NotConfigured } from "@/components/NotConfigured";
import { SourceTable } from "@/components/SourceTable";
import { StaticPage } from "@/components/StaticPage";
import { isConfigured } from "@/lib/config";
import { getSiteStatus, getSources } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { CATEGORIES, VERIFICATION } from "@/lib/taxonomy";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "Methodology",
  description: "How Cyberattacks.fyi collects, classifies, verifies and deduplicates publicly reported cyberattacks, and every source it reads.",
  path: "/methodology",
});

export default async function MethodologyPage() {
  const [sources, status] = isConfigured ? await Promise.all([getSources(), getSiteStatus()]) : [null, null];
  return (
    <StaticPage title="Methodology" lead="How a news report becomes a record, and how the record is kept accurate.">
      <h2>1. Collection</h2>
      <p>
        Once every 24 hours the pipeline fetches new items from the <a href="#sources">sources listed below</a>: official advisories (such as
        CISA and NIST&rsquo;s National Vulnerability Database) and RSS feeds from established security publications. It reads published APIs
        and feeds, and reads the article page when a feed carries only a short teaser. For each item it keeps the headline, link and publication date, plus the text the feed provides until
        the item has been processed; that text is then deleted. Full articles are never republished. If one source fails, the others continue;
        failures are logged and retried the next day.
      </p>
      <h2 id="sources">2. Sources</h2>
      <p>
        Sources are read through their official feeds and APIs, within their terms of use. Cyberattacks.fyi stores structured facts and links
        to the original reporting; it does not republish articles. Reliability ratings decide whether incidents from a source can be
        published automatically or need an editor&rsquo;s review first.
      </p>
      {status?.last_refreshed_at && (
        <p className="mono text-sm text-muted-strong">Last successful refresh: {formatDateTime(status.last_refreshed_at)}</p>
      )}
      {sources ? <SourceTable sources={sources} headingLevel={3} /> : <NotConfigured what="sources" />}
      <h2>3. Classification</h2>
      <p>Each report is classified as exactly one of:</p>
      <ul>
        <li><strong>Confirmed attack</strong>: confirmed by the affected organisation, a regulator or law enforcement.</li>
        <li><strong>Reported attack</strong>: credibly reported by journalists or researchers, not yet confirmed by the victim.</li>
        <li><strong>Alleged attack</strong>: only claimed, for example by a ransomware group, and not independently verified.</li>
        <li><strong>Vulnerability</strong> or <strong>advisory</strong>: a security flaw or official warning without a named victim.</li>
        <li><strong>Potential threat</strong>: campaigns or malware research without a named victim.</li>
        <li><strong>Non-malicious incident</strong>: outages, misconfigurations or accidental exposures.</li>
        <li><strong>Not relevant</strong>: everything else.</li>
      </ul>
      <p>
        Only the three attack classes can become incidents. Vulnerabilities and advisories go to a <Link href="/advisories">separate section</Link>{" "}
        and are never counted as attacks. An attack must name the victim organisation; &ldquo;a US hospital&rdquo; is not enough.
      </p>
      <h2>4. Extraction</h2>
      <p>
        A language model (Anthropic&rsquo;s Claude) reads each relevant report and extracts structured fields: organisation, country, industry,
        attack category, dates, threat actor, people affected, financial impact, data types involved, severity and status. For security
        engineers it also records how the attackers got in, the vulnerabilities and products involved, what the attackers did, the root cause
        and the organisation&rsquo;s response. Where a feed carries only a teaser, the article page itself is read. The rules are strict:
      </p>
      <ul>
        <li>Only facts stated in the report are recorded. Nothing is estimated, and facts that were not disclosed are left off the record.</li>
        <li>The attack date is recorded only when the report states it, and never confused with the publication date.</li>
        <li>A threat actor is named only with a stated basis: the group claimed the attack, or authorities, researchers or the victim attributed it. Speculation does not count.</li>
        <li>A root cause is recorded only when the organisation, investigators or the reporting state it; it is never inferred from the type of attack. A response records only what the organisation did or announced, and never advice.</li>
        <li>Affected counts are numbers of people. Counts of records or gigabytes are left out. Financial figures are recorded only when stated in US dollars, never converted or estimated.</li>
        <li>Personal data, credentials and leaked samples are never stored.</li>
      </ul>
      <p>Every extracted record is then validated again in code: future dates, unnamed victims and attributions without a basis are rejected.</p>
      <h2>5. Categories</h2>
      <ul>
        {CATEGORIES.map((c) => (
          <li key={c.value}>
            <strong>{c.label}</strong>: {c.description}
          </li>
        ))}
      </ul>
      <h2>6. Severity</h2>
      <ul>
        <li><strong>Critical</strong>: disruption of critical infrastructure or essential national services, national-level government compromise, or 10 million or more people affected.</li>
        <li><strong>High</strong>: major operational disruption, sensitive data of many people, or 100,000 or more affected.</li>
        <li><strong>Medium</strong>: confirmed compromise with limited disruption, or fewer than 100,000 affected.</li>
        <li><strong>Low</strong>: minor or short-lived impact, such as a brief DDoS or a defacement.</li>
        <li><strong>Not assessed</strong>: not enough information.</li>
      </ul>
      <h2>7. Deduplication</h2>
      <p>
        The same attack is often reported many times. Each new report is compared with the incidents recorded over the previous four months.
        When it describes an incident already on record, the two are merged: the new source is added and any newly disclosed facts fill gaps,
        without overwriting what is already known. A new record for an organisation that already has an incident within 45 days, but was not
        matched to it, is held for an editor as a possible duplicate. Two separate attacks on the same organisation are kept as two incidents.
        Sharing a name is never enough to merge them.
      </p>
      <h2>8. Verification and publication</h2>
      <ul>
        {VERIFICATION.map((v) => (
          <li key={v.value}>
            <strong>{v.label}</strong>: {v.description}
          </li>
        ))}
      </ul>
      <p>
        An incident is published automatically only when it comes from a source rated highly reliable, the extraction is confident, it is not
        merely alleged, and it is not a possible duplicate. Everything else enters a review queue, where an editor approves, corrects, merges or
        rejects it. No incident is published without at least one traceable source, and verification can be upgraded as new reporting
        arrives.
      </p>
      <h2>9. Limitations</h2>
      <p>
        Most attacks are never made public, and reporting is uneven across countries, sectors and languages. Counts here describe what was
        reported and documented. They do not measure how often attacks happen. Automated extraction can make mistakes; if you spot one, please{" "}
        <Link href="/contact">get in touch</Link>.
      </p>
    </StaticPage>
  );
}
