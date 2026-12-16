"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/AdminProvider";
import { PUBLICATION_LABEL, type QueueRow } from "@/components/admin/types";
import { LoadError, PageHead, Status, Td, Th, When, must, useLoad } from "@/components/admin/ui";
import { countryName } from "@/lib/countries";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/taxonomy";

const STATUSES = ["all", "pending_review", "published", "rejected", "merged"] as const;
const PAGE = 50;

export default function Records() {
  const { db } = useAdmin();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("all");
  const [page, setPage] = useState(0);

  // Debounce typing.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(input.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [input]);

  const { data, error, loading } = useLoad(async () => {
    let q = db
      .from("admin_incident_queue")
      .select("id,public_id,organisation_name,publication_status,category,country_code,reported_date,updated_at,source_count", { count: "exact" });
    if (status !== "all") q = q.eq("publication_status", status);
    if (query) {
      const safe = query.replace(/[,()*]/g, " ").trim();
      if (safe) q = q.or(`public_id.ilike.*${safe}*,organisation_name.ilike.*${safe}*,threat_actor_name.ilike.*${safe}*`);
    }
    const res = await q.order("updated_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    return { rows: must(res) as Pick<QueueRow, "id" | "public_id" | "organisation_name" | "publication_status" | "category" | "country_code" | "reported_date" | "updated_at" | "source_count">[], total: res.count ?? 0 };
  }, [db, query, status, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;

  return (
    <div>
      <PageHead title="Records">Every incident record in any state. Open one to correct it, attach a source, merge it or change its status.</PageHead>

      <div className="mt-8 flex flex-wrap items-center gap-3 border-b border-rule pb-4">
        <input
          className="field w-full sm:w-96"
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search by record ID, organisation or threat actor"
          aria-label="Search records"
        />
        <select
          className="field"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as (typeof STATUSES)[number]);
            setPage(0);
          }}
          aria-label="Publication status"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "Any status" : PUBLICATION_LABEL[s]}
            </option>
          ))}
        </select>
        <p className="mono ml-auto text-[0.8125rem] text-muted-strong">{loading ? "Loading…" : `${data?.total ?? 0} records`}</p>
      </div>
      <LoadError error={error} />

      {data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="border-b border-rule">
              <tr>
                <Th>ID</Th>
                <Th>Organisation</Th>
                <Th>Status</Th>
                <Th>Category</Th>
                <Th>Country</Th>
                <Th>Reported</Th>
                <Th className="text-right">Sources</Th>
                <Th>Updated</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="border-b border-rule hover:bg-surface">
                  <Td className="mono text-[0.8125rem]">
                    <Link href={`/admin/incidents/${r.id}`} className="hover:text-accent">
                      {r.public_id}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={`/admin/incidents/${r.id}`} className="font-medium hover:text-accent">
                      {r.organisation_name}
                    </Link>
                  </Td>
                  <Td>
                    <Status value={r.publication_status} label={PUBLICATION_LABEL[r.publication_status]} />
                  </Td>
                  <Td className="text-muted-strong">{CATEGORY_LABEL[r.category]}</Td>
                  <Td className="text-muted-strong">{countryName(r.country_code) ?? "—"}</Td>
                  <Td className="mono text-[0.8125rem]">{formatDate(r.reported_date)}</Td>
                  <Td className={`mono text-right text-[0.8125rem] ${r.source_count === 0 ? "text-accent" : ""}`}>{r.source_count}</Td>
                  <Td>
                    <When iso={r.updated_at} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.rows.length === 0 && <p className="py-12 text-center text-sm text-muted-strong">No records match.</p>}
        </div>
      )}

      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          <button className="btn btn-quiet" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="mono text-[0.8125rem] text-muted-strong">
            Page {page + 1} of {pages}
          </span>
          <button className="btn btn-quiet" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
