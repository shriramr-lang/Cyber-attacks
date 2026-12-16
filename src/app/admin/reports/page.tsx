"use client";

import { useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { ItemRow } from "@/components/admin/types";
import { LoadError, Notice, PageHead, Status, Td, Th, When, must, useAction, useLoad } from "@/components/admin/ui";

const VIEWS = [
  { key: "attention", label: "Needs attention", statuses: ["failed", "needs_llm"] },
  { key: "pending", label: "Pending", statuses: ["pending", "processing"] },
  { key: "skipped", label: "Skipped", statuses: ["skipped"] },
  { key: "processed", label: "Processed", statuses: ["processed"] },
] as const;
type View = (typeof VIEWS)[number]["key"];
const PAGE = 100;

const CLASSIFICATION_LABEL: Record<string, string> = {
  confirmed_attack: "Confirmed attack",
  reported_attack: "Reported attack",
  alleged_attack: "Alleged attack",
  vulnerability: "Vulnerability",
  advisory: "Advisory",
  potential_threat: "Potential threat",
  non_malicious_incident: "Non-malicious incident",
  not_relevant: "Not relevant",
};

export default function Reports() {
  const { db, reloadCounts } = useAdmin();
  const [view, setView] = useState<View>("attention");
  const [source, setSource] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const action = useAction();

  const { data, error, reload } = useLoad(async () => {
    const statuses = VIEWS.find((v) => v.key === view)!.statuses;
    let q = db
      .from("source_items")
      .select("id,source_id,url,title,excerpt,published_at,fetched_at,status,classification,attempts,error,processed_at", { count: "exact" })
      .in("status", [...statuses]);
    if (source) q = q.eq("source_id", source);
    const [items, sources] = await Promise.all([q.order("fetched_at", { ascending: false }).limit(limit), db.from("sources").select("id,name").order("name")]);
    return {
      items: must(items) as ItemRow[],
      total: items.count ?? 0,
      sources: must(sources) as { id: string; name: string }[],
    };
  }, [db, view, source, limit]);

  const names = new Map(data?.sources.map((s) => [s.id, s.name]));
  const retryable = data?.items.filter((i) => i.status === "failed" || i.status === "needs_llm" || i.status === "skipped") ?? [];

  const update = (key: string, ids: string[], patch: Record<string, unknown>, done: string) =>
    action.run(key, async () => {
      for (let i = 0; i < ids.length; i += 100) must(await db.from("source_items").update(patch).in("id", ids.slice(i, i + 100)));
      reload();
      reloadCounts();
      return done;
    });
  const retry = (ids: string[]) =>
    update(`retry-${ids.length === 1 ? ids[0] : "all"}`, ids, { status: "pending", attempts: 0, error: null, claimed_at: null }, `${ids.length} report${ids.length === 1 ? "" : "s"} queued for the next run.`);
  const dismiss = (id: string) => update(`dismiss-${id}`, [id], { status: "skipped", error: "Dismissed by an editor." }, "Report dismissed.");

  return (
    <div>
      <PageHead
        title="Reports"
        actions={
          view === "attention" && retryable.length > 0 ? (
            <button className="btn btn-quiet" onClick={() => retry(retryable.map((i) => i.id))} disabled={Boolean(action.pending)}>
              Retry all shown ({retryable.length})
            </button>
          ) : undefined
        }
      >
        Individual articles, notices and feed entries fetched from sources. “Needs LLM” reports are waiting for classification because no
        LLM key is configured; failed ones hit an error after repeated attempts. Retried reports are processed in the next run.
      </PageHead>

      <div className="mt-8 flex flex-wrap items-center gap-3 border-b border-rule pb-4">
        <div className="seg" role="group" aria-label="Report status">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => {
                setView(v.key);
                setLimit(PAGE);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
        <select className="field" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {data?.sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <p className="mono ml-auto text-[0.8125rem] text-muted-strong">{data ? `${data.total} reports` : "Loading…"}</p>
      </div>
      <Notice message={action.message} />
      <LoadError error={error} />

      {data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="border-b border-rule">
              <tr>
                <Th>Fetched</Th>
                <Th>Source</Th>
                <Th>Report</Th>
                <Th>Status</Th>
                <Th>Classification</Th>
                <Th className="text-right">Attempts</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} className="border-b border-rule">
                  <Td>
                    <When iso={i.fetched_at} />
                  </Td>
                  <Td className="text-[0.8125rem] text-muted-strong">{names.get(i.source_id) ?? "—"}</Td>
                  <Td className="max-w-[32rem]">
                    <a href={i.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                      {i.title}
                    </a>
                    {i.error && <p className="mono mt-1 break-words text-[0.75rem] text-accent">{i.error}</p>}
                  </Td>
                  <Td>
                    <Status value={i.status} label={i.status === "needs_llm" ? "needs LLM" : undefined} />
                  </Td>
                  <Td className="text-[0.8125rem] text-muted-strong">{i.classification ? CLASSIFICATION_LABEL[i.classification] ?? i.classification : "—"}</Td>
                  <Td className="mono text-right text-[0.8125rem]">{i.attempts}</Td>
                  <Td className="whitespace-nowrap text-right text-[0.8125rem]">
                    {(i.status === "failed" || i.status === "needs_llm" || i.status === "skipped") && (
                      <button className="link mr-3" onClick={() => retry([i.id])} disabled={Boolean(action.pending)}>
                        Retry
                      </button>
                    )}
                    {(i.status === "failed" || i.status === "needs_llm" || i.status === "pending") && (
                      <button className="link text-muted-strong" onClick={() => dismiss(i.id)} disabled={Boolean(action.pending)}>
                        Dismiss
                      </button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.items.length === 0 && <p className="py-12 text-center text-sm text-muted-strong">No reports in this view.</p>}
          {data.items.length >= limit && (
            <div className="mt-6 text-center">
              <button className="btn btn-quiet" onClick={() => setLimit((l) => l + PAGE)}>
                Show more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
