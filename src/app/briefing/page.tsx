import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { BriefingArchive, BriefingView } from "@/components/briefing/BriefingView";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { EmptyState, NotConfigured } from "@/components/NotConfigured";
import { isConfigured } from "@/lib/config";
import { getBriefingArchive, getLatestBriefing } from "@/lib/data";

export const revalidate = 300;
export const metadata: Metadata = pageMetadata({
  title: "The daily briefing",
  description: "A short, factual daily summary of the most significant publicly reported cyber incidents, with links to the original reporting.",
  path: "/briefing",
});

export default async function BriefingPage() {
  if (!isConfigured) {
    return (
      <div className="container-page pt-8">
        <h1 className="text-headline font-bold">The daily briefing</h1>
        <div className="mt-10"><NotConfigured what="briefings" /></div>
      </div>
    );
  }
  const [latest, archive] = await Promise.all([getLatestBriefing(), getBriefingArchive()]);
  return (
    <div className="container-page grid gap-10 pt-8 lg:grid-cols-12">
      <div className="lg:col-span-9">
        {latest ? (
          <BriefingView briefing={latest} />
        ) : (
          <>
            <p className="label text-accent">The daily briefing</p>
            <h1 className="mt-3 text-headline font-bold">No edition yet</h1>
            <EmptyState title="The first daily briefing has not been published.">
              Each day the pipeline writes a short briefing from that day&rsquo;s newly published incidents, once at least two have been
              published.
            </EmptyState>
          </>
        )}
        <NewsletterSignup className="mt-12" />
      </div>
      <aside className="lg:col-span-3">
        <BriefingArchive editions={archive} current={latest?.edition_date} />
      </aside>
    </div>
  );
}
