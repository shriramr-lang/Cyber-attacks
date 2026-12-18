import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { NEWSLETTER_TEXT, NEWSLETTER_TITLE, NewsletterSignup } from "@/components/NewsletterSignup";

export const metadata: Metadata = pageMetadata({
  title: "Weekly email",
  description: NEWSLETTER_TEXT,
  path: "/newsletter",
});

/** A page to link to from the header, social posts and emails. */
export default function NewsletterPage() {
  return (
    <div className="container-page pt-10 sm:pt-14">
      <header className="max-w-[42rem]">
        <h1 className="text-headline font-bold">{NEWSLETTER_TITLE}</h1>
        <p className="mt-3 text-lg text-muted-strong">{NEWSLETTER_TEXT}</p>
      </header>
      <NewsletterSignup variant="band" heading={false} className="mt-8 max-w-[36rem]" />
      <p className="mt-6 text-sm text-muted-strong">
        <Link href="/briefing">Read the latest daily briefing</Link>
      </p>
    </div>
  );
}
