"use client";

import { useEffect, useMemo, useState } from "react";
import { byCategory, byCountry, byIndustry, coverageStart, timeSeries } from "@/lib/aggregate";
import { formatDate, formatNumber, plural } from "@/lib/format";
import { filterByRange, loadIndex, RANGES, type RangeKey } from "@/lib/index-data";
import type { IndexEntry } from "@/lib/types";
import { BarList } from "./charts/BarList";
import { TimeBars } from "./charts/TimeBars";

export function RangeSwitch({ value, onChange, label = "Time range" }: { value: RangeKey; onChange: (r: RangeKey) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {RANGES.map((r) => (
        <button key={r.key} type="button" aria-pressed={value === r.key} onClick={() => onChange(r.key)} title={r.label}>
          {r.key === "all" ? "All time" : r.key.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/** Homepage trends: over time, industries, countries and categories. */
export function Trends() {
  const [all, setAll] = useState<IndexEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [range, setRange] = useState<RangeKey>("30d");

  useEffect(() => {
    let live = true;
    loadIndex().then((r) => live && setAll(r.entries)).catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const view = useMemo(() => {
    if (!all) return null;
    const coverage = coverageStart(all);
    const entries = filterByRange(all, range);
    return {
      coverage,
      entries,
      series: timeSeries(entries, range, coverage),
      industries: byIndustry(entries, 6),
      countries: byCountry(entries, 6),
      categories: byCategory(entries).slice(0, 6),
    };
  }, [all, range]);

  return (
    <div>
      <div className="flex flex-col gap-3 pb-8 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="mono text-[0.8125rem] text-muted-strong">
          {view ? `${plural(view.entries.length, "incident")} reported in this period` : error ? "Trends could not be loaded." : "Loading…"}
        </p>
        <RangeSwitch value={range} onChange={setRange} />
      </div>
      {view && (
        <div className="grid gap-x-12 gap-y-12 lg:grid-cols-3">
          <figure className="lg:col-span-3">
            <figcaption className="label mb-4 text-muted-strong">Reported cyberattacks over time</figcaption>
            <TimeBars data={view.series} title="Reported cyberattacks over time" />
            {view.coverage && (
              <p className="mt-2 text-[0.8125rem] text-muted-strong">
                Records begin {formatDate(view.coverage)}.
                {view.series.some((d) => d.value === null) && " Hatched periods are before records begin: no data, not zero."}
              </p>
            )}
          </figure>
          <figure>
            <figcaption className="label mb-4 text-muted-strong">Most targeted industries</figcaption>
            <BarList items={view.industries.items} title="Most targeted industries" />
            {view.industries.missing > 0 && <Missing n={view.industries.missing} what="industry" />}
          </figure>
          <figure>
            <figcaption className="label mb-4 text-muted-strong">Most affected countries</figcaption>
            <BarList items={view.countries.items} title="Most affected countries" />
            {view.countries.missing > 0 && <Missing n={view.countries.missing} what="country" />}
          </figure>
          <figure>
            <figcaption className="label mb-4 text-muted-strong">Attack categories</figcaption>
            <BarList items={view.categories} title="Attack categories" />
          </figure>
        </div>
      )}
    </div>
  );
}

function Missing({ n, what }: { n: number; what: string }) {
  return (
    <p className="mt-3 text-[0.8125rem] text-muted-strong">
      + {formatNumber(n)} with {what} not disclosed
    </p>
  );
}
