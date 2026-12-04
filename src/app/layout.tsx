import type { Metadata, Viewport } from "next";
import { DemoBadge, DemoBanner } from "@/components/DemoBanner";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { DEMO_MODE, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL, isConfigured } from "@/lib/config";
import { getSiteStatus } from "@/lib/data";
import type { SiteStatus } from "@/lib/types";
import { interTight, plexMono } from "./fonts";
import "./globals.css";

const DEMO_NOTE = "Demo: all records are fictional.";

export const metadata: Metadata = DEMO_MODE
  ? {
      metadataBase: new URL(SITE_URL),
      title: { default: `${SITE_NAME} (demo, fictional data)`, template: `%s · ${SITE_NAME} demo` },
      description: `${DEMO_NOTE} A demonstration of ${SITE_NAME} with invented organisations, figures and sources.`,
      applicationName: SITE_NAME,
      openGraph: { type: "website", siteName: SITE_NAME, title: `${SITE_NAME} (demo)`, description: DEMO_NOTE, url: "/" },
      twitter: { card: "summary", title: `${SITE_NAME} (demo)`, description: DEMO_NOTE },
      robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
    }
  : {
      metadataBase: new URL(SITE_URL),
      title: { default: `${SITE_NAME} — The world is getting hacked`, template: `%s · ${SITE_NAME}` },
      description: SITE_DESCRIPTION,
      applicationName: SITE_NAME,
      alternates: { canonical: "/" },
      openGraph: { type: "website", siteName: SITE_NAME, title: SITE_NAME, description: SITE_TAGLINE, url: "/" },
      twitter: { card: "summary", title: SITE_NAME, description: SITE_TAGLINE },
      robots: { index: true, follow: true },
    };

// The header's freshness indicator reads the site status, so every page is
// regenerated at most every 5 minutes, including pages with no data of their own.
export const revalidate = 300;

export const viewport: Viewport = {
  themeColor: "#F5F4F1",
  colorScheme: "light",
};

async function siteStatus(): Promise<SiteStatus | null> {
  if (!isConfigured) return null;
  try {
    return await getSiteStatus();
  } catch {
    return null; // the indicator is optional; never break every page over it
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const status = await siteStatus();
  return (
    <html lang="en" className={`${interTight.variable} ${plexMono.variable}`}>
      <body className="min-h-dvh bg-paper text-ink antialiased">
        {DEMO_MODE && <DemoBanner />}
        <SiteHeader status={status} />
        <main id="main">{children}</main>
        <SiteFooter />
        {DEMO_MODE && <DemoBadge />}
      </body>
    </html>
  );
}
