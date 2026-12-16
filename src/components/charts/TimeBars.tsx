"use client";

import { scaleBand, scaleLinear } from "d3-scale";
import { useId, useState } from "react";
import { formatCompact, formatDate, formatNumber } from "@/lib/format";
import type { Bucket } from "./buckets";
import { useWidth } from "./useWidth";

export interface TimeValue {
  bucket: Bucket;
  /** null = no data for this period (before records begin, or nothing disclosed). */
  value: number | null;
}

/**
 * Column chart over time. Grey columns, the peak in orange; periods without
 * data are hatched so they read differently from a true zero.
 */
export function TimeBars({
  data,
  height = 220,
  dark = false,
  format = formatNumber,
  unit = "incidents",
  title,
}: {
  data: TimeValue[];
  height?: number;
  dark?: boolean;
  format?: (n: number) => string;
  unit?: string;
  title: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pattern = useId().replace(/:/g, "");
  const margin = { top: 12, right: 4, bottom: 24, left: 40 };
  const innerW = Math.max(0, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;
  const max = Math.max(1, ...data.map((d) => d.value ?? 0));
  const peak = data.reduce((best, d, i) => ((d.value ?? -1) > (data[best]?.value ?? -1) ? i : best), 0);
  const x = scaleBand<number>().domain(data.map((_, i) => i)).range([0, innerW]).paddingInner(data.length > 60 ? 0.15 : 0.3);
  const y = scaleLinear().domain([0, max]).nice(4).range([innerH, 0]);
  const ticks = y.ticks(4);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 64))));
  const ink = dark ? "#FFFFFF" : "#37352F";
  const grey = dark ? "#BBBBBB" : "#C9C7C2";
  const h = hover !== null ? data[hover] : null;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title} className="block overflow-visible">
          <defs>
            <pattern id={pattern} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" stroke={grey} strokeOpacity="0.45" strokeWidth="1" />
            </pattern>
          </defs>
          <g transform={`translate(${margin.left},${margin.top})`}>
            {ticks.map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line x1={0} x2={innerW} stroke={ink} strokeOpacity={t === 0 ? 0.6 : 0.1} />
                <text x={-8} dy="0.32em" textAnchor="end" className="mono" fontSize={10} fill={grey}>
                  {formatCompact(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const bx = x(i) ?? 0;
              const bw = Math.max(1, x.bandwidth());
              if (d.value === null) {
                return <rect key={d.bucket.key} x={bx} y={0} width={bw} height={innerH} fill={`url(#${pattern})`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
              }
              const top = y(d.value);
              return (
                <g key={d.bucket.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={bx} y={0} width={bw} height={innerH} fill="transparent" />
                  <rect
                    x={bx}
                    y={d.value === 0 ? innerH - 1 : top}
                    width={bw}
                    height={d.value === 0 ? 1 : innerH - top}
                    fill={i === peak && d.value > 0 ? "#E03E3E" : hover === i ? "#2383E2" : grey}
                  />
                </g>
              );
            })}
            {data.map((d, i) =>
              i % labelEvery === 0 ? (
                <text key={d.bucket.key} x={(x(i) ?? 0) + x.bandwidth() / 2} y={innerH + 16} textAnchor="middle" className="mono" fontSize={10} fill={grey}>
                  {d.bucket.label}
                </text>
              ) : null,
            )}
          </g>
        </svg>
      )}
      {h && (
        <div
          className={`pointer-events-none absolute top-0 z-10 -translate-x-1/2 border px-2.5 py-1.5 text-[0.8125rem] ${dark ? "border-paper/30 bg-ink text-paper" : "rounded-md border-rule bg-paper shadow-[0_4px_12px_rgba(15,15,15,0.1)]"}`}
          style={{ left: Math.min(Math.max(margin.left + (x(hover!) ?? 0) + x.bandwidth() / 2, 70), width - 70) }}
        >
          <span className="mono block text-[0.6875rem] opacity-70">{formatDate(h.bucket.start)}</span>
          {h.value === null ? "No data for this period" : `${format(h.value)} ${unit}`}
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.bucket.key}>
              <th scope="row">{formatDate(d.bucket.start)}</th>
              <td>{d.value === null ? "No data" : format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
