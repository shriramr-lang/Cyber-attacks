import Link from "next/link";
import { formatDate } from "@/lib/format";
import type { Briefing } from "@/lib/types";

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function BriefingView({ briefing }: { briefing: Briefing }) {
  return (
    <article>
      <header className="border-b border-ink pb-10">
        <p className="label text-accent">The Daily Briefing</p>
        <p className="mono mt-4 text-lg text-muted-strong">
          <time dateTime={briefing.edition_date}>{longDate(briefing.edition_date)}</time>
        </p>
        <h1 className="mt-3 max-w-4xl text-headline font-medium">{briefing.title}</h1>
        <p className="mt-6 max-w-2xl text-xl leading-relaxed text-muted-strong">{briefing.summary}</p>
      </header>
      <ol>
        {briefing.items.map((item, i) => (
          <li key={item.incident_id} className="grid gap-6 border-b border-rule py-10 md:grid-cols-12">
            <p className="mono text-sm text-muted-strong md:col-span-1">{String(i + 1).padStart(2, "0")}</p>
            <div className="md:col-span-8">
              <h2 className="text-2xl font-medium leading-tight tracking-[-0.01em] sm:text-3xl">{item.headline}</h2>
              <p className="mt-2 text-sm text-muted-strong">
                <Link href={`/incidents/${item.slug}`} className="link">
                  {item.organisation} · {item.public_id}
                </Link>
              </p>
              <dl className="mt-6 space-y-5 text-[1.0625rem] leading-relaxed">
                <div>
                  <dt className="label text-muted-strong">What happened</dt>
                  <dd className="mt-1">{item.what_happened}</dd>
                </div>
                <div>
                  <dt className="label text-muted-strong">Known impact</dt>
                  <dd className="mt-1">{item.impact}</dd>
                </div>
                <div>
                  <dt className="label text-muted-strong">Why it&rsquo;s noteworthy</dt>
                  <dd className="mt-1">{item.why_noteworthy}</dd>
                </div>
              </dl>
            </div>
            <div className="md:col-span-3">
              <p className="label text-muted-strong">Original reporting</p>
              <ul className="mt-2 space-y-2 text-sm">
                {item.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                      {s.title}
                    </a>
                    <span className="block text-[0.8125rem] text-muted-strong">{s.publication}</span>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 max-w-2xl text-[0.8125rem] leading-relaxed text-muted-strong">
        {briefing.generator === "llm"
          ? "Drafted by a language model using only the sourced facts in each incident record, then reviewed by an editor before publication."
          : briefing.generator === "manual"
            ? "Written by an editor from the sourced facts in each incident record."
            : "Compiled automatically from the sourced facts in each incident record and reviewed by an editor before publication."}{" "}
        Follow the links for the original reporting. Published {briefing.published_at ? formatDate(briefing.published_at) : formatDate(briefing.edition_date)}.
      </p>
    </article>
  );
}

export function BriefingArchive({ editions, current }: { editions: { edition_date: string; title: string }[]; current?: string }) {
  if (!editions.length) return null;
  return (
    <nav aria-label="Briefing archive">
      <p className="label border-t border-ink pt-4 text-muted-strong">Archive</p>
      <ol className="mt-2">
        {editions.map((e) => (
          <li key={e.edition_date} className="border-b border-rule">
            <Link
              href={`/briefing/${e.edition_date}`}
              aria-current={e.edition_date === current ? "page" : undefined}
              className={`block py-3 text-sm hover:text-accent ${e.edition_date === current ? "text-accent" : ""}`}
            >
              <span className="mono block text-[0.75rem] text-muted-strong">{formatDate(e.edition_date)}</span>
              {e.title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
