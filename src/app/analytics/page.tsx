import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { NotConfigured } from "@/components/NotConfigured";
import { isConfigured } from "@/lib/config";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Trends in publicly reported cyberattacks: over time, by industry, country, attack category and threat actor, largest breaches and reported financial impact.",
  alternates: { canonical: "/analytics" },
};

export default function AnalyticsPage() {
  return (
    <div className="container-page pt-14">
      <header>
        <p className="label text-muted-strong">Cyberattacks.fyi</p>
        <h1 className="mt-3 text-headline font-medium uppercase">Analytics</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-strong">
          Patterns in the incidents documented here. These charts count publicly reported attacks; reporting varies by country, sector and
          language, so they are not a measure of how often attacks happen worldwide.
        </p>
      </header>
      <div className="mt-10">{isConfigured ? <AnalyticsView /> : <NotConfigured what="analytics" />}</div>
    </div>
  );
}
