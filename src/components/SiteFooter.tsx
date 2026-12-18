import Image from "next/image";
import Link from "next/link";
import { SITE_NAME } from "@/lib/config";
import { NewsletterSignup } from "./NewsletterSignup";

const LINKS = [
  { href: "/about", label: "About Cyberattacks.fyi" },
  { href: "/methodology#sources", label: "Data sources" },
  { href: "/methodology", label: "Methodology" },
  { href: "/contact", label: "Contact" },
  { href: "/disclaimer", label: "Disclaimer" },
];
const PLUM_URL = "https://plumhq.com/?utm_source=cyberattacks.fyi&utm_medium=referral&utm_campaign=footer_credit";
const CREDIT = "Cyberattacks.fyi is cautiously run by";

const MORE = [
  { href: "/briefing", label: "The daily briefing" },
  { href: "/advisories", label: "Vulnerabilities & advisories" },
];

const BROWSE = [
  { href: "/countries", label: "Cyberattacks by country" },
  { href: "/attacks", label: "Cyberattacks by type" },
  { href: "/industries", label: "Cyberattacks by industry" },
  { href: "/countries/india", label: "Cyberattacks in India" },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule bg-surface text-muted-strong">
      <div className="container-page grid gap-8 py-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-semibold text-ink">{SITE_NAME}</p>
          <p className="mt-2 max-w-sm text-sm">
            A public record of the internet&rsquo;s security incidents, updated every day. It covers publicly reported incidents only, so
            many attacks never appear here.
          </p>
          <NewsletterSignup variant="compact" className="mt-6 max-w-sm" />
        </div>
        <nav aria-label="Footer" className="md:col-span-7 grid grid-cols-2 gap-8 sm:grid-cols-3">
          <ul className="space-y-1 text-sm">
            {BROWSE.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="space-y-1 text-sm">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="space-y-1 text-sm">
            {MORE.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-rule">
        <div className="container-page flex flex-wrap items-baseline gap-x-4 gap-y-2 py-4 text-sm">
          <p className="flex items-baseline gap-2">
            {CREDIT}
            <a href={PLUM_URL} className="relative top-[3px] shrink-0">
              <Image src="/plum-logo.png" alt="Plum" width={70} height={22} className="h-[22px] w-auto" />
            </a>
          </p>
          <Link href="/about" className="font-medium text-ink">
            Learn why we did this
          </Link>
        </div>
      </div>
    </footer>
  );
}
