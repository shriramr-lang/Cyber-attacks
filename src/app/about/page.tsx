import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { StaticPage } from "@/components/StaticPage";
import { DEMO_MODE, isConfigured, plumCyberUrl, SITE_URL } from "@/lib/config";
import { getIndex } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "About: rising cyberattacks and cyber insurance",
  description:
    "Why cyberattacks are rising worldwide, why Plum built a free public record of them, and how Plum's cyber insurance for businesses in India covers data breaches, ransomware and the costs that follow.",
  path: "/about",
});

/*
 * Four paragraphs, each under a question heading, so search engines and AI answer engines can lift
 * a direct answer. The same text goes into the FAQ structured data below, so the two always match.
 * Figures: Check Point Research's 2026 Cyber Security Report (weekly attacks per organisation in
 * 2025); GDPR Article 83; DPDP Act penalty ceiling from the Government of India's DPDP Rules
 * backgrounder; Plum's offer from plumhq.com/business and plumhq.com/buy-cyber-insurance.
 */
/** What the site is: shown under the page title and used as the page's structured-data description. */
const WHAT_IT_IS =
  "Cyberattacks.fyi is a public, searchable record of cyberattacks and data breaches reported around the world. It is updated every day, and every attack is explained in plain words with a link to the reporting it came from.";

const WHY_IT_MATTERS = {
  q: "How fast are cyberattacks growing?",
  a: "In 2025, the average organisation faced 1,968 cyberattacks a week, 70% more than in 2023, according to Check Point Research. Payments, payroll, customer data and daily operations depend on software and the cloud, and attackers now use AI to make their scams more convincing, so one stolen password or one system left without updates can stop a business or expose its customers. Regulators are raising the stakes too. Europe’s GDPR allows fines of up to 4% of a company’s global turnover, and India’s Digital Personal Data Protection Act allows fines of up to ₹250 crore for failing to keep reasonable security safeguards.",
};

function whyPlum(stats: { total: number; india: number; breachPct: number } | null) {
  const record = stats
    ? ` So far the record holds ${formatNumber(stats.total)} attacks, ${formatNumber(stats.india)} of them in India, and ${stats.breachPct}% of them are data breaches.`
    : "";
  return {
    q: "Why does Plum run Cyberattacks.fyi?",
    a: `Plum works with Indian businesses on insurance every day, and we keep seeing the same thing: most companies learn what a cyberattack costs only after it happens. We built Cyberattacks.fyi so founders, finance teams and IT leads can see the risk first.${record} The record is free to use and will stay that way.`,
  };
}

const WHAT_PLUM_OFFERS = {
  q: "What does Plum’s cyber insurance cover?",
  a: "Plum is best known for employee health insurance and works with more than 1,000 companies in India. It also offers business insurance, including cyber insurance, directors and officers (D&O) liability, professional indemnity and commercial general liability. A Plum cyber insurance policy is built around the costs that follow an attack: data breaches, cyber extortion such as ransomware, claims from customers and partners, business lost while systems are down, and legal and PR costs. Plum brings plans from trusted insurers into one place, its experts help you choose the cover that fits, and its team supports your claim from the first call to closure.",
};

const CTA = {
  q: "How do I get cyber insurance for my business?",
  a: "Tell Plum about your business and an expert will get back to you with plans and prices that suit it.",
};

export default async function AboutPage() {
  const index = isConfigured ? await getIndex().catch(() => null) : null;
  const stats =
    index && index.length > 0
      ? {
          total: index.length,
          india: index.filter((e) => e.country === "IN").length,
          breachPct: Math.round((100 * index.filter((e) => e.category === "data_breach").length) / index.length),
        }
      : null;
  const WHY_PLUM = whyPlum(stats);
  const faqs = [WHY_IT_MATTERS, WHY_PLUM, WHAT_PLUM_OFFERS, CTA];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": `${SITE_URL}/about`,
        url: `${SITE_URL}/about`,
        name: "About Cyberattacks.fyi",
        description: WHAT_IT_IS,
        publisher: { "@id": "https://www.plumhq.com/#organization" },
      },
      {
        "@type": "Organization",
        "@id": "https://www.plumhq.com/#organization",
        name: "Plum",
        url: "https://www.plumhq.com",
        logo: `${SITE_URL}/plum-logo.png`,
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  return (
    <>
      {!DEMO_MODE && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      )}
      <StaticPage title="About Cyberattacks.fyi" lead={WHAT_IT_IS}>
        <h2>{WHY_IT_MATTERS.q}</h2>
        <p>{WHY_IT_MATTERS.a}</p>

        <h2>{WHY_PLUM.q}</h2>
        <p>{WHY_PLUM.a}</p>

        <h2>{WHAT_PLUM_OFFERS.q}</h2>
        <p>{WHAT_PLUM_OFFERS.a}</p>
      </StaticPage>

      <div className="container-page">
        <aside
          aria-labelledby="cta-title"
          className="mt-10 flex max-w-[42rem] flex-col gap-5 rounded-md border border-rule bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div>
            <Image src="/plum-logo.png" alt="Plum" width={305} height={96} className="h-6 w-auto" />
            <h2 id="cta-title" className="mt-3 text-lg font-bold">
              {CTA.q}
            </h2>
            <p className="mt-1 text-[0.9375rem] text-muted-strong">{CTA.a}</p>
          </div>
          <a href={plumCyberUrl("about_banner")} className="btn btn-accent shrink-0 self-start px-4 py-2 sm:self-center">
            Get a cyber quote
          </a>
        </aside>
        <p className="mt-6 max-w-[42rem] text-[0.8125rem] text-muted">
          Sources: Check Point Research, 2026 Cyber Security Report; the EU General Data Protection Regulation; India&rsquo;s Digital
          Personal Data Protection Rules, 2025. How the record is made: <Link href="/methodology">methodology</Link>.
        </p>
      </div>
    </>
  );
}
