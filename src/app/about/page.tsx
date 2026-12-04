import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/StaticPage";

export const metadata: Metadata = {
  title: "About",
  description: "Cyberattacks.fyi is an independent, public record of publicly reported cyberattacks around the world, updated daily.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <StaticPage title="About" lead="A public record of the internet's security incidents. Updated daily.">
      <p>
        Cyberattacks.fyi keeps a searchable record of cyberattacks that have been publicly reported around the world: ransomware that takes
        hospitals offline, breaches that expose millions of customers, attacks on councils, schools, banks and power companies. Every
        incident links back to the reporting it came from.
      </p>
      <p>
        It is built for curious people, not only security specialists. Open the <Link href="/">cyber cloud</Link>, follow the map, find a
        company you&rsquo;ve heard of, and read what happened in plain language.
      </p>
      <h2>What&rsquo;s in the database</h2>
      <ul>
        <li>Malicious attacks on named organisations that were publicly reported, with at least one traceable source.</li>
        <li>Each incident is labelled <strong>confirmed</strong>, <strong>reported</strong> or <strong>alleged</strong>, so claims are never presented as facts.</li>
        <li>The date of the attack is kept separate from the date it was made public.</li>
        <li>Missing information is shown as &ldquo;Not disclosed&rdquo; &mdash; nothing is estimated or filled in.</li>
      </ul>
      <h2>What&rsquo;s not in it</h2>
      <ul>
        <li>Attacks that were never made public. This is a record of <em>reported</em> incidents, not of every attack worldwide.</li>
        <li>Software vulnerabilities and security advisories. They are listed separately under <Link href="/advisories">Vulnerabilities &amp; advisories</Link>.</li>
        <li>Stolen data, personal information or credentials. Cyberattacks.fyi never publishes or links to leaked material.</li>
      </ul>
      <h2>How it works</h2>
      <p>
        Every day an automated pipeline reads official advisories, regulatory disclosures and reputable security publications, classifies
        each report, extracts the facts, merges reports about the same attack and publishes the result. Anything uncertain goes to a human
        review queue first. The <Link href="/methodology">methodology</Link> explains each step, and the <Link href="/sources">data sources</Link>{" "}
        page lists every source and its current status.
      </p>
      <p>
        <Link href="/briefing">The Daily Briefing</Link> summarises the most significant newly reported incidents each day.
      </p>
    </StaticPage>
  );
}
