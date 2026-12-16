import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Fraunces, Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { isConfigured, plumCyberUrl } from "@/lib/config";
import { getIndex, getSiteStatus } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import styles from "./about.module.css";

export const revalidate = 300;

const serif = Fraunces({ subsets: ["latin"], axes: ["SOFT", "opsz"], variable: "--font-plum-serif" });
const sans = Inter({ subsets: ["latin"], variable: "--font-plum-sans" });

export const metadata: Metadata = pageMetadata({
  title: "Why we built this",
  description: "Cyberattacks.fyi is a free, public record of reported cyberattacks, run by Plum. Plum is best known for health insurance and now offers cyber insurance with the same claims support.",
  path: "/about",
});

const COVER = [
  { title: "Finding out what happened", body: "Forensic investigators work out how the attackers got in, what they touched and whether they are still inside." },
  { title: "Telling the people affected", body: "Notifying customers and employees whose data was exposed, and setting up the help they will ask for." },
  { title: "Legal and regulatory costs", body: "Lawyers for claims from customers or partners, and for questions from regulators after a breach." },
  { title: "Lost business", body: "Income lost while systems are down after an attack, and the cost of getting them running again." },
];

function QuoteButton({ placement, tone = "solid" }: { placement: string; tone?: "solid" | "light" }) {
  return (
    <a href={plumCyberUrl(placement)} className={`${styles.cta} ${tone === "light" ? styles.ctaLight : ""}`}>
      Get a cyber quote
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M5 13 13 5M6.5 5H13v6.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

function Plum({ height = 30 }: { height?: number }) {
  return (
    <Image src="/plum-logo.png" alt="Plum" width={305} height={96} style={{ height, width: "auto" }} className="inline-block align-[-0.12em]" />
  );
}

export default async function AboutPage() {
  const [status, index] = isConfigured ? await Promise.all([getSiteStatus(), getIndex()]) : [null, null];
  const total = status?.total_incidents ?? null;
  const india = index ? index.filter((e) => e.country === "IN").length : null;
  const month = status?.incidents_this_month ?? null;

  return (
    <div className={`${serif.variable} ${sans.variable} ${styles.page}`}>
      {/* 1. Hero */}
      <section className={styles.wrap}>
        <div className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>Why we built Cyberattacks.fyi</p>
            <h1 className={styles.display}>
              Best known for health.
              <br />
              <span className={styles.displayAccent}>Just as good at cyber.</span>
            </h1>
            <p className={styles.lead}>
              <mark className={styles.mark}>Cyber insurance</mark> from <Plum height={26} />, with claims support that shows up when
              something goes wrong.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <QuoteButton placement="about_hero" />
              <Link href="/" className={styles.quiet}>
                See the attacks first
              </Link>
            </div>
          </div>

          <a href={plumCyberUrl("about_stats")} className={styles.arch} aria-label="Get a cyber quote from Plum">
            <div className={styles.archGlow} aria-hidden="true" />
            <div className={styles.archBody}>
              <p className={styles.archNumber}>{total !== null ? formatNumber(total) : "Every day"}</p>
              <p className={styles.archLabel}>{total !== null ? "cyberattacks on the record so far" : "new attacks are reported"}</p>
              <div className={styles.archRow}>
                {india !== null && (
                  <div>
                    <p className={styles.archSmallNumber}>{formatNumber(india)}</p>
                    <p className={styles.archSmallLabel}>in India</p>
                  </div>
                )}
                {month !== null && (
                  <div>
                    <p className={styles.archSmallNumber}>{formatNumber(month)}</p>
                    <p className={styles.archSmallLabel}>reported this month</p>
                  </div>
                )}
              </div>
              <p className={styles.archFoot}>Only the ones that were made public.</p>
            </div>
          </a>
        </div>
      </section>

      {/* 2. Why */}
      <section className={styles.wrap}>
        <div className={styles.why}>
          <h2 className={styles.h2}>Most companies learn what an attack costs after it happens.</h2>
          <div className={styles.whyText}>
            <p>
              We built this record so that founders and finance teams can see the risk before it reaches them. Every circle on the home page
              is a real, publicly reported attack on a named organisation, with a link to the reporting it came from.
            </p>
            <p>
              Plum runs it because we sell cyber insurance, and we think a policy is easier to judge when you have seen what it is for. The
              record is free to use and will stay that way.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Funding */}
      <section className={styles.wrap}>
        <div className={styles.funding}>
          <div className={styles.fundingCopy}>
            <h2 className={styles.h2}>The more funding you raise, the more attackers notice.</h2>
            <p className={styles.body}>
              A funding announcement tells the world you have money, new hires and systems that are still being set up. That is a good time to
              have cover in place.
            </p>
            <p className={styles.bodyStrong}>
              <mark className={styles.mark}>Cyber insurance</mark> for funded startups, from <Plum height={22} />.
            </p>
            <div className="mt-6">
              <QuoteButton placement="about_funding" />
            </div>
          </div>
          <div className={styles.browser} aria-hidden="true">
            <div className={styles.browserBar}>
              <span />
              <span />
              <span />
            </div>
            <div className={styles.browserBody}>
              <p className={styles.browserTag}>Funding</p>
              <p className={styles.browserHeadline}>
                We&rsquo;ve raised <span className={styles.browserAmount}>₹120 crore</span>
              </p>
              <div className={styles.browserLines}>
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. What a policy pays for */}
      <section className={styles.wrap}>
        <h2 className={`${styles.h2} max-w-2xl`}>What a cyber policy is there for</h2>
        <p className={`${styles.body} max-w-2xl`}>
          Cover depends on the policy you choose. These are the costs a cyber policy is usually built around, and the ones that show up again
          and again in the records on this site.
        </p>
        <ul className={styles.cover}>
          {COVER.map((c) => (
            <li key={c.title}>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8">
          <QuoteButton placement="about_cover" />
        </div>
      </section>

      {/* 5. Claims */}
      <section className={styles.wrap}>
        <a href={plumCyberUrl("about_claims")} className={styles.claims}>
          <div className={styles.claimsGlow} aria-hidden="true" />
          <div className={styles.claimsBody}>
            <p className={styles.claimsTop}>
              The claims experience you know from <span className={styles.claimsPlum}>plum</span>
            </p>
            <p className={styles.claimsBottom}>Now on your cyber policy.</p>
            <span className={`${styles.cta} ${styles.ctaLight} mt-8`}>
              Get a cyber quote
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M5 13 13 5M6.5 5H13v6.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        </a>
      </section>

      {/* 6. About the record */}
      <section className={styles.wrap}>
        <div className={styles.record}>
          <h2 className={styles.h3}>About the record</h2>
          <div className={styles.recordGrid}>
            <div>
              <h3>What is in it</h3>
              <p>
                Malicious attacks on named organisations that were publicly reported, each with at least one source. Every record is labelled
                confirmed, reported or alleged. Missing facts are shown as &ldquo;Not disclosed&rdquo;, never estimated.
              </p>
            </div>
            <div>
              <h3>What is not</h3>
              <p>
                Attacks that were never made public, software vulnerabilities (they are under{" "}
                <Link href="/advisories">Vulnerabilities &amp; advisories</Link>) and leaked data, which the site never publishes or links to.
              </p>
            </div>
            <div>
              <h3>How it is made</h3>
              <p>
                Every day a pipeline reads official advisories, regulatory filings and security publications, extracts the facts and publishes
                them. Anything uncertain goes to an editor first. See the <Link href="/methodology">methodology</Link> and the{" "}
                <Link href="/methodology#sources">sources</Link>.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
