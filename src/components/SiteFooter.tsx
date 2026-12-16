import Image from "next/image";
import Link from "next/link";
import { SITE_NAME } from "@/lib/config";

const LINKS = [
  { href: "/about", label: "About Cyberattacks.fyi" },
  { href: "/sources", label: "Data sources" },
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

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t-2 border-ink">
      <div className="container-page grid gap-8 py-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-bold">{SITE_NAME}</p>
          <p className="mt-2 max-w-sm text-sm">
            A public record of the internet&rsquo;s security incidents, updated every day. It covers publicly reported incidents only, so
            many attacks never appear here.
          </p>
        </div>
        <nav aria-label="Footer" className="md:col-span-7 grid grid-cols-2 gap-8 sm:grid-cols-3">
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
      <div className="border-t-2 border-ink">
        <div className="container-page flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 py-4 text-sm">
          <p className="flex items-baseline gap-2">
            {CREDIT}
            <a href={PLUM_URL} className="relative top-[3px] shrink-0">
              <Image src="/plum-logo.png" alt="Plum" width={70} height={22} className="h-[22px] w-auto" />
            </a>
          </p>
          <Link href="/about" className="font-bold">
            Learn why we did this
          </Link>
        </div>
      </div>
    </footer>
  );
}
