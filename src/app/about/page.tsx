import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { StaticPage } from "@/components/StaticPage";
import { plumCyberUrl } from "@/lib/config";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "Cyberattacks are on the rise. Cyberattacks.fyi is a free public record of reported attacks, with simple ways to stay informed and protected.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <StaticPage title="About" lead="A public record of cyberattacks, updated every day.">
        <h2>Cyberattacks are on the rise</h2>
        <p>
          More of our lives and work now happens online: bank accounts, payroll, patient records, customer lists. Attackers have followed. In
          2024, CERT-In, India&rsquo;s national agency for cyber security incidents, handled 20,41,360 incidents, up from 13,91,457 in 2022.
        </p>
        <p>
          Most attacks never make the news. The ones that do often start the same way: a stolen password, a system that was not updated, or
          an email that looked genuine.
        </p>
        <p className="text-sm text-muted">Source: CERT-In figures given to Parliament by the Government of India.</p>

        <h2>Why we keep this record</h2>
        <p>
          Knowing what is happening is the first step to being protected. Cyberattacks.fyi collects attacks that have been publicly reported
          around the world and explains each one in plain words, with a link to the reporting it came from. You can see who was hit, how it
          happened when that is known, and what it cost.
        </p>
        <ul>
          <li>
            Every record has at least one public source and is labelled <strong>confirmed</strong>, <strong>reported</strong> or{" "}
            <strong>alleged</strong>.
          </li>
          <li>Missing facts are shown as &ldquo;Not disclosed&rdquo;. Nothing is estimated.</li>
          <li>Attacks that were never made public are not in the record, and the site never publishes or links to leaked data.</li>
        </ul>
        <p>
          The <Link href="/methodology">methodology</Link> explains how records are made and lists every source. The{" "}
          <Link href="/briefing">daily briefing</Link> sums up the attacks reported each day.
        </p>

        <h2>Staying aware</h2>
        <p>A few habits stop many of the attacks in this record.</p>
        <ul>
          <li>Turn on two-step sign-in for email, banking and work accounts.</li>
          <li>Install updates for phones, laptops and software when they arrive.</li>
          <li>
            Be wary of urgent messages asking you to pay, sign in or share an OTP, even when they seem to come from someone you know.
          </li>
          <li>Use a different password for each account. A password manager makes this easy.</li>
          <li>Keep backups of important files somewhere separate, and check that they can be restored.</li>
        </ul>
        <p>
          If you are a victim of cyber fraud in India, call 1930 or report it at{" "}
          <a href="https://cybercrime.gov.in" rel="noopener noreferrer">
            cybercrime.gov.in
          </a>
          . Organisations must report certain cyber incidents to CERT-In within six hours of noticing them.
        </p>

        <h2>Protecting your business</h2>
        <p>
          Good habits lower the risk, but they cannot remove it. When an attack gets through, the costs arrive quickly: investigators to find
          out what happened, telling the customers affected, legal advice and income lost while systems are down. Cyber insurance is built to
          pay for costs like these.
        </p>
        <p>
          Cyberattacks.fyi is run by Plum. Plum is best known for health insurance and now offers cyber insurance, with the same claims
          support.
        </p>
      </StaticPage>

      <div className="container-page">
        <aside
          aria-label="Cyber insurance from Plum"
          className="mt-8 flex max-w-[42rem] flex-col gap-5 rounded-md border border-rule bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div>
            <Image src="/plum-logo.png" alt="Plum" width={305} height={96} className="h-6 w-auto" />
            <p className="mt-3 text-lg font-bold">Cyber insurance from Plum</p>
            <p className="mt-1 text-[0.9375rem] text-muted-strong">With claims support that shows up when something goes wrong.</p>
          </div>
          <a href={plumCyberUrl("about_banner")} className="btn btn-accent shrink-0 self-start px-4 py-2 sm:self-center">
            Get a cyber quote
          </a>
        </aside>
      </div>
    </>
  );
}
