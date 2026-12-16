"use client";

import Link from "next/link";
import { useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { QueueRow, SourceLinkRow } from "@/components/admin/types";
import { LoadError, Notice, PageHead, When, must, useAction, useLoad } from "@/components/admin/ui";
import { countryName } from "@/lib/countries";
import { NOT_DISCLOSED, formatDate, formatNumber, formatUsd } from "@/lib/format";
import { CATEGORY_LABEL, SEVERITY_LABEL, VERIFICATION_LABEL, industryName } from "@/lib/taxonomy";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "duplicates", label: "Possible duplicates" },
  { key: "alleged", label: "Alleged" },
  { key: "unchecked_sources", label: "Single source" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];
const PAGE = 25;

export default function ReviewQueue() {
  const { db, counts } = useAdmin();
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);

  const { data, error, reload, setData } = useLoad(async () => {
    let q = db.from("admin_incident_queue").select("*").eq("publication_status", "pending_review");
    if (filter === "duplicates") q = q.not("possible_duplicate_of", "is", null);
    if (filter === "alleged") q = q.eq("verification_status", "alleged");
    if (filter === "unchecked_sources") q = q.lte("source_count", 1);
    const rows = must(await q.order("reported_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit)) as QueueRow[];
    const links = rows.length
      ? (must(
          await db.from("incident_source_links").select("incident_id,source_item_id,role,url,title,published_at,publication").in("incident_id", rows.map((r) => r.id)),
        ) as SourceLinkRow[])
      : [];
    const byIncident = new Map<string, SourceLinkRow[]>();
    for (const l of links) byIncident.set(l.incident_id, [...(byIncident.get(l.incident_id) ?? []), l]);
    return { rows, links: byIncident };
  }, [db, filter, limit]);

  const remove = (id: string) => setData((d) => (d ? { ...d, rows: d.rows.filter((r) => r.id !== id) } : d));

  return (
    <div>
      <PageHead title="Review queue">
        Records the pipeline could not publish on its own: alleged attacks, low-confidence extractions, sources that require review, and
        possible duplicates. Publish only what the linked sources support.
      </PageHead>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <div className="seg" role="group" aria-label="Filter">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => {
                setFilter(f.key);
                setLimit(PAGE);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="mono text-[0.8125rem] text-muted-strong">{counts.review ?? "—"} awaiting review in total</p>
      </div>
      <LoadError error={error} />

      {data && data.rows.length === 0 && (
        <p className="py-16 text-center text-sm text-muted-strong">Nothing waiting{filter === "all" ? "" : " in this filter"}. </p>
      )}
      {data?.rows.map((row) => (
        <ReviewCard key={row.id} row={row} links={data.links.get(row.id) ?? []} onDone={() => remove(row.id)} onChange={reload} />
      ))}
      {data && data.rows.length >= limit && (
        <div className="mt-8 text-center">
          <button className="btn btn-quiet" onClick={() => setLimit((l) => l + PAGE)}>
            Show more
          </button>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ row, links, onDone, onChange }: { row: QueueRow; links: SourceLinkRow[]; onDone: () => void; onChange: () => void }) {
  const { db, refreshPublic, reloadCounts } = useAdmin();
  const action = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const review = (kind: "publish" | "reject" | "verify" | "not_duplicate", note?: string) =>
    action.run(kind, async () => {
      must(await db.rpc("admin_review_incident", { p_incident: row.id, p_action: kind, p_note: note ?? null }));
      if (kind === "publish") await refreshPublic();
      reloadCounts();
      if (kind === "publish" || kind === "reject") onDone();
      else onChange();
      return kind === "verify" ? "Marked as checked." : kind === "not_duplicate" ? "Duplicate flag cleared." : undefined;
    });

  const merge = () =>
    action.run("merge", async () => {
      if (!row.possible_duplicate_of) return;
      must(await db.rpc("merge_incidents", { p_target: row.possible_duplicate_of, p_duplicate: row.id }));
      await refreshPublic();
      reloadCounts();
      onDone();
    });

  const facts: [string, React.ReactNode][] = [
    ["Country", countryName(row.country_code) ?? NOT_DISCLOSED],
    ["Industry", industryName(row.industry_slug) ?? NOT_DISCLOSED],
    ["Reported", formatDate(row.reported_date)],
    ["Attack date", row.attack_date ? formatDate(row.attack_date, row.attack_date_precision) : NOT_DISCLOSED],
    ["Threat actor", row.threat_actor_name ?? NOT_DISCLOSED],
    ["Affected", row.affected_count !== null ? formatNumber(row.affected_count) : NOT_DISCLOSED],
    ["Financial impact", row.financial_impact_usd !== null ? formatUsd(row.financial_impact_usd) : NOT_DISCLOSED],
    ["Severity", SEVERITY_LABEL[row.severity]],
    ["Extraction confidence", row.extraction_confidence !== null ? `${Math.round(row.extraction_confidence * 100)}%` : "—"],
  ];

  return (
    <article className="grid gap-8 border-b border-rule py-8 lg:grid-cols-[1fr_20rem]">
      <div>
        <p className="label flex flex-wrap gap-x-3 gap-y-1 text-muted-strong">
          <span className="mono">{row.public_id}</span>
          <span>{CATEGORY_LABEL[row.category]}</span>
          <span className={row.verification_status === "alleged" ? "text-accent" : ""}>{VERIFICATION_LABEL[row.verification_status]}</span>
          <span>
            Queued <When iso={row.created_at} />
          </span>
        </p>
        <h2 className="mt-2 text-2xl tracking-tight">{row.organisation_name}</h2>
        {row.review_reason && (
          <p className="mt-2 text-sm">
            <span className="text-muted-strong">Why it is here: </span>
            {row.review_reason}
          </p>
        )}
        <p className="mt-4 max-w-3xl leading-relaxed">{row.description}</p>

        <dl className="mt-5 grid max-w-3xl grid-cols-2 gap-x-8 text-[0.8125rem] sm:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k} className="border-t border-rule py-2">
              <dt className="text-muted-strong">{k}</dt>
              <dd className="mt-0.5">{v}</dd>
            </div>
          ))}
        </dl>

        {row.possible_duplicate_of && (
          <div className="mt-6 max-w-3xl border border-accent p-4 text-sm">
            <p className="label text-accent">Possible duplicate</p>
            <p className="mt-2">
              May describe the same incident as <span className="mono">{row.duplicate_public_id}</span> — {row.duplicate_organisation_name}
              {row.duplicate_category && <>, {CATEGORY_LABEL[row.duplicate_category]}</>}
              {row.duplicate_reported_date && <>, reported {formatDate(row.duplicate_reported_date)}</>}.{" "}
              <Link href={`/admin/incidents/${row.possible_duplicate_of}`} className="link">
                Open it
              </Link>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn" onClick={merge} disabled={Boolean(action.pending)}>
                {action.pending === "merge" ? "Merging…" : `Merge into ${row.duplicate_public_id}`}
              </button>
              <button className="btn btn-quiet" onClick={() => review("not_duplicate")} disabled={Boolean(action.pending)}>
                Not a duplicate
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-6">
        <div>
          <p className="label border-b border-rule pb-2 text-muted-strong">Sources ({links.length})</p>
          {links.length === 0 && <p className="mt-2 text-sm text-accent">No linked source — this record cannot be published.</p>}
          <ol className="mt-1">
            {links.map((l) => (
              <li key={l.source_item_id} className="border-b border-rule py-2 text-[0.8125rem]">
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                  {l.title}
                </a>
                <span className="mt-0.5 block text-muted-strong">
                  {l.publication}
                  {l.published_at && <> · {formatDate(l.published_at)}</>}
                  {l.role === "primary" && " · primary"}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-wrap gap-2">
          <button className="btn btn-accent" onClick={() => review("publish")} disabled={Boolean(action.pending) || links.length === 0}>
            {action.pending === "publish" ? "Publishing…" : "Publish"}
          </button>
          <Link href={`/admin/incidents/${row.id}`} className="btn btn-quiet">
            Edit
          </Link>
          <button className="btn btn-quiet" onClick={() => review("verify")} disabled={Boolean(action.pending)}>
            {row.verified_at ? "Checked ✓" : "Mark checked"}
          </button>
          <button className="btn btn-quiet" onClick={() => setRejecting((v) => !v)} disabled={Boolean(action.pending)} aria-expanded={rejecting}>
            Reject
          </button>
        </div>
        {rejecting && (
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              review("reject", reason);
            }}
          >
            <label className="grid gap-1">
              <span className="label text-muted-strong">Reason (internal)</span>
              <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not a cyberattack; vendor marketing" />
            </label>
            <div>
              <button type="submit" className="btn">
                Confirm rejection
              </button>
            </div>
          </form>
        )}
        <Notice message={action.message} />
      </div>
    </article>
  );
}
