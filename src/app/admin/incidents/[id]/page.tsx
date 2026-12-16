"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import { PUBLICATION_LABEL, type QueueRow, type SourceLinkRow } from "@/components/admin/types";
import { LoadError, Notice, Status, When, must, useAction, useLoad } from "@/components/admin/ui";
import { COUNTRIES } from "@/lib/countries";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  ATTRIBUTION_LABEL,
  CATEGORIES,
  INCIDENT_STATUS_LABEL,
  INDUSTRIES,
  ORGANISATION_TYPE_LABEL,
  SEVERITIES,
  VERIFICATION,
} from "@/lib/taxonomy";

interface RevisionRow {
  id: number;
  kind: string;
  changes: Record<string, unknown>;
  created_at: string;
  changed_by: string | null;
  source_item_id: string | null;
}

/** Editable form state: every value is a string (or string[]) as held by the inputs. */
interface FormState {
  organisation_name: string;
  organisation_type: string;
  category: string;
  secondary_categories: string[];
  description: string;
  country_code: string;
  city: string;
  industry_slug: string;
  attack_date: string;
  attack_date_precision: string;
  reported_date: string;
  threat_actor_name: string;
  attribution_basis: string;
  affected_count: string;
  affected_count_note: string;
  financial_impact_usd: string;
  financial_impact_note: string;
  data_compromised: string;
  severity: string;
  verification_status: string;
  incident_status: string;
}

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function toForm(r: QueueRow): FormState {
  return {
    organisation_name: r.organisation_name,
    organisation_type: r.organisation_type,
    category: r.category,
    secondary_categories: r.secondary_categories ?? [],
    description: r.description,
    country_code: s(r.country_code),
    city: s(r.city),
    industry_slug: s(r.industry_slug),
    attack_date: s(r.attack_date),
    attack_date_precision: s(r.attack_date_precision) || "day",
    reported_date: r.reported_date,
    threat_actor_name: s(r.threat_actor_name),
    attribution_basis: s(r.attribution_basis),
    affected_count: s(r.affected_count),
    affected_count_note: s(r.affected_count_note),
    financial_impact_usd: s(r.financial_impact_usd),
    financial_impact_note: s(r.financial_impact_note),
    data_compromised: (r.data_compromised ?? []).join(", "),
    severity: r.severity,
    verification_status: r.verification_status,
    incident_status: r.incident_status,
  };
}

/** Converts form strings to the values stored in the database. */
function toValues(f: FormState): Record<string, unknown> {
  const text = (v: string) => (v.trim() ? v.trim() : null);
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[,\s]/g, "")));
  const list = f.data_compromised
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return {
    organisation_name: f.organisation_name.trim(),
    organisation_type: f.organisation_type,
    category: f.category,
    secondary_categories: f.secondary_categories.filter((c) => c !== f.category).sort(),
    description: f.description.trim(),
    country_code: text(f.country_code),
    city: text(f.city),
    industry_slug: text(f.industry_slug),
    attack_date: text(f.attack_date),
    attack_date_precision: f.attack_date.trim() ? f.attack_date_precision : null,
    reported_date: f.reported_date,
    threat_actor_name: f.threat_actor_name.trim(),
    attribution_basis: f.threat_actor_name.trim() ? text(f.attribution_basis) : null,
    affected_count: num(f.affected_count),
    affected_count_note: text(f.affected_count_note),
    financial_impact_usd: num(f.financial_impact_usd),
    financial_impact_note: text(f.financial_impact_note),
    data_compromised: list.length ? list : null,
    severity: f.severity,
    verification_status: f.verification_status,
    incident_status: f.incident_status,
  };
}

function validate(v: Record<string, unknown>): string | null {
  if (!v.organisation_name) return "Organisation name is required.";
  if (!v.description) return "Description is required.";
  if (!v.reported_date) return "Date reported is required.";
  if (v.attack_date && String(v.attack_date) > String(v.reported_date)) return "The attack date cannot be after the date reported.";
  for (const k of ["affected_count", "financial_impact_usd"] as const) {
    const n = v[k];
    if (n !== null && (typeof n !== "number" || !Number.isFinite(n) || n < 0)) return `${k === "affected_count" ? "Affected individuals" : "Financial impact"} must be a positive number.`;
  }
  if (v.affected_count !== null && !Number.isInteger(v.affected_count)) return "Affected individuals must be a whole number.";
  return null;
}

export default function EditRecord() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { db, userId, refreshPublic, reloadCounts } = useAdmin();
  const save = useAction();
  const status = useAction();
  const [form, setForm] = useState<FormState | null>(null);
  const [mergeTarget, setMergeTarget] = useState("");

  const { data, error, reload } = useLoad(async () => {
    const [row, links, revisions, actors] = await Promise.all([
      db.from("admin_incident_queue").select("*").eq("id", id).maybeSingle(),
      db.from("incident_source_links").select("incident_id,source_item_id,role,url,title,published_at,publication").eq("incident_id", id),
      db.from("incident_revisions").select("id,kind,changes,created_at,changed_by,source_item_id").eq("incident_id", id).order("created_at", { ascending: false }),
      db.from("threat_actors").select("name").order("name").limit(2000),
    ]);
    return {
      row: must(row) as QueueRow | null,
      links: must(links) as SourceLinkRow[],
      revisions: must(revisions) as RevisionRow[],
      actors: (must(actors) as { name: string }[]).map((a) => a.name),
    };
  }, [db, id]);

  useEffect(() => {
    if (data?.row) setForm(toForm(data.row));
  }, [data?.row]);

  const initial = useMemo(() => (data?.row ? toValues(toForm(data.row)) : null), [data?.row]);
  const changes = useMemo(() => {
    if (!form || !initial) return {};
    const now = toValues(form);
    return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(initial[k])));
  }, [form, initial]);
  const dirty = Object.keys(changes).length > 0;

  if (error) return <LoadError error={error} />;
  if (!data || (data.row && !form)) return <p className="label text-muted-strong">Loading…</p>;
  if (!data.row || !form) return <p className="text-sm text-muted-strong">This record does not exist or you cannot see it.</p>;
  const row = data.row;
  const merged = row.publication_status === "merged";
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const onSave = () =>
    save.run("save", async () => {
      const values = toValues(form);
      const problem = validate(values);
      if (problem) throw new Error(problem);
      // attribution_basis must accompany a threat actor; send both when either changes.
      const payload: Record<string, unknown> = { ...changes };
      if ("threat_actor_name" in payload || "attribution_basis" in payload) {
        payload.threat_actor_name = values.threat_actor_name;
        payload.attribution_basis = values.attribution_basis;
      }
      const changed = must(await db.rpc("admin_update_incident", { p_incident: row.id, p_fields: payload })) as string[];
      if (row.publication_status === "published") await refreshPublic();
      reload();
      return changed.length ? `Saved. Changed: ${changed.map((c) => c.replace(/_/g, " ")).join(", ")}.` : "Nothing changed.";
    });

  const review = (kind: "publish" | "reject" | "unpublish" | "verify", note?: string) =>
    status.run(kind, async () => {
      must(await db.rpc("admin_review_incident", { p_incident: row.id, p_action: kind, p_note: note ?? null }));
      if (kind !== "verify") await refreshPublic();
      reloadCounts();
      reload();
      return { publish: "Published.", reject: "Rejected.", unpublish: "Withdrawn and returned to the review queue.", verify: "Marked as checked." }[kind];
    });

  const merge = () =>
    status.run("merge", async () => {
      const target = mergeTarget.trim().toUpperCase();
      if (!/^CA-\d+$/.test(target)) throw new Error("Enter a record ID such as CA-000123.");
      const found = must(await db.from("admin_incident_queue").select("id,public_id,publication_status").eq("public_id", target).maybeSingle()) as
        | Pick<QueueRow, "id" | "public_id" | "publication_status">
        | null;
      if (!found) throw new Error(`${target} does not exist.`);
      if (found.id === row.id) throw new Error("A record cannot be merged into itself.");
      if (found.publication_status === "merged") throw new Error(`${target} has itself been merged; merge into the surviving record instead.`);
      must(await db.rpc("merge_incidents", { p_target: found.id, p_duplicate: row.id }));
      await refreshPublic();
      reloadCounts();
      router.push(`/admin/incidents/${found.id}`);
      return `Merged into ${target}.`;
    });

  return (
    <div>
      <p className="label text-muted-strong">
        <Link href="/admin/incidents" className="link">
          Records
        </Link>{" "}
        / <span className="mono">{row.public_id}</span>
      </p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl tracking-tight sm:text-4xl">{row.organisation_name}</h1>
        <div className="flex items-center gap-4 text-sm">
          <Status value={row.publication_status} label={PUBLICATION_LABEL[row.publication_status]} />
          {row.publication_status === "published" && (
            <Link href={`/incidents/${row.slug}`} className="link" target="_blank">
              Public page ↗
            </Link>
          )}
        </div>
      </div>
      {row.review_reason && row.publication_status !== "published" && (
        <p className="mt-2 text-sm">
          <span className="text-muted-strong">Review note: </span>
          {row.review_reason}
        </p>
      )}
      {merged && (
        <p className="mt-4 border-l-2 border-accent pl-3 text-sm">
          This record was merged into{" "}
          {row.merged_into_id ? (
            <Link href={`/admin/incidents/${row.merged_into_id}`} className="link mono">
              {row.merged_into_public_id}
            </Link>
          ) : (
            "another record"
          )}
          . Edit the surviving record instead.
        </p>
      )}

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_22rem]">
        {/* ------------------------------------------------------------ Form */}
        <form
          className={merged ? "pointer-events-none opacity-50" : ""}
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          <Group title="Organisation">
            <Text label="Name" value={form.organisation_name} onChange={(v) => set("organisation_name", v)} hint="Renaming applies to every record of this organisation." />
            <Select label="Type" value={form.organisation_type} onChange={(v) => set("organisation_type", v)} options={Object.entries(ORGANISATION_TYPE_LABEL)} />
            <Select label="Country" value={form.country_code} onChange={(v) => set("country_code", v)} options={[["", "Not disclosed"], ...COUNTRIES.map((c) => [c.code, c.name] as [string, string])]} />
            <Text label="City" value={form.city} onChange={(v) => set("city", v)} />
            <Select label="Industry" value={form.industry_slug} onChange={(v) => set("industry_slug", v)} options={[["", "Not disclosed"], ...INDUSTRIES.map((i) => [i.slug, i.name] as [string, string])]} />
          </Group>

          <Group title="Incident">
            <Select label="Attack category" value={form.category} onChange={(v) => set("category", v)} options={CATEGORIES.map((c) => [c.value, c.label])} />
            <fieldset className="sm:col-span-2">
              <legend className="label text-muted-strong">Also involves</legend>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {CATEGORIES.filter((c) => c.value !== form.category).map((c) => (
                  <label key={c.value} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.secondary_categories.includes(c.value)}
                      onChange={(e) =>
                        set("secondary_categories", e.target.checked ? [...form.secondary_categories, c.value] : form.secondary_categories.filter((x) => x !== c.value))
                      }
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1.5 sm:col-span-2">
              <span className="label text-muted-strong">What happened</span>
              <textarea className="field min-h-36 leading-relaxed" value={form.description} onChange={(e) => set("description", e.target.value)} />
              <span className="text-[0.75rem] text-muted-strong">Factual, neutral, sourced. No speculation.</span>
            </label>
            <Select label="Verification" value={form.verification_status} onChange={(v) => set("verification_status", v)} options={VERIFICATION.map((v) => [v.value, v.label])} />
            <Select label="Severity" value={form.severity} onChange={(v) => set("severity", v)} options={SEVERITIES.map((v) => [v.value, v.label])} />
            <Select label="Incident status" value={form.incident_status} onChange={(v) => set("incident_status", v)} options={Object.entries(INCIDENT_STATUS_LABEL)} />
          </Group>

          <Group title="Dates">
            <Text label="Date reported" type="date" value={form.reported_date} onChange={(v) => set("reported_date", v)} />
            <div className="grid grid-cols-[1fr_7rem] gap-2">
              <Text label="Date of attack" type="date" value={form.attack_date} onChange={(v) => set("attack_date", v)} hint="Leave empty when not disclosed." />
              <Select
                label="Precision"
                value={form.attack_date_precision}
                onChange={(v) => set("attack_date_precision", v)}
                options={[
                  ["day", "Day"],
                  ["month", "Month"],
                  ["year", "Year"],
                ]}
              />
            </div>
          </Group>

          <Group title="Attribution">
            <label className="grid gap-1.5">
              <span className="label text-muted-strong">Threat actor</span>
              <input className="field" list="actor-names" value={form.threat_actor_name} onChange={(e) => set("threat_actor_name", e.target.value)} />
              <datalist id="actor-names">
                {data.actors.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
              <span className="text-[0.75rem] text-muted-strong">Only when publicly attributed. Empty = not attributed.</span>
            </label>
            <Select
              label="Basis"
              value={form.attribution_basis}
              onChange={(v) => set("attribution_basis", v)}
              options={[["", "—"], ...(Object.entries(ATTRIBUTION_LABEL) as [string, string][])]}
            />
          </Group>

          <Group title="Impact">
            <Text label="Affected individuals" inputMode="numeric" value={form.affected_count} onChange={(v) => set("affected_count", v)} hint="Empty = not disclosed (not zero)." />
            <Text label="Note" value={form.affected_count_note} onChange={(v) => set("affected_count_note", v)} />
            <Text label="Financial impact (USD)" inputMode="decimal" value={form.financial_impact_usd} onChange={(v) => set("financial_impact_usd", v)} hint="Only disclosed figures." />
            <Text label="Note" value={form.financial_impact_note} onChange={(v) => set("financial_impact_note", v)} />
            <div className="sm:col-span-2">
              <Text label="Data compromised" value={form.data_compromised} onChange={(v) => set("data_compromised", v)} hint="Comma-separated, e.g. names, email addresses" />
            </div>
          </Group>

          <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-rule bg-paper px-1 py-4">
            <button type="submit" className="btn btn-accent" disabled={!dirty || Boolean(save.pending) || merged}>
              {save.pending ? "Saving…" : "Save changes"}
            </button>
            <button type="button" className="btn btn-quiet" disabled={!dirty} onClick={() => setForm(toForm(row))}>
              Discard
            </button>
            <span className="text-[0.8125rem] text-muted-strong">
              {dirty ? `${Object.keys(changes).length} unsaved ${Object.keys(changes).length === 1 ? "change" : "changes"}` : "No unsaved changes"}
              {row.publication_status === "published" && dirty && " · corrections are listed in the public record history"}
            </span>
            <div className="w-full">
              <Notice message={save.message} />
            </div>
          </div>
        </form>

        {/* ------------------------------------------------------------ Aside */}
        <aside className="flex flex-col gap-10">
          <section>
            <h2 className="label border-b border-rule pb-2 text-muted-strong">Status</h2>
            <dl className="mt-2 text-[0.8125rem]">
              {(
                [
                  ["Created", formatDateTime(row.created_at)],
                  [
                    "Published",
                    row.publication_status === "published" && row.published_at
                      ? formatDateTime(row.published_at)
                      : row.published_at
                        ? `Previously, ${formatDateTime(row.published_at)}`
                        : "—",
                  ],
                  ["Checked by an editor", row.verified_at ? formatDateTime(row.verified_at) : "Not yet"],
                  ["Extraction confidence", row.extraction_confidence !== null ? `${Math.round(row.extraction_confidence * 100)}%` : "—"],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-rule py-2">
                  <dt className="text-muted-strong">{k}</dt>
                  <dd className="mono text-right">{v}</dd>
                </div>
              ))}
            </dl>
            {!merged && (
              <div className="mt-4 flex flex-wrap gap-2">
                {(row.publication_status === "pending_review" || row.publication_status === "rejected") && (
                  <button className="btn btn-accent" onClick={() => review("publish")} disabled={Boolean(status.pending) || dirty || data.links.length === 0}>
                    Publish
                  </button>
                )}
                {row.publication_status === "published" && (
                  <button className="btn btn-quiet" onClick={() => review("unpublish")} disabled={Boolean(status.pending)}>
                    Withdraw for review
                  </button>
                )}
                {row.publication_status !== "rejected" && (
                  <button className="btn btn-quiet" onClick={() => review("reject")} disabled={Boolean(status.pending)}>
                    Reject
                  </button>
                )}
                <button className="btn btn-quiet" onClick={() => review("verify")} disabled={Boolean(status.pending)}>
                  Mark checked
                </button>
              </div>
            )}
            {dirty && <p className="mt-2 text-[0.75rem] text-muted-strong">Save or discard your edits before publishing.</p>}
            <Notice message={status.message} />
          </section>

          {!merged && (
            <section>
              <h2 className="label border-b border-rule pb-2 text-muted-strong">Merge</h2>
              <p className="mt-2 text-[0.8125rem] text-muted-strong">
                If this record describes the same incident as another, merge it. Sources move to the other record and missing details are filled
                in from this one.
              </p>
              <div className="mt-3 flex gap-2">
                <input className="field mono w-full" value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} placeholder="CA-000123" aria-label="Merge into record ID" />
                <button className="btn btn-quiet shrink-0" onClick={merge} disabled={Boolean(status.pending) || !mergeTarget.trim()}>
                  Merge into
                </button>
              </div>
            </section>
          )}

          <Sources row={row} links={data.links} userId={userId} onChange={reload} />

          <section>
            <h2 className="label border-b border-rule pb-2 text-muted-strong">History</h2>
            <ol className="mt-1">
              {data.revisions.map((r) => (
                <li key={r.id} className="border-b border-rule py-2 text-[0.8125rem]">
                  <span className="flex justify-between gap-3">
                    <span className="font-medium">{r.kind.replace(/_/g, " ")}</span>
                    <When iso={r.created_at} />
                  </span>
                  <ChangeList changes={r.changes} />
                  <span className="text-muted-strong">{r.changed_by ? (r.changed_by === userId ? "by you" : "by an editor") : "by the pipeline"}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ChangeList({ changes }: { changes: Record<string, unknown> }) {
  const entries = Object.entries(changes ?? {});
  if (!entries.length) return null;
  const show = (v: unknown) => (v === null || v === undefined ? "—" : Array.isArray(v) ? v.join(", ") || "—" : String(v));
  return (
    <ul className="mt-1 text-muted-strong">
      {entries.map(([k, v]) => {
        const ft = v && typeof v === "object" && !Array.isArray(v) && "to" in (v as object) ? (v as { from: unknown; to: unknown }) : null;
        const text = ft ? `${show(ft.from)} → ${show(ft.to)}` : show(v);
        return (
          <li key={k} className="break-words">
            {k.replace(/_/g, " ")}: {text.length > 120 ? `${text.slice(0, 120)}…` : text}
          </li>
        );
      })}
    </ul>
  );
}

function Sources({ row, links, userId, onChange }: { row: QueueRow; links: SourceLinkRow[]; userId: string; onChange: () => void }) {
  const { db, refreshPublic } = useAdmin();
  const action = useAction();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");

  const attach = () =>
    action.run("attach", async () => {
      let parsed: URL;
      try {
        parsed = new URL(url.trim());
      } catch {
        throw new Error("Enter a full URL, starting with https://");
      }
      if (!/^https?:$/.test(parsed.protocol)) throw new Error("Only http(s) links can be attached.");
      if (!title.trim()) throw new Error("Give the report a title (the headline of the article or notice).");
      const manual = must(await db.from("sources").select("id").eq("slug", "manual").maybeSingle()) as { id: string } | null;
      if (!manual) throw new Error('The "manual" source is missing from the source registry (see the seed migration).');

      const href = parsed.toString();
      let item = must(await db.from("source_items").select("id").eq("url", href).maybeSingle()) as { id: string } | null;
      if (!item) {
        const classification = { confirmed: "confirmed_attack", reported: "reported_attack", alleged: "alleged_attack" }[row.verification_status];
        item = must(
          await db
            .from("source_items")
            .insert({ source_id: manual.id, url: href, title: title.trim(), published_at: date ? `${date}T00:00:00Z` : null, status: "processed", classification, processed_at: new Date().toISOString() })
            .select("id")
            .single(),
        ) as { id: string };
      }
      if (links.some((l) => l.source_item_id === item!.id)) throw new Error("That report is already linked to this record.");
      must(await db.from("incident_sources").insert({ incident_id: row.id, source_item_id: item.id, role: links.length === 0 ? "primary" : "additional" }));
      must(await db.from("incident_revisions").insert({ incident_id: row.id, source_item_id: item.id, changed_by: userId, kind: "source_added", changes: {} }));
      if (row.publication_status === "published") await refreshPublic();
      setUrl("");
      setTitle("");
      setDate("");
      onChange();
      return "Source attached.";
    });

  const unlink = (itemId: string) =>
    action.run(`unlink-${itemId}`, async () => {
      if (links.length <= 1) throw new Error("A record must keep at least one source.");
      must(await db.from("incident_sources").delete().eq("incident_id", row.id).eq("source_item_id", itemId));
      if (row.publication_status === "published") await refreshPublic();
      onChange();
      return "Source removed from this record.";
    });

  return (
    <section>
      <h2 className="label border-b border-rule pb-2 text-muted-strong">Sources ({links.length})</h2>
      {links.length === 0 && <p className="mt-2 text-[0.8125rem] text-accent">No source linked. A record without a source cannot be published.</p>}
      <ol className="mt-1">
        {links.map((l) => (
          <li key={l.source_item_id} className="border-b border-rule py-2 text-[0.8125rem]">
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
              {l.title}
            </a>
            <span className="mt-0.5 flex justify-between gap-3 text-muted-strong">
              <span>
                {l.publication}
                {l.published_at && <> · {formatDate(l.published_at)}</>}
                {l.role === "primary" && " · primary"}
              </span>
              {links.length > 1 && (
                <button className="link shrink-0" onClick={() => unlink(l.source_item_id)} disabled={Boolean(action.pending)}>
                  Unlink
                </button>
              )}
            </span>
          </li>
        ))}
      </ol>
      <details className="mt-3">
        <summary className="cursor-pointer text-[0.8125rem]">Attach a source</summary>
        <div className="mt-3 grid gap-2">
          <input className="field" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Report URL" />
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Headline of the report" aria-label="Report title" />
          <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Publication date" />
          <div>
            <button className="btn btn-quiet" onClick={attach} disabled={Boolean(action.pending)}>
              {action.pending === "attach" ? "Attaching…" : "Attach"}
            </button>
          </div>
        </div>
      </details>
      <Notice message={action.message} />
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mb-10">
      <legend className="label w-full border-b border-rule pb-2 text-muted-strong">{title}</legend>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Text({
  label,
  value,
  onChange,
  hint,
  type = "text",
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  return (
    <label className="grid content-start gap-1.5">
      <span className="label text-muted-strong">{label}</span>
      <input className="field" type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="text-[0.75rem] text-muted-strong">{hint}</span>}
    </label>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="grid content-start gap-1.5">
      <span className="label text-muted-strong">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
