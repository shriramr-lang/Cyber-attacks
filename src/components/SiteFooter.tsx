import Link from "next/link";
import { SITE_NAME } from "@/lib/config";
import { LogoMark } from "./Logo";

const LINKS = [
  { href: "/about", label: "About Cyberattacks.fyi" },
  { href: "/sources", label: "Data sources" },
  { href: "/methodology", label: "Methodology" },
  { href: "/contact", label: "Contact" },
  { href: "/disclaimer", label: "Disclaimer" },
];
const MORE = [
  { href: "/briefing", label: "The Daily Briefing" },
  { href: "/advisories", label: "Vulnerabilities & advisories" },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="container-page grid gap-10 py-12 md:grid-cols-12">
        <div className="md:col-span-5">
          <div className="flex items-center gap-2.5 font-medium">
            <LogoMark />
            {SITE_NAME}
          </div>
          <p className="mt-4 max-w-sm text-sm text-muted-strong">
            A public record of the internet&rsquo;s security incidents. Updated daily. Covers publicly reported incidents only &mdash; not
            every attack that happens worldwide.
          </p>
        </div>
        <nav aria-label="Footer" className="md:col-span-7 grid grid-cols-2 gap-8 sm:grid-cols-3">
          <ul className="space-y-2 text-sm">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-accent">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="space-y-2 text-sm">
            {MORE.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-accent">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
