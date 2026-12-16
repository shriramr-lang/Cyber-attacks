"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { LogRow, RunRow, SourceRow } from "@/components/admin/types";
import { LoadError, Notice, PageHead, Stat, Status, Td, Th, When, duration, must, useAction, useLoad } from "@/components/admin/ui";
import { formatDateTime, formatNumber, isoDay } from "@/lib/format";

export default function AdminOverview() {
  const { db, invoke, refreshPublic, counts, reloadCounts } = useAdmin();
  const action = useAction();

  const { data, error, reload } = useLoad(async () => {
    const [runs, failing, logs, sources] = await Promise.all([
      db.from("ingestion_runs").select("*").order("started_at", { ascending: false }).limit(15),
      db.from("sources").select("*").or("last_status.eq.error,consecutive_failures.gt.0").order("consecutive_failures", { ascending: false }),
      db.from("ingestion_logs").select("*").in("level", ["warn", "error"]).order("created_at", { ascending: false }).limit(25),
      db.from("sources").select("id,name"),
    ]);
    return {
      runs: must(runs) as RunRow[],
      failing: must(failing) as SourceRow[],
      logs: must(logs) as LogRow[],
      sourceNames: new Map((must(sources) as { id: string; name: string }[]).map((s) => [s.id, s.name])),
    };
  }, [db]);

  const running = data?.runs.find((r) => r.status === "running");
  const latest = data?.runs.find((r) => r.status !== "running") ?? null;

  // While a run is in progress, refresh every 5 seconds.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      reload();
      reloadCounts();
    }, 5000);
    return () => clearInterval(t);
  }, [running, reload, reloadCounts]);

  const startRun = () =>
    action.run("ingest", async () => {
      const res = await invoke("ingest", {});
      if (!res.ok) throw new Error(res.message ?? "The ingestion run could not be started.");
      reload();
      return "Ingestion started. Progress updates below every few seconds.";
    });

  const makeBriefing = () =>
    action.run("briefing", async () => {
      const res = await invoke("generate-briefing", { edition_date: isoDay(new Date()) });
      if (!res.ok) throw new Error(res.message ?? "The briefing could not be generated.");
      reloadCounts();
      return typeof res.data?.message === "string" ? res.data.message : "Briefing generated. Review it under Briefings.";
    });

  const revalidate = () =>
    action.run("revalidate", async () => {
      if (!(await refreshPublic())) throw new Error("The public pages could not be refreshed.");
      return "Public pages refreshed.";
    });

  return (
    <div>
      <PageHead
        title="Overview"
        actions={
          <>
            <button className="btn btn-accent" onClick={startRun} disabled={Boolean(action.pending) || Boolean(running)}>
              {running ? "Ingestion running…" : action.pending === "ingest" ? "Starting…" : "Run ingestion now"}
            </button>
            <button className="btn btn-quiet" onClick={makeBriefing} disabled={Boolean(action.pending)}>
              {action.pending === "briefing" ? "Generating…" : "Generate today’s briefing"}
            </button>
            <button className="btn btn-quiet" onClick={revalidate} disabled={Boolean(action.pending)}>
              Refresh public pages
            </button>
          </>
        }
      >
        The pipeline runs automatically every 24 hours (05:17 UTC). A manual run fetches every enabled source, classifies new reports and
        queues or publishes incidents according to each source’s review policy.
      </PageHead>
      <Notice message={action.message} />
      <LoadError error={error} />

      {data && (
        <>
          {latest && !latest.llm_enabled && (
            <div className="mt-8 border border-accent p-4 text-sm">
              <p className="label text-accent">LLM extraction is not configured</p>
              <p className="mt-2 max-w-3xl text-muted-strong">
                The last run had no <code className="mono">ANTHROPIC_API_KEY</code>. Reports from news and research sources are stored with status
                “needs LLM” and are not turned into incidents until the key is set as an Edge Function secret. Structured feeds (CISA KEV, NVD)
                are still processed.
              </p>
            </div>
          )}

          <section className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-4">
            <Stat label="Awaiting review" value={counts.review ?? "—"} href="/admin/review" tone={counts.review ? "accent" : undefined} />
            <Stat label="Reports needing attention" value={counts.reports ?? "—"} href="/admin/reports" />
            <Stat label="Draft briefings" value={counts.drafts ?? "—"} href="/admin/briefings" />
            <Stat label="Failing sources" value={data.failing.length} href="/admin/sources" tone={data.failing.length ? "accent" : undefined} />
          </section>

          <section className="mt-14">
            <h2 className="label border-b border-rule pb-3 text-muted-strong">Latest refresh</h2>
            {running && (
              <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm">
                <Status value="running" label={`Running · ${running.stage}`} />
                <span className="text-muted-strong">
                  Started <When iso={running.started_at} /> · {formatNumber(running.items_new)} new reports ·{" "}
                  {formatNumber(running.items_processed)} processed
                </span>
                <Link href={`/admin/runs/${running.id}`} className="link">
                  Live log
                </Link>
              </div>
            )}
            {latest ? (
              <div className="mt-4 grid gap-2 text-sm md:grid-cols-[14rem_1fr]">
                <div>
                  <Status value={latest.status} />
                  <p className="mono mt-2 text-[0.8125rem] text-muted-strong">{formatDateTime(latest.finished_at ?? latest.started_at)}</p>
                </div>
                <p className="max-w-3xl">
                  {latest.summary ?? "No summary recorded."}{" "}
                  <Link href={`/admin/runs/${latest.id}`} className="link text-muted-strong">
                    Details
                  </Link>
                </p>
              </div>
            ) : (
              !running && <p className="mt-4 text-sm text-muted-strong">No ingestion run has finished yet. Start one with “Run ingestion now”.</p>
            )}
          </section>

          <section className="mt-14">
            <h2 className="label border-b border-rule pb-3 text-muted-strong">Ingestion history</h2>
            {data.runs.length === 0 ? (
              <p className="mt-4 text-sm text-muted-strong">No runs yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] text-sm">
                  <thead className="border-b border-rule">
                    <tr>
                      <Th>Started</Th>
                      <Th>Trigger</Th>
                      <Th>Status</Th>
                      <Th>Duration</Th>
                      <Th className="text-right">Sources</Th>
                      <Th className="text-right">New reports</Th>
                      <Th className="text-right">Incidents +/~/queued</Th>
                      <Th className="text-right">Advisories</Th>
                      <Th className="text-right">LLM calls</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.runs.map((r) => (
                      <tr key={r.id} className="border-b border-rule hover:bg-surface">
                        <Td>
                          <Link href={`/admin/runs/${r.id}`} className="mono text-[0.8125rem] hover:text-accent">
                            {formatDateTime(r.started_at)}
                          </Link>
                        </Td>
                        <Td className="text-muted-strong">{r.trigger}</Td>
                        <Td>
                          <Status value={r.status} />
                        </Td>
                        <Td className="mono text-[0.8125rem]">{duration(r.started_at, r.finished_at)}</Td>
                        <Td className="mono text-right text-[0.8125rem]">
                          {r.sources_attempted}
                          {r.sources_failed > 0 && <span className="text-accent"> ({r.sources_failed} failed)</span>}
                        </Td>
                        <Td className="mono text-right text-[0.8125rem]">{formatNumber(r.items_new)}</Td>
                        <Td className="mono text-right text-[0.8125rem]">
                          {r.incidents_created} / {r.incidents_updated} / {r.incidents_queued}
                        </Td>
                        <Td className="mono text-right text-[0.8125rem]">{r.advisories_upserted}</Td>
                        <Td className="mono text-right text-[0.8125rem]">{r.llm_enabled ? r.llm_calls : "off"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-14 grid gap-12 lg:grid-cols-2">
            <div>
              <h2 className="label border-b border-rule pb-3 text-muted-strong">Failing sources</h2>
              {data.failing.length === 0 ? (
                <p className="mt-4 text-sm text-muted-strong">Every source fetched successfully on its last attempt.</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {data.failing.map((s) => (
                    <li key={s.id} className="py-3 text-sm">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-medium">{s.name}</span>
                        <span className="mono text-[0.75rem] text-accent">
                          {s.consecutive_failures} consecutive {s.consecutive_failures === 1 ? "failure" : "failures"}
                        </span>
                      </div>
                      {s.last_error && <p className="mono mt-1 break-words text-[0.75rem] text-muted-strong">{s.last_error}</p>}
                      <p className="mt-1 text-[0.8125rem] text-muted-strong">
                        Last success: <When iso={s.last_success_at} />
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2 className="label border-b border-rule pb-3 text-muted-strong">Recent warnings and errors</h2>
              {data.logs.length === 0 ? (
                <p className="mt-4 text-sm text-muted-strong">Nothing to report.</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {data.logs.map((l) => (
                    <li key={l.id} className="grid grid-cols-[5.5rem_1fr] gap-3 py-2.5 text-[0.8125rem]">
                      <span className="pt-0.5">
                        <Status value={l.level === "error" ? "error" : "partial"} label={l.level} />
                      </span>
                      <span>
                        {l.source_id && <span className="font-medium">{data.sourceNames.get(l.source_id) ?? "Source"}: </span>}
                        {l.message}
                        <span className="mono ml-2 text-[0.75rem] text-muted-strong">
                          <When iso={l.created_at} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
