import Link from "next/link";
import { SITE_NAME } from "@/lib/config";
import type { SiteStatus } from "@/lib/types";
import { RefreshIndicator } from "./RefreshIndicator";

const NAV = [
  { href: "/database", label: "Database" },
  { href: "/analytics", label: "Analytics" },
  { href: "/briefing", label: "Briefing" },
  { href: "/about", label: "About" },
];

export function SiteHeader({ status }: { status: SiteStatus | null }) {
  return (
    <header className="border-b-2 border-ink">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 bg-mark px-2 py-1 text-ink">
        Skip to content
      </a>
      <div className="container-page flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
        <Link href="/" className="text-lg font-bold text-ink no-underline hover:text-accent" aria-label={`${SITE_NAME} home`}>
          {SITE_NAME}
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <ul className="flex flex-wrap items-baseline gap-x-4 text-[0.9375rem]">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href}>{n.label}</Link>
              </li>
            ))}
          </ul>
          <RefreshIndicator status={status} />
        </nav>
      </div>
    </header>
  );
}
