import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/StaticPage";
import { CATEGORIES, VERIFICATION } from "@/lib/taxonomy";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How Cyberattacks.fyi collects, classifies, verifies and deduplicates publicly reported cyberattacks.",
  alternates: { canonical: "/methodology" },
};

export default function MethodologyPage() {
  return (
    <StaticPage title="Methodology" lead="How a news report becomes a record — and what keeps the record honest.">
      <h2>1. Collection</h2>
      <p>
        Once every 24 hours the pipeline fetches new items from the <Link href="/sources">source registry</Link>: official advisories (such as
        CISA and NIST&rsquo;s National Vulnerability Database) and RSS feeds from established security publications. It uses published APIs
        and feeds rather than scraping. For each item it keeps the headline, link and publication date, plus the text the feed provides until
        the item has been processed; that text is then deleted. Full articles are never republished. If one source fails, the others continue;
        failures are logged and retried the next day.
      </p>
      <h2>2. Classification</h2>
      <p>Each report is classified as exactly one of:</p>
      <ul>
        <li><strong>Confirmed attack</strong> &mdash; confirmed by the affected organisation, a regulator or law enforcement.</li>
        <li><strong>Reported attack</strong> &mdash; credibly reported by journalists or researchers, not yet confirmed by the victim.</li>
        <li><strong>Alleged attack</strong> &mdash; only claimed, for example by a ransomware group, and not independently verified.</li>
        <li><strong>Vulnerability</strong> or <strong>advisory</strong> &mdash; a security flaw or official warning without a named victim.</li>
        <li><strong>Potential threat</strong> &mdash; campaigns or malware research without a named victim.</li>
        <li><strong>Non-malicious incident</strong> &mdash; outages, misconfigurations or accidental exposures.</li>
        <li><strong>Not relevant</strong> &mdash; everything else.</li>
      </ul>
      <p>
        Only the three attack classes can become incidents. Vulnerabilities and advisories go to a <Link href="/advisories">separate section</Link>{" "}
        and are never counted as attacks. An attack must name the victim organisation; &ldquo;a US hospital&rdquo; is not enough.
      </p>
      <h2>3. Extraction</h2>
      <p>
        A language model (Anthropic&rsquo;s Claude) reads each relevant report and extracts structured fields: organisation, country, industry,
        attack category, dates, threat actor, people affected, financial impact, data types involved, severity and status. For security
        engineers it also records how the attackers got in, the vulnerabilities and products involved, what the attackers did, the root cause
        and the organisation&rsquo;s response. Where a feed carries only a teaser, the article page itself is read. The rules are strict:
      </p>
      <ul>
        <li>Only facts stated in the report are recorded. Anything else is &ldquo;Not disclosed&rdquo;.</li>
        <li>The attack date is recorded only when the report states it, and never confused with the publication date.</li>
        <li>A threat actor is named only with a stated basis &mdash; claimed by the group, attributed by authorities, researchers or the victim. Speculation does not count.</li>
        <li>A root cause is recorded only when the organisation, investigators or the reporting state it; it is never inferred from the type of attack. Responses are what was done or announced, not advice.</li>
        <li>Affected counts are people, not records or gigabytes. Financial figures are recorded only when stated in US dollars, never converted or estimated.</li>
        <li>Personal data, credentials and leaked samples are never stored.</li>
      </ul>
      <p>Every extracted record is then validated again in code: future dates, unnamed victims and attributions without a basis are rejected.</p>
      <h2>4. Categories</h2>
      <ul>
        {CATEGORIES.map((c) => (
          <li key={c.value}>
            <strong>{c.label}</strong> &mdash; {c.description}
          </li>
        ))}
      </ul>
      <h2>5. Severity</h2>
      <ul>
        <li><strong>Critical</strong> &mdash; disruption of critical infrastructure or essential national services, national-level government compromise, or 10 million or more people affected.</li>
        <li><strong>High</strong> &mdash; major operational disruption, sensitive data of many people, or 100,000 or more affected.</li>
        <li><strong>Medium</strong> &mdash; confirmed compromise with limited disruption, or fewer than 100,000 affected.</li>
        <li><strong>Low</strong> &mdash; minor or short-lived impact, such as a brief DDoS or a defacement.</li>
        <li><strong>Not assessed</strong> &mdash; not enough information.</li>
      </ul>
      <h2>6. Deduplication</h2>
      <p>
        The same attack is often reported many times. Each new report is compared with the incidents recorded over the previous four months.
        When it describes an incident already on record, the two are merged: the new source is added and any newly disclosed facts fill gaps,
        without overwriting what is already known. A new record for an organisation that already has an incident within 45 days, but was not
        matched to it, is held for an editor as a possible duplicate. Two separate attacks on the same organisation are kept as two incidents
        &mdash; sharing a name is never enough to merge.
      </p>
      <h2>7. Verification and publication</h2>
      <ul>
        {VERIFICATION.map((v) => (
          <li key={v.value}>
            <strong>{v.label}</strong> &mdash; {v.description}
          </li>
        ))}
      </ul>
      <p>
        An incident is published automatically only when it comes from a source rated highly reliable, the extraction is confident, it is not
        merely alleged, and it is not a possible duplicate. Everything else enters a review queue, where an editor approves, corrects, merges or
        rejects it. No incident is published without at least one traceable source, and verification can be upgraded as new reporting
        arrives.
      </p>
      <h2>8. Limitations</h2>
      <p>
        Most attacks are never made public, and reporting is uneven across countries, sectors and languages. Counts here describe what was
        reported and documented, not how often attacks happen. Automated extraction can make mistakes; if you spot one, please{" "}
        <Link href="/contact">get in touch</Link>.
      </p>
    </StaticPage>
  );
}
