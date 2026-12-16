"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { LogRow, RunRow } from "@/components/admin/types";
import { LoadError, PageHead, Status, duration, must, useLoad } from "@/components/admin/ui";
import { formatDateTime, formatNumber } from "@/lib/format";

const LEVELS = ["all", "info", "warn", "error"] as const;

export default function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const { db } = useAdmin();
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("all");

  const { data, error, reload } = useLoad(async () => {
    const [run, logs, sources] = await Promise.all([
      db.from("ingestion_runs").select("*").eq("id", id).maybeSingle(),
      db.from("ingestion_logs").select("*").eq("run_id", id).order("created_at", { ascending: true }).limit(2000),
      db.from("sources").select("id,name"),
    ]);
    return {
      run: must(run) as RunRow | null,
      logs: must(logs) as LogRow[],
      names: new Map((must(sources) as { id: string; name: string }[]).map((s) => [s.id, s.name])),
    };
  }, [db, id]);

  const running = data?.run?.status === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [running, reload]);

  if (error) return <LoadError error={error} />;
  if (!data) return <p className="label text-muted-strong">Loading…</p>;
  if (!data.run) return <p className="text-sm text-muted-strong">This run does not exist.</p>;
  const r = data.run;
  const logs = level === "all" ? data.logs : data.logs.filter((l) => l.level === level);

  const facts: [string, React.ReactNode][] = [
    ["Status", <Status key="s" value={r.status} label={r.status === "running" ? `running · ${r.stage}` : r.status} />],
    ["Trigger", r.trigger],
    ["Started", formatDateTime(r.started_at)],
    ["Finished", r.finished_at ? formatDateTime(r.finished_at) : "—"],
    ["Duration", duration(r.started_at, r.finished_at)],
    ["Sources attempted", `${r.sources_attempted}${r.sources_failed ? ` (${r.sources_failed} failed)` : ""}`],
    ["Reports fetched / new", `${formatNumber(r.items_fetched)} / ${formatNumber(r.items_new)}`],
    ["Reports processed / failed", `${formatNumber(r.items_processed)} / ${formatNumber(r.items_failed)}`],
    ["Incidents created / updated / queued", `${r.incidents_created} / ${r.incidents_updated} / ${r.incidents_queued}`],
    ["Advisories stored", r.advisories_upserted],
    ["LLM", r.llm_enabled ? `${r.llm_calls} calls` : "not configured"],
    ["Continuations", r.continuations],
  ];

  return (
    <div>
      <p className="label text-muted-strong">
        <Link href="/admin" className="link">
          Overview
        </Link>{" "}
        / Run
      </p>
      <PageHead title={`Run of ${formatDateTime(r.started_at)}`}>{r.summary}</PageHead>

      <dl className="mt-10 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5 text-sm">
            <dt className="text-muted-strong">{k}</dt>
            <dd className="mono text-right text-[0.8125rem]">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-3">
          <h2 className="label text-muted-strong">Log ({data.logs.length})</h2>
          <div className="seg" role="group" aria-label="Log level">
            {LEVELS.map((l) => (
              <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {logs.length === 0 ? (
          <p className="mt-4 text-sm text-muted-strong">No log entries.</p>
        ) : (
          <ol className="divide-y divide-rule">
            {logs.map((l) => (
              <li key={l.id} className="grid gap-1 py-2.5 text-[0.8125rem] md:grid-cols-[7rem_4.5rem_5rem_1fr] md:gap-3">
                <span className="mono text-muted-strong">{new Date(l.created_at).toISOString().slice(11, 19)} UTC</span>
                <span className={`label ${l.level === "error" || l.level === "warn" ? "text-accent" : "text-muted-strong"}`}>{l.level}</span>
                <span className="label text-muted-strong">{l.stage}</span>
                <span>
                  {l.source_id && <span className="font-medium">{data.names.get(l.source_id) ?? "Source"}: </span>}
                  {l.message}
                  {l.details && Object.keys(l.details).length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-muted-strong">Details</summary>
                      <pre className="mono mt-1 overflow-x-auto bg-surface p-2 text-[0.75rem]">{JSON.stringify(l.details, null, 2)}</pre>
                    </details>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
