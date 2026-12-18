import Link from "next/link";
import { SITE_NAME } from "@/lib/config";
import type { SiteStatus } from "@/lib/types";
import { RefreshIndicator } from "./RefreshIndicator";

const NAV = [
  { href: "/database", label: "Database" },
  { href: "/countries", label: "Countries" },
  { href: "/attacks", label: "Attack types" },
  { href: "/analytics", label: "Analytics" },
  { href: "/briefing", label: "Briefing" },
  { href: "/about", label: "About" },
];

export function SiteHeader({ status }: { status: SiteStatus | null }) {
  return (
    <header className="border-b border-rule bg-paper/95">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-mark px-2 py-1 text-ink">
        Skip to content
      </a>
      <div className="container-page flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
        <Link
          href="/"
          className="-ml-1.5 flex items-center gap-2 rounded px-1.5 py-1 text-[0.9375rem] font-semibold no-underline hover:bg-hover"
          aria-label={`${SITE_NAME} home`}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <rect width="20" height="20" rx="4" fill="#37352f" />
            <rect x="11" y="11" width="5" height="5" rx="1" fill="#e03e3e" />
          </svg>
          {SITE_NAME}
        </Link>
        {/* Phones: beside the site name, with the menu on the next line. Wider: after the menu. */}
        <Link href="/newsletter" className="btn btn-accent order-2 min-h-0 px-2.5 py-1 text-[0.8125rem] no-underline lg:order-3">
          Weekly email
        </Link>
        <nav aria-label="Main" className="order-3 flex w-full flex-wrap items-center gap-x-4 gap-y-1 lg:order-2 lg:ml-auto lg:w-auto">
          <ul className="-mx-1.5 flex flex-wrap items-center text-[0.875rem] text-muted-strong">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="block rounded px-2 py-1 no-underline hover:bg-hover hover:text-ink">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <RefreshIndicator status={status} />
        </nav>
      </div>
    </header>
  );
}
