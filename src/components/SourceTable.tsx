import { Tag } from "./Tag";
import { formatDateTime } from "@/lib/format";
import { SOURCE_TYPE_LABEL } from "@/lib/taxonomy";
import type { PublicSource } from "@/lib/types";

const RELIABILITY: Record<string, string> = { high: "High", medium: "Medium", low: "Low", unreliable: "Unreliable" };
const METHOD: Record<string, string> = { rss: "RSS / Atom feed", json_api: "API", manual: "Manual" };
const RANK: Record<string, number> = { high: 0, medium: 1, low: 2, unreliable: 3 };

/** One row per publication: several search feeds from the same site are shown together. */
interface Row {
  key: string;
  name: string;
  homepage_url: string;
  method: string;
  feeds: number;
  reliability: string;
  state: State;
  last_success_at: string | null;
}
type State = "working" | "failed" | "never" | "inactive";
/** A publication shows its worst active feed: one failing search feed marks the whole row. */
const STATE_ORDER: State[] = ["failed", "never", "working", "inactive"];

function toRows(list: PublicSource[]): Row[] {
  const rows = new Map<string, Row>();
  for (const s of list) {
    const key = `${s.name}|${s.integration_method}`;
    const state: State = !s.enabled ? "inactive" : s.last_status === "ok" ? "working" : s.last_status === "error" ? "failed" : "never";
    const row = rows.get(key);
    if (!row) {
      rows.set(key, { key, name: s.name, homepage_url: s.homepage_url, method: s.integration_method, feeds: 1, reliability: s.reliability, state, last_success_at: s.last_success_at });
      continue;
    }
    row.feeds += 1;
    if ((RANK[s.reliability] ?? 9) < (RANK[row.reliability] ?? 9)) row.reliability = s.reliability;
    if (STATE_ORDER.indexOf(state) < STATE_ORDER.indexOf(row.state)) row.state = state;
    if (s.last_success_at && (!row.last_success_at || s.last_success_at > row.last_success_at)) row.last_success_at = s.last_success_at;
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function methodLabel(r: Row) {
  if (r.feeds > 1 && r.method === "rss") return `${r.feeds} RSS feeds`;
  return METHOD[r.method] ?? r.method;
}

export function SourceTable({ sources, headingLevel = 2 }: { sources: PublicSource[]; headingLevel?: 2 | 3 }) {
  const groups = new Map<string, PublicSource[]>();
  for (const s of sources) groups.set(s.source_type, [...(groups.get(s.source_type) ?? []), s]);
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <div className="overflow-x-auto">
      {[...groups].map(([type, list]) => (
        <section key={type} className="mb-10">
          <Heading className="label text-muted-strong">{SOURCE_TYPE_LABEL[type] ?? type}</Heading>
          <table className="mt-2 w-full min-w-[36rem] border-collapse border-t border-rule text-left text-sm leading-snug">
            <thead>
              <tr className="label text-muted">
                <th scope="col" className="border-b border-rule px-2.5 py-2 font-normal">Source</th>
                <th scope="col" className="border-b border-rule px-2.5 py-2 font-normal">Method</th>
                <th scope="col" className="border-b border-rule px-2.5 py-2 font-normal">Reliability</th>
                <th scope="col" className="border-b border-rule px-2.5 py-2 font-normal">Status</th>
                <th scope="col" className="border-b border-rule px-2.5 py-2 font-normal">Last successful fetch</th>
              </tr>
            </thead>
            <tbody>
              {toRows(list).map((r) => (
                <tr key={r.key} className="hover:bg-surface">
                  <td className="border-b border-rule px-2.5 py-2">
                    <a href={r.homepage_url} target="_blank" rel="noopener noreferrer" className="link">{r.name}</a>
                  </td>
                  <td className="border-b border-rule px-2.5 py-2 text-muted-strong">{methodLabel(r)}</td>
                  <td className="border-b border-rule px-2.5 py-2">{RELIABILITY[r.reliability] ?? r.reliability}</td>
                  <td className="border-b border-rule px-2.5 py-2">
                    {r.state === "inactive" ? (
                      <Tag tone={{ bg: "#F1F1EF", fg: "#55534E", dot: "#A6A299" }}>Not active</Tag>
                    ) : r.state === "working" ? (
                      <Tag tone={{ bg: "#EDF3EC", fg: "#2F5E3F", dot: "#4F9768" }}>Working</Tag>
                    ) : r.state === "failed" ? (
                      <Tag tone={{ bg: "#FDEBEC", fg: "#9F2F2D", dot: "#E03E3E" }}>Last fetch failed</Tag>
                    ) : (
                      <Tag tone={{ bg: "#F1F1EF", fg: "#55534E", dot: "#A6A299" }}>Not fetched yet</Tag>
                    )}
                  </td>
                  <td className="mono border-b border-rule px-2.5 py-2 text-[0.8125rem] text-muted-strong">{r.last_success_at ? formatDateTime(r.last_success_at) : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
