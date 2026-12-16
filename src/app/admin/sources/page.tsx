"use client";

import { useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import type { SourceRow } from "@/components/admin/types";
import { LoadError, Notice, PageHead, Status, When, must, useAction, useLoad } from "@/components/admin/ui";
import { formatNumber } from "@/lib/format";
import { SOURCE_TYPE_LABEL } from "@/lib/taxonomy";

const RELIABILITY = ["high", "medium", "low", "unreliable"] as const;
const ADAPTER_LABEL: Record<string, string> = {
  rss: "RSS / Atom",
  cisa_kev: "CISA KEV (JSON)",
  nvd: "NVD CVE API",
  sec_8k: "SEC EDGAR 8-K",
  ransomware_live: "Leak-site tracker",
  manual: "Manual",
};

export default function Sources() {
  const { db, invoke } = useAdmin();
  const action = useAction();
  const [adding, setAdding] = useState(false);

  const { data, error, reload } = useLoad(async () => {
    return must(await db.from("sources").select("*").order("enabled", { ascending: false }).order("name")) as SourceRow[];
  }, [db]);

  const patch = (s: SourceRow, values: Partial<SourceRow>, done: string) =>
    action.run(`patch-${s.id}`, async () => {
      must(await db.from("sources").update(values).eq("id", s.id));
      reload();
      return done;
    });

  const fetchNow = (s: SourceRow) =>
    action.run(`fetch-${s.id}`, async () => {
      const res = await invoke("ingest", { sources: [s.slug] });
      if (!res.ok) throw new Error(res.message ?? "Could not start the fetch.");
      return `Fetching ${s.name}. Follow progress on the Overview page.`;
    });

  return (
    <div>
      <PageHead
        title="Sources"
        actions={
          <button className="btn" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            {adding ? "Close" : "Add a source"}
          </button>
        }
      >
        The source registry. Disabled sources are skipped by every run; one failing source never stops the others. “Auto-publish” lets
        confident, non-alleged incidents from a source go live without review.
      </PageHead>
      {adding && (
        <AddSource
          onAdded={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      <Notice message={action.message} />
      <LoadError error={error} />

      {data && (
        <ul className="mt-8 border-t border-rule">
          {data.map((s) => (
            <li key={s.id} className={`grid gap-4 border-b border-rule py-5 lg:grid-cols-[1fr_15rem_19rem] ${s.enabled ? "" : "text-muted-strong"}`}>
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-medium">{s.name}</span>
                  <span className="label text-muted-strong">
                    {SOURCE_TYPE_LABEL[s.source_type] ?? s.source_type} · {ADAPTER_LABEL[s.adapter] ?? s.adapter}
                  </span>
                </p>
                <p className="mono mt-1 truncate text-[0.75rem] text-muted-strong">
                  <a href={s.feed_url ?? s.homepage_url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                    {s.feed_url ?? s.homepage_url}
                  </a>
                </p>
                {s.notes && <p className="mt-1 text-[0.8125rem] text-muted-strong">{s.notes}</p>}
                {s.last_error && s.last_status === "error" && <p className="mono mt-2 break-words text-[0.75rem] text-accent">{s.last_error}</p>}
                <EditSource source={s} onSaved={reload} />
              </div>

              <div className="text-[0.8125rem]">
                <Status
                  value={s.enabled ? s.last_status : "disabled"}
                  label={!s.enabled ? "disabled" : s.last_status === "never" ? "not fetched yet" : s.last_status === "ok" ? "last fetch ok" : "last fetch failed"}
                />
                <p className="mt-1 text-muted-strong">
                  Last success: <When iso={s.last_success_at} />
                </p>
                {s.consecutive_failures > 0 && <p className="mono text-accent">{s.consecutive_failures} failures in a row</p>}
                <p className="mono text-muted-strong">{formatNumber(s.items_fetched_total)} reports fetched</p>
              </div>

              <div className="flex flex-col gap-2 text-[0.8125rem]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={s.enabled} onChange={(e) => patch(s, { enabled: e.target.checked }, `${s.name} ${e.target.checked ? "enabled" : "disabled"}.`)} />
                  Enabled
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={s.auto_publish}
                    disabled={s.content_kind === "advisories"}
                    onChange={(e) => patch(s, { auto_publish: e.target.checked }, `Auto-publish ${e.target.checked ? "on" : "off"} for ${s.name}.`)}
                  />
                  Auto-publish incidents
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-muted-strong">Reliability</span>
                  <select
                    className="field min-h-8 py-1"
                    value={s.reliability}
                    onChange={(e) => patch(s, { reliability: e.target.value as SourceRow["reliability"] }, `Reliability of ${s.name} set to ${e.target.value}.`)}
                  >
                    {RELIABILITY.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                {s.enabled && s.adapter !== "manual" && (
                  <div>
                    <button className="btn btn-quiet min-h-8 py-1" onClick={() => fetchNow(s)} disabled={Boolean(action.pending)}>
                      {action.pending === `fetch-${s.id}` ? "Starting…" : "Fetch now"}
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EditSource({ source, onSaved }: { source: SourceRow; onSaved: () => void }) {
  const { db } = useAdmin();
  const action = useAction();
  const [v, setV] = useState({ name: source.name, homepage_url: source.homepage_url, feed_url: source.feed_url ?? "", notes: source.notes ?? "" });
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-[0.8125rem] text-muted-strong">Edit details</summary>
      <form
        className="mt-3 grid max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          action.run("save", async () => {
            const homepage = checkUrl(v.homepage_url, "Homepage");
            const feed = v.feed_url.trim() ? checkUrl(v.feed_url, "Feed URL") : null;
            if (source.adapter === "rss" && !feed) throw new Error("RSS sources need a feed URL.");
            must(await db.from("sources").update({ name: v.name.trim(), homepage_url: homepage, feed_url: feed, notes: v.notes.trim() || null }).eq("id", source.id));
            onSaved();
            return "Saved.";
          });
        }}
      >
        <input className="field" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} aria-label="Name" required />
        <input className="field" value={v.homepage_url} onChange={(e) => setV({ ...v, homepage_url: e.target.value })} aria-label="Homepage URL" required />
        <input className="field" value={v.feed_url} onChange={(e) => setV({ ...v, feed_url: e.target.value })} aria-label="Feed URL" placeholder="Feed URL" />
        <input className="field" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} aria-label="Notes" placeholder="Internal notes" />
        <div>
          <button className="btn btn-quiet" type="submit" disabled={Boolean(action.pending)}>
            Save
          </button>
        </div>
        <Notice message={action.message} />
      </form>
    </details>
  );
}

function checkUrl(value: string, label: string): string {
  try {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.toString();
  } catch {
    throw new Error(`${label} must be a full http(s) URL.`);
  }
}

const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

function AddSource({ onAdded }: { onAdded: () => void }) {
  const { db } = useAdmin();
  const action = useAction();
  const [v, setV] = useState({
    name: "",
    homepage_url: "",
    feed_url: "",
    source_type: "publication",
    content_kind: "incidents",
    reliability: "medium",
    auto_publish: false,
    notes: "",
  });
  const field = (k: keyof typeof v) => ({
    value: String(v[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value }),
  });

  return (
    <form
      className="mt-8 grid gap-4 border border-rule p-5 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        action.run("add", async () => {
          if (!v.name.trim()) throw new Error("Name is required.");
          const homepage = checkUrl(v.homepage_url, "Homepage");
          const feed = checkUrl(v.feed_url, "Feed URL");
          const slug = slugify(v.name);
          if (!slug) throw new Error("Name must contain letters or digits.");
          const res = await db.from("sources").insert({
            slug,
            name: v.name.trim(),
            homepage_url: homepage,
            feed_url: feed,
            source_type: v.source_type,
            integration_method: "rss",
            adapter: "rss",
            content_kind: v.content_kind,
            reliability: v.reliability,
            auto_publish: v.content_kind !== "advisories" && v.auto_publish,
            notes: v.notes.trim() || null,
          });
          if (res.error) throw new Error(res.error.code === "23505" ? `A source with the slug "${slug}" already exists.` : res.error.message);
          onAdded();
          return undefined;
        });
      }}
    >
      <p className="label text-muted-strong sm:col-span-2">New RSS / Atom source</p>
      <label className="grid gap-1.5">
        <span className="label text-muted-strong">Name</span>
        <input className="field" required {...field("name")} placeholder="e.g. Example Security News" />
      </label>
      <label className="grid gap-1.5">
        <span className="label text-muted-strong">Homepage</span>
        <input className="field" type="url" required {...field("homepage_url")} placeholder="https://…" />
      </label>
      <label className="grid gap-1.5 sm:col-span-2">
        <span className="label text-muted-strong">Feed URL</span>
        <input className="field" type="url" required {...field("feed_url")} placeholder="https://…/feed.xml" />
        <span className="text-[0.75rem] text-muted-strong">Prefer official feeds. Cyberattacks.fyi stores titles, links and short excerpts only.</span>
      </label>
      <label className="grid gap-1.5">
        <span className="label text-muted-strong">Type</span>
        <select className="field" {...field("source_type")}>
          {Object.entries(SOURCE_TYPE_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className="label text-muted-strong">Content</span>
        <select className="field" {...field("content_kind")}>
          <option value="incidents">Incident reporting</option>
          <option value="mixed">Mixed (incidents and advisories)</option>
          <option value="advisories">Advisories only</option>
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className="label text-muted-strong">Reliability</span>
        <select className="field" {...field("reliability")}>
          {RELIABILITY.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" checked={v.auto_publish} onChange={(e) => setV({ ...v, auto_publish: e.target.checked })} />
        Auto-publish confident incidents (otherwise every incident is reviewed)
      </label>
      <label className="grid gap-1.5 sm:col-span-2">
        <span className="label text-muted-strong">Notes</span>
        <input className="field" {...field("notes")} />
      </label>
      <div className="sm:col-span-2">
        <button className="btn btn-accent" type="submit" disabled={Boolean(action.pending)}>
          {action.pending ? "Adding…" : "Add source"}
        </button>
        <Notice message={action.message} />
      </div>
    </form>
  );
}
