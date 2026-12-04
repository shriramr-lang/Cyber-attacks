import Link from "next/link";
import { SITE_NAME } from "@/lib/config";
import type { SiteStatus } from "@/lib/types";
import { LogoMark } from "./Logo";
import { RefreshIndicator } from "./RefreshIndicator";

const NAV = [
  { href: "/database", label: "The database", short: "Database" },
  { href: "/analytics", label: "Analytics", short: "Analytics" },
  { href: "/about", label: "About", short: "About" },
];

export function SiteHeader({ status }: { status: SiteStatus | null }) {
  return (
    <header className="border-b border-rule">
      <a href="#main" className="sr-only-focusable label absolute left-4 top-2 z-50 bg-paper px-2 py-1">
        Skip to content
      </a>
      <div className="container-page flex h-14 items-center justify-between gap-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-[0.9375rem] font-medium tracking-[-0.01em] sm:gap-2.5" aria-label={`${SITE_NAME} home`}>
          <LogoMark />
          <span>{SITE_NAME}</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-3.5 sm:gap-7">
          <ul className="flex items-center gap-3.5 text-[0.8125rem] sm:gap-7 sm:text-sm">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="whitespace-nowrap transition-colors hover:text-accent">
                  <span className="sm:hidden">{n.short}</span>
                  <span className="hidden sm:inline">{n.label}</span>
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
