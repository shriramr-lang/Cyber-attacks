import { HubSpotForm } from "./HubSpotForm";
import { NEWSLETTER_FORM } from "@/lib/newsletter";

export const NEWSLETTER_TITLE = "Get the week’s cyberattacks by email";
export const NEWSLETTER_TEXT = "One email a week with the attacks that mattered, in plain words. Free.";
const NOTE = "Sign-ups go to Plum, which runs this site. Every email has an unsubscribe link.";

/**
 * Signup box for the weekly email. The form is Plum's HubSpot form (src/lib/newsletter.ts).
 * box: bordered, under the briefing. band: wide callout with the form beside the text, for
 * the home and incident pages. compact: small, for the footer.
 */
export function NewsletterSignup({
  variant = "box",
  heading = true,
  className = "",
}: {
  variant?: "box" | "band" | "compact";
  /** Leave the heading out where the page already has it (the /newsletter page). */
  heading?: boolean;
  className?: string;
}) {
  const form = (inline: boolean) => (
    <HubSpotForm
      portalId={NEWSLETTER_FORM.portalId}
      formId={NEWSLETTER_FORM.formId}
      region={NEWSLETTER_FORM.region}
      fallbackUrl={NEWSLETTER_FORM.shareUrl}
      fallbackLabel="Sign up for the weekly email"
      inline={inline}
    />
  );
  const note = <p className="mt-2 text-[0.8125rem] text-muted">{NOTE}</p>;

  if (variant === "band") {
    return (
      <section aria-label="Weekly email" className={`rounded-md border border-[#ecd9a4] bg-mark p-4 sm:p-6 ${className}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-10">
          {heading && (
            <div className="lg:w-[40%]">
              <h2 className="text-xl font-bold">{NEWSLETTER_TITLE}</h2>
              <p className="mt-1 text-[0.9375rem] text-muted-strong">{NEWSLETTER_TEXT}</p>
            </div>
          )}
          <div className="min-w-0 lg:flex-1">
            {form(true)}
            {note}
          </div>
        </div>
      </section>
    );
  }

  const compact = variant === "compact";
  const Heading = compact ? "p" : "h2";
  return (
    <section aria-label="Weekly email" className={`${compact ? "" : "border border-rule p-4 sm:p-5"} ${className}`}>
      <Heading className={compact ? "font-semibold text-ink" : "text-lg font-bold"}>{NEWSLETTER_TITLE}</Heading>
      <p className={`mt-1 ${compact ? "text-sm" : "text-[0.9375rem] text-muted-strong"}`}>{NEWSLETTER_TEXT}</p>
      <div className="mt-3 max-w-md">{form(false)}</div>
      {note}
    </section>
  );
}
