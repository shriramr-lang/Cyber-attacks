import { HubSpotForm } from "./HubSpotForm";
import { NEWSLETTER_FORM } from "@/lib/newsletter";

const TITLE = "Get the week’s cyberattacks by email";
const TEXT = "One email a week with the attacks that mattered, in plain words. Free.";

/** Signup box for the weekly email. The form is Plum's HubSpot form (src/lib/newsletter.ts). */
export function NewsletterSignup({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const Heading = compact ? "p" : "h2";
  return (
    <section aria-label="Weekly email" className={`${compact ? "" : "border border-rule p-4 sm:p-5"} ${className}`}>
      <Heading className={compact ? "font-semibold text-ink" : "text-lg font-bold"}>{TITLE}</Heading>
      <p className={`mt-1 ${compact ? "text-sm" : "text-[0.9375rem] text-muted-strong"}`}>{TEXT}</p>
      <div className="mt-3 max-w-md">
        <HubSpotForm
          portalId={NEWSLETTER_FORM.portalId}
          formId={NEWSLETTER_FORM.formId}
          region={NEWSLETTER_FORM.region}
          fallbackUrl={NEWSLETTER_FORM.shareUrl}
          fallbackLabel="Sign up for the weekly email"
        />
      </div>
      <p className="mt-2 text-[0.8125rem] text-muted">Sign-ups go to Plum, which runs this site. Every email has an unsubscribe link.</p>
    </section>
  );
}
