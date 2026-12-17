import { BEEHIIV_FORM_ID } from "@/lib/config";

const TITLE = "Get the week’s cyberattacks by email";
const TEXT = "One email a week with the attacks that mattered, in plain words. Free.";

/**
 * Signup box for the weekly email. The form itself is beehiiv's embedded subscribe
 * form, so no email address passes through this site. Renders nothing until
 * NEXT_PUBLIC_BEEHIIV_FORM_ID is set.
 */
export function NewsletterSignup({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  if (!BEEHIIV_FORM_ID) return null;
  const Heading = compact ? "p" : "h2";
  return (
    <section aria-label="Weekly email" className={`${compact ? "" : "border border-rule p-4 sm:p-5"} ${className}`}>
      <Heading className={compact ? "font-semibold text-ink" : "text-lg font-bold"}>{TITLE}</Heading>
      <p className={`mt-1 ${compact ? "text-sm" : "text-[0.9375rem] text-muted-strong"}`}>{TEXT}</p>
      <iframe
        src={`https://embeds.beehiiv.com/${BEEHIIV_FORM_ID}?slim=true`}
        title="Sign up for the weekly email"
        height={52}
        scrolling="no"
        loading="lazy"
        className="mt-3 block w-full max-w-md"
        style={{ border: 0, margin: 0, background: "transparent" }}
      />
      <p className="mt-2 text-[0.8125rem] text-muted">
        Sign-ups are handled by{" "}
        <a href="https://www.beehiiv.com/privacy" className="link" rel="noopener noreferrer">
          beehiiv
        </a>
        . Every email has an unsubscribe link.
      </p>
    </section>
  );
}
