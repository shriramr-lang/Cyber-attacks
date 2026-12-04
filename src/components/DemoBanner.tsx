/** Shown on every page when NEXT_PUBLIC_DEMO_MODE=1. */
export function DemoBanner() {
  return (
    <div role="note" aria-label="Demo notice" className="bg-ink text-paper">
      <p className="container-page flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-[0.8125rem] leading-snug">
        <strong className="font-medium">
          <span className="text-accent">Demo:</span> all records are fictional.
        </strong>
        <span className="text-paper/70">
          The organisations, threat actors, figures, advisories and sources on this site are invented to show how Cyberattacks.fyi works.
        </span>
      </p>
    </div>
  );
}

/** A small fixed label so that screenshots of any part of a page carry the notice. */
export function DemoBadge() {
  return (
    <div
      aria-hidden="true"
      className="label pointer-events-none fixed bottom-3 left-3 z-50 hidden items-center sm:flex gap-1.5 bg-ink px-2 py-1 text-[0.625rem] text-paper"
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />
      Demo · fictional data
    </div>
  );
}
