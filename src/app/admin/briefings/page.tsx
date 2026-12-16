"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { BriefingItemRow, BriefingRow } from "@/components/admin/types";
import { LoadError, Notice, PageHead, Status, must, useAction, useLoad } from "@/components/admin/ui";
import { formatDate, formatDateTime, isoDay } from "@/lib/format";

const GENERATOR_LABEL: Record<BriefingRow["generator"], string> = {
  llm: "Written by the LLM from published records",
  template: "Assembled from published records (no LLM configured)",
  manual: "Edited by an editor",
};

export default function Briefings() {
  const { db, invoke, reloadCounts } = useAdmin();
  const [selected, setSelected] = useState<string | null>(null);
  const [genDate, setGenDate] = useState(isoDay(new Date()));
  const action = useAction();

  const { data, error, reload } = useLoad(async () => {
    return must(await db.from("briefings").select("*").order("edition_date", { ascending: false }).limit(90)) as BriefingRow[];
  }, [db]);

  useEffect(() => {
    if (data && (!selected || !data.some((b) => b.id === selected))) setSelected(data[0]?.id ?? null);
  }, [data, selected]);

  const generate = (force: boolean) =>
    action.run("generate", async () => {
      const res = await invoke("generate-briefing", { edition_date: genDate, force });
      if (!res.ok) throw new Error(res.message ?? "The briefing could not be generated.");
      reload();
      reloadCounts();
      return typeof res.data?.message === "string" ? res.data.message : "Done.";
    });

  const current = data?.find((b) => b.id === selected) ?? null;

  return (
    <div>
      <PageHead title="The Daily Briefing">
        Each day’s briefing is drafted from newly published records. Nothing appears on the public site until an editor publishes it (unless{" "}
        <code className="mono">BRIEFING_AUTO_PUBLISH</code> is enabled). Check every statement against the linked sources.
      </PageHead>

      <div className="mt-8 flex flex-wrap items-end gap-3 border-b border-rule pb-4">
        <label className="grid gap-1.5">
          <span className="label text-muted-strong">Edition date</span>
          <input className="field mono" type="date" value={genDate} max={isoDay(new Date())} onChange={(e) => setGenDate(e.target.value)} />
        </label>
        <button className="btn" onClick={() => generate(false)} disabled={Boolean(action.pending)}>
          {action.pending === "generate" ? "Generating…" : "Generate draft"}
        </button>
      </div>
      <Notice message={action.message} />
      <LoadError error={error} />

      {data && data.length === 0 && (
        <p className="py-16 text-center text-sm text-muted-strong">No briefings yet. They are generated after each daily ingestion run once new records are published.</p>
      )}

      {data && data.length > 0 && (
        <div className="mt-8 grid gap-10 lg:grid-cols-[16rem_1fr]">
          <nav aria-label="Editions">
            <ol className="border-t border-rule">
              {data.map((b) => (
                <li key={b.id}>
                  <button
                    onClick={() => setSelected(b.id)}
                    aria-current={b.id === selected ? "true" : undefined}
                    className={`flex w-full items-baseline justify-between gap-3 border-b border-rule py-2.5 text-left text-sm ${b.id === selected ? "text-ink" : "text-muted-strong hover:text-ink"}`}
                  >
                    <span className={`mono text-[0.8125rem] ${b.id === selected ? "border-b border-accent" : ""}`}>{formatDate(b.edition_date)}</span>
                    <Status value={b.status} />
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          {current && <Editor key={current.id + current.updated_at} briefing={current} onChange={reload} />}
        </div>
      )}
    </div>
  );
}

function Editor({ briefing, onChange }: { briefing: BriefingRow; onChange: () => void }) {
  const { db, userId, invoke, refreshPublic, reloadCounts } = useAdmin();
  const action = useAction();
  const [title, setTitle] = useState(briefing.title);
  const [summary, setSummary] = useState(briefing.summary);
  const [items, setItems] = useState<BriefingItemRow[]>(briefing.items ?? []);
  const dirty = title !== briefing.title || summary !== briefing.summary || JSON.stringify(items) !== JSON.stringify(briefing.items ?? []);

  const setItem = (i: number, patch: Partial<BriefingItemRow>) => setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, d: -1 | 1) =>
    setItems((list) => {
      const next = list.slice();
      const [it] = next.splice(i, 1);
      next.splice(i + d, 0, it);
      return next;
    });

  const save = (status: BriefingRow["status"], done: string) =>
    action.run(status, async () => {
      if (!title.trim() || !summary.trim()) throw new Error("Title and summary are required.");
      if (status === "published" && items.length === 0) throw new Error("A briefing needs at least one item.");
      const values: Record<string, unknown> = { status, reviewed_by: userId };
      if (dirty) Object.assign(values, { title: title.trim(), summary: summary.trim(), items, generator: "manual" });
      if (status === "published" && briefing.status !== "published") values.published_at = new Date().toISOString();
      if (status !== "published") values.published_at = null;
      must(await db.from("briefings").update(values).eq("id", briefing.id));
      if (status === "published" || briefing.status === "published") await refreshPublic();
      reloadCounts();
      onChange();
      return done;
    });

  const regenerate = () =>
    action.run("regenerate", async () => {
      if (!window.confirm("Replace this draft with a newly generated one? Your edits will be lost.")) return;
      const res = await invoke("generate-briefing", { edition_date: briefing.edition_date, force: true });
      if (!res.ok) throw new Error(res.message ?? "Could not regenerate.");
      reloadCounts();
      onChange();
      return typeof res.data?.message === "string" ? res.data.message : "Regenerated.";
    });

  return (
    <article>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="label text-muted-strong">
          Edition of {formatDate(briefing.edition_date)} · {GENERATOR_LABEL[briefing.generator]}
          {briefing.model && ` (${briefing.model})`}
        </p>
        <p className="mono text-[0.75rem] text-muted-strong">
          {briefing.published_at ? `Published ${formatDateTime(briefing.published_at)}` : `Generated ${formatDateTime(briefing.generated_at)}`}
          {briefing.status === "published" && (
            <>
              {" · "}
              <Link href={`/briefing/${briefing.edition_date}`} className="link" target="_blank">
                Public page ↗
              </Link>
            </>
          )}
        </p>
      </div>

      <label className="mt-4 grid gap-1.5">
        <span className="label text-muted-strong">Headline</span>
        <input className="field text-lg" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="mt-4 grid gap-1.5">
        <span className="label text-muted-strong">Summary</span>
        <textarea className="field min-h-20 leading-relaxed" value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>

      <ol className="mt-8">
        {items.map((it, i) => (
          <li key={`${it.incident_id ?? i}-${i}`} className="border-t border-rule py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <p className="label text-muted-strong">
                {String(i + 1).padStart(2, "0")} · {it.organisation ?? "Record"}
                {it.public_id && <span className="mono"> · {it.public_id}</span>}
              </p>
              <div className="flex gap-3 text-[0.8125rem]">
                <button className="link" disabled={i === 0} onClick={() => move(i, -1)}>
                  Up
                </button>
                <button className="link" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                  Down
                </button>
                <button className="link text-accent" onClick={() => setItems((list) => list.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            </div>
            <input className="field mt-3 w-full font-medium" value={it.headline} onChange={(e) => setItem(i, { headline: e.target.value })} aria-label="Item headline" />
            {(
              [
                ["what_happened", "What happened"],
                ["impact", "Known impact"],
                ["why_noteworthy", "Why it’s noteworthy"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="mt-3 grid gap-1">
                <span className="label text-muted-strong">{label}</span>
                <textarea className="field min-h-16 leading-relaxed" value={it[k]} onChange={(e) => setItem(i, { [k]: e.target.value })} />
              </label>
            ))}
            <ul className="mt-3 text-[0.8125rem]">
              {it.sources.map((src) => (
                <li key={src.url}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                    {src.title}
                  </a>
                  {src.publication && <span className="text-muted-strong"> · {src.publication}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {items.length === 0 && <p className="border-t border-rule py-6 text-sm text-muted-strong">This briefing has no items.</p>}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-rule bg-paper py-4">
        {briefing.status !== "published" && (
          <button className="btn btn-accent" onClick={() => save("published", "Published.")} disabled={Boolean(action.pending)}>
            {dirty ? "Save and publish" : "Publish"}
          </button>
        )}
        {dirty && (
          <button className="btn" onClick={() => save(briefing.status, "Saved.")} disabled={Boolean(action.pending)}>
            Save
          </button>
        )}
        {briefing.status === "published" && (
          <button className="btn btn-quiet" onClick={() => save("draft", "Unpublished; returned to draft.")} disabled={Boolean(action.pending)}>
            Unpublish
          </button>
        )}
        {briefing.status !== "rejected" && (
          <button className="btn btn-quiet" onClick={() => save("rejected", "Rejected; it will not be published.")} disabled={Boolean(action.pending)}>
            Reject
          </button>
        )}
        {briefing.status === "draft" && (
          <button className="btn btn-quiet" onClick={regenerate} disabled={Boolean(action.pending)}>
            Regenerate
          </button>
        )}
        <span className="text-[0.8125rem] text-muted-strong">{dirty ? "Unsaved edits. Saving protects this edition from automatic regeneration." : ""}</span>
        <div className="w-full">
          <Notice message={action.message} />
        </div>
      </div>
    </article>
  );
}
