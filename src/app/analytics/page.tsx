import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { NotConfigured } from "@/components/NotConfigured";
import { isConfigured } from "@/lib/config";

export const metadata: Metadata = pageMetadata({
  title: "Analytics",
  description: "Trends in publicly reported cyberattacks: over time, by industry, country, attack category and threat actor, largest breaches and reported financial impact.",
  path: "/analytics",
});

export default function AnalyticsPage() {
  return (
    <div className="container-page pt-8">
      <header>
        <h1 className="text-headline font-bold">Analytics</h1>
        <p className="mt-3 max-w-2xl text-lg">
          Patterns in the incidents documented here. These charts count publicly reported attacks; reporting varies by country, sector and
          language, so they are not a measure of how often attacks happen worldwide.
        </p>
      </header>
      <div className="mt-10">{isConfigured ? <AnalyticsView /> : <NotConfigured what="analytics" />}</div>
    </div>
  );
}
