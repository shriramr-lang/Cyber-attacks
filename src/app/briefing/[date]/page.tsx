import type { Metadata } from "next";
import { social } from "@/lib/seo";
import { notFound } from "next/navigation";
import { BriefingArchive, BriefingView, longDate } from "@/components/briefing/BriefingView";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { NotConfigured } from "@/components/NotConfigured";
import { isConfigured } from "@/lib/config";
import { getBriefing, getBriefingArchive } from "@/lib/data";

export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ date: string }> };
const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params;
  if (!isConfigured || !valid(date)) return { title: "The daily briefing" };
  const b = await getBriefing(date);
  if (!b) return { title: "The daily briefing" };
  return {
    title: `${b.title}: the daily briefing, ${longDate(date)}`,
    description: b.summary,
    alternates: { canonical: `/briefing/${date}` },
    ...social(b.title, b.summary, `/briefing/${date}`, { type: "article", extra: { publishedTime: b.published_at ?? undefined } }),
  };
}

export default async function BriefingEditionPage({ params }: Props) {
  const { date } = await params;
  if (!valid(date)) notFound();
  if (!isConfigured) {
    return <div className="container-page pt-8"><NotConfigured what="briefings" /></div>;
  }
  const [briefing, archive] = await Promise.all([getBriefing(date), getBriefingArchive()]);
  if (!briefing) notFound();
  return (
    <div className="container-page grid gap-10 pt-8 lg:grid-cols-12">
      <div className="lg:col-span-9">
        <BriefingView briefing={briefing} />
        <NewsletterSignup className="mt-12" />
      </div>
      <aside className="lg:col-span-3">
        <BriefingArchive editions={archive} current={date} />
      </aside>
    </div>
  );
}
