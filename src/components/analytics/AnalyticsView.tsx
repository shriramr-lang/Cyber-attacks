"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { byAccess, byActor, byCategory, byCountry, byIndustry, coverageStart, disclosedSeries, timeSeries } from "@/lib/aggregate";
import { countryName } from "@/lib/countries";
import { formatCompact, formatDate, formatNumber, formatUsd, plural } from "@/lib/format";
import { filterByRange, loadIndex, RANGES, type RangeKey } from "@/lib/index-data";
import { CATEGORY_LABEL } from "@/lib/taxonomy";
import type { IndexEntry } from "@/lib/types";
import { BarList } from "../charts/BarList";
import { TimeBars } from "../charts/TimeBars";
import { RangeSwitch } from "../Trends";

export function AnalyticsView() {
  const [all, setAll] = useState<IndexEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [range, setRange] = useState<RangeKey>("12m");

  useEffect(() => {
    let live = true;
    loadIndex().then((r) => live && setAll(r.entries)).catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const v = useMemo(() => {
    if (!all) return null;
    const coverage = coverageStart(all);
    const e = filterByRange(all, range);
    const affected = e.filter((x) => x.affected !== null);
    const financial = e.filter((x) => x.financial !== null);
    const orgs = new Map<string, { org: string; n: number; latest: string }>();
    for (const x of e) {
      const cur = orgs.get(x.orgId);
      if (cur) {
        cur.n++;
        if (x.reported > cur.latest) cur.latest = x.reported;
      } else orgs.set(x.orgId, { org: x.org, n: 1, latest: x.reported });
    }
    return {
      coverage,
      e,
      series: timeSeries(e, range, coverage),
      industries: byIndustry(e, 10),
      countries: byCountry(e, 10),
      categories: byCategory(e),
      actors: byActor(e, 10),
      access: byAccess(e),
      largest: [...affected].sort((a, b) => (b.affected ?? 0) - (a.affected ?? 0)).slice(0, 10),
      affectedCount: affected.length,
      financialSeries: disclosedSeries(e, range, coverage, (x) => x.financial),
      financialCount: financial.length,
      financialTotal: financial.reduce((s, x) => s + (x.financial ?? 0), 0),
      repeat: [...orgs.values()].filter((o) => o.n > 1).sort((a, b) => b.n - a.n || b.latest.localeCompare(a.latest)).slice(0, 12),
      organisations: orgs.size,
      countries_n: new Set(e.map((x) => x.country).filter(Boolean)).size,
      confirmed: e.filter((x) => x.verification === "confirmed").length,
    };
  }, [all, range]);

  if (error) return <p className="py-16 text-muted-strong">The analytics data could not be loaded. Please try again later.</p>;
  const rangeLabel = RANGES.find((r) => r.key === range)!.label.toLowerCase();

  return (
    <div>
      <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 border-b border-rule bg-paper/95 px-4 py-4 backdrop-blur sm:mx-0 sm:flex-row sm:items-center sm:justify-between sm:px-0">
        <p className="mono text-[0.8125rem] text-muted-strong">
          {v ? (range === "all" ? (v.coverage ? `All records since ${formatDate(v.coverage)}` : "All records") : `Reported in the last ${rangeLabel}`) : "Loading…"}
        </p>
        <RangeSwitch value={range} onChange={setRange} label="Date range" />
      </div>

      {v && v.e.length === 0 && (
        <p className="border-b border-rule py-16 text-muted-strong">
          {all && all.length === 0
            ? "No incidents have been published yet, so there is nothing to chart. Charts are generated only from real records."
            : "No incidents were reported in this period. Try a longer date range."}
        </p>
      )}

      {v && v.e.length > 0 && (
        <>
          <dl className="grid grid-cols-2 border-b border-rule md:grid-cols-4">
            <Stat label="Incidents" value={formatNumber(v.e.length)} />
            <Stat label="Organisations" value={formatNumber(v.organisations)} />
            <Stat label="Countries" value={formatNumber(v.countries_n)} />
            <Stat label="Confirmed" value={`${Math.round((v.confirmed / v.e.length) * 100)}%`} />
          </dl>

          <div className="mt-14 grid gap-x-14 gap-y-16 lg:grid-cols-2">
            <Chart n="01" title="Cyberattacks reported over time" wide
              note={v.coverage ? `Records begin ${formatDate(v.coverage)}.${v.series.some((d) => d.value === null) ? " Hatched periods are before records begin and have no data." : ""}` : undefined}>
              <TimeBars data={v.series} title="Cyberattacks reported over time" height={260} />
            </Chart>

            <Chart n="02" title="Most targeted industries" note={v.industries.missing ? `${plural(v.industries.missing, "incident")} with industry not disclosed are not shown.` : undefined}>
              <BarList items={v.industries.items} title="Most targeted industries" />
            </Chart>

            <Chart n="03" title="Countries with the most reported incidents" note={v.countries.missing ? `${plural(v.countries.missing, "incident")} with location not disclosed are not shown.` : undefined}>
              <BarList items={v.countries.items} title="Countries with the most reported incidents" />
            </Chart>

            <Chart n="04" title="Most common attack categories">
              <BarList items={v.categories} title="Most common attack categories" />
            </Chart>

            <Chart n="05" title="How attackers got in"
              note={`The way in was disclosed for ${formatNumber(v.e.length - v.access.missing)} of ${plural(v.e.length, "incident")} (${pct(v.e.length - v.access.missing, v.e.length)}). Only stated methods are counted.`}>
              <BarList items={v.access.items} title="How attackers got in" empty="No incidents in this period disclose how the attackers got in." />
            </Chart>

            <Chart n="06" title="Most frequently reported threat actors"
              note={`${plural(v.actors.unattributed, "incident")} (${pct(v.actors.unattributed, v.e.length)}) have no publicly reported attribution. Claims by criminal groups are counted as reported. They are not confirmed.`}>
              <BarList items={v.actors.items} title="Most frequently reported threat actors" empty="No incidents in this period have a publicly reported attribution." />
            </Chart>

            <Chart n="07" title="Largest reported breaches by affected individuals"
              note={`The number of people affected was disclosed for ${formatNumber(v.affectedCount)} of ${plural(v.e.length, "incident")} (${pct(v.affectedCount, v.e.length)}).`}>
              {v.largest.length ? (
                <ol className="border-t border-rule">
                  {v.largest.map((x, i) => (
                    <li key={x.id} className="border-b border-rule">
                      <Link href={`/incidents/${x.slug}`} className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-3 py-2.5 text-sm hover:text-accent">
                        <span className="mono text-[0.75rem] text-muted-strong">{String(i + 1).padStart(2, "0")}</span>
                        <span className="truncate">
                          {x.org} <span className="text-muted-strong">· {CATEGORY_LABEL[x.category]}{x.country ? ` · ${countryName(x.country)}` : ""}</span>
                        </span>
                        <span className={`mono ${i === 0 ? "text-accent" : ""}`}>{formatCompact(x.affected)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-6 text-sm text-muted-strong">No incident in this period disclosed how many people were affected.</p>
              )}
            </Chart>

            <Chart n="08" title="Reported financial impact over time" wide
              note={`Financial impact was disclosed for ${formatNumber(v.financialCount)} of ${plural(v.e.length, "incident")} (${pct(v.financialCount, v.e.length)}), totalling ${formatUsd(v.financialTotal, true)}.${v.financialSeries.some((d) => d.value === null) ? " Hatched periods have no disclosed figures. They do not mean zero losses." : ""} Figures are as reported, in US dollars.`}>
              <TimeBars data={v.financialSeries} title="Reported financial impact over time" format={(n) => formatUsd(n, true)} unit="reported" height={220} />
            </Chart>

            <Chart n="09" title="Organisations with multiple reported incidents" wide>
              {v.repeat.length ? (
                <ul className="grid gap-x-10 border-t border-rule sm:grid-cols-2 lg:grid-cols-3">
                  {v.repeat.map((o) => (
                    <li key={o.org + o.latest} className="border-b border-rule">
                      <Link href={`/database?q=${encodeURIComponent(o.org)}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm hover:text-accent">
                        <span className="truncate">{o.org}</span>
                        <span className="mono shrink-0 text-muted-strong">
                          {o.n}× <span className="text-[0.75rem]">· latest {formatDate(o.latest)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-sm text-muted-strong">No organisation has more than one reported incident in this period.</p>
              )}
            </Chart>
          </div>
        </>
      )}
    </div>
  );
}

function pct(n: number, total: number) {
  return total ? `${Math.round((n / total) * 100)}%` : "0%";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-1 border-rule py-6 pr-6 [&:not(:first-child)]:md:border-l [&:not(:first-child)]:md:pl-6">
      <dt className="label text-muted-strong">{label}</dt>
      <dd className="mono text-3xl tracking-[-0.02em] sm:text-4xl">{value}</dd>
    </div>
  );
}

function Chart({ n, title, note, wide = false, children }: { n: string; title: string; note?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <figure className={wide ? "lg:col-span-2" : ""}>
      <figcaption className="mb-5 flex items-baseline gap-3 border-t border-ink pt-4">
        <span className="label text-muted-strong">{n}</span>
        <span className="text-lg font-medium">{title}</span>
      </figcaption>
      {children}
      {note && <p className="mt-3 max-w-2xl text-[0.8125rem] leading-relaxed text-muted-strong">{note}</p>}
    </figure>
  );
}
