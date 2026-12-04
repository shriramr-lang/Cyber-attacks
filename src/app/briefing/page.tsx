import type { Metadata } from "next";
import { BriefingArchive, BriefingView } from "@/components/briefing/BriefingView";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { isConfigured } from "@/lib/config";
import { getBriefingArchive, getLatestBriefing } from "@/lib/data";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "The Daily Briefing",
  description: "A short, factual daily summary of the most significant publicly reported cyber incidents, with links to the original reporting.",
  alternates: { canonical: "/briefing" },
};

export default async function BriefingPage() {
  if (!isConfigured) {
    return (
      <div className="container-page pt-14">
        <h1 className="text-headline font-medium uppercase">The Daily Briefing</h1>
        <div className="mt-10"><NotConfigured what="briefings" /></div>
      </div>
    );
  }
  const [latest, archive] = await Promise.all([getLatestBriefing(), getBriefingArchive()]);
  return (
    <div className="container-page grid gap-14 pt-14 lg:grid-cols-12">
      <div className="lg:col-span-9">
        {latest ? (
          <BriefingView briefing={latest} />
        ) : (
          <>
            <p className="label text-accent">The Daily Briefing</p>
            <h1 className="mt-3 text-headline font-medium uppercase">No edition yet</h1>
            <EmptyState title="The first Daily Briefing has not been published.">
              Each day the pipeline drafts a short briefing from that day&rsquo;s newly published incidents. An editor reviews it before it appears
              here.
            </EmptyState>
          </>
        )}
      </div>
      <aside className="lg:col-span-3">
        <BriefingArchive editions={archive} current={latest?.edition_date} />
      </aside>
    </div>
  );
}
