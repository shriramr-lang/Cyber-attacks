"use client";

import { geoNaturalEarth1, geoPath, type GeoPermissibleObjects } from "d3-geo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { countryByCode, countryByNumeric } from "@/lib/countries";
import { formatNumber, plural } from "@/lib/format";
import { loadIndex } from "@/lib/index-data";

type Shape = { id: string | null; d: string; code: string | null; name: string };

/**
 * Neutral world map with understated orange markers (one per country, sized by
 * the number of reported incidents). Clicking a country opens the database
 * filtered to it.
 */
export function WorldMap() {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [topo, setTopo] = useState<Topology | null>(null);
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const [unlocated, setUnlocated] = useState(0);
  const [error, setError] = useState(false);
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([import("world-atlas/countries-110m.json"), loadIndex()])
      .then(([atlas, index]) => {
        if (!live) return;
        setTopo(atlas.default as unknown as Topology);
        const m = new Map<string, number>();
        let none = 0;
        for (const e of index.entries) {
          if (e.country) m.set(e.country, (m.get(e.country) ?? 0) + 1);
          else none++;
        }
        setCounts(m);
        setUnlocated(none);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((items) => setWidth(Math.round(items[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = Math.round(width * 0.5);
  const geo = useMemo(() => {
    if (!topo || !width) return null;
    const collection = feature(topo, topo.objects.countries as GeometryCollection);
    const features = collection.features.filter((f) => f.id !== "010"); // no Antarctica
    const projection = geoNaturalEarth1().fitExtent([[4, 4], [width - 4, height - 4]], { type: "FeatureCollection", features } as GeoPermissibleObjects);
    const path = geoPath(projection);
    const shapes: Shape[] = features.map((f) => {
      const c = f.id !== undefined ? countryByNumeric(Number(f.id)) : null;
      return { id: f.id !== undefined ? String(f.id) : null, d: path(f) ?? "", code: c?.code ?? null, name: c?.name ?? String((f.properties as { name?: string } | null)?.name ?? "") };
    });
    return { shapes, projection };
  }, [topo, width, height]);

  const markers = useMemo(() => {
    if (!geo || !counts) return [];
    const max = Math.max(1, ...counts.values());
    const rMax = Math.max(10, Math.min(26, width / 40));
    return [...counts]
      .map(([code, n]) => {
        const c = countryByCode(code);
        if (!c || c.lat === null || c.lng === null) return null;
        const p = geo.projection([c.lng, c.lat]);
        if (!p) return null;
        return { code, name: c.name, n, x: p[0], y: p[1], r: Math.max(2.5, Math.sqrt(n / max) * rMax) };
      })
      .filter((m): m is NonNullable<typeof m> => m !== null)
      .sort((a, b) => b.n - a.n);
  }, [geo, counts, width]);

  const top = markers.slice(0, 8);
  const total = counts ? [...counts.values()].reduce((a, b) => a + b, 0) : 0;
  const hovered = hover ? { ...hover, country: countryByCode(hover.code), n: counts?.get(hover.code) ?? 0 } : null;
  const open = (code: string) => router.push(`/database?country=${code}`);

  return (
    <div className="grid gap-10 lg:grid-cols-12">
      <div ref={wrapRef} className="relative lg:col-span-9">
        {error && <p className="py-20 text-center text-sm text-muted">The map could not be loaded.</p>}
        {!error && (!geo || !counts) && <div style={{ height: height || 300 }} aria-hidden="true" />}
        {geo && counts && (
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`World map of reported incidents by country. ${markers.length} countries have at least one incident.`}
            className="block"
          >
            <g>
              {geo.shapes.map((s, i) => {
                const n = s.code ? counts.get(s.code) ?? 0 : 0;
                return (
                  <path
                    key={s.id ?? i}
                    d={s.d}
                    fill={n ? "#333333" : "#2B2B2B"}
                    stroke="#3E3E3E"
                    strokeWidth={0.5}
                    className={n ? "cursor-pointer transition-[fill] hover:fill-[#3C3C3C]" : ""}
                    onClick={n && s.code ? () => open(s.code!) : undefined}
                    onMouseMove={n && s.code ? (e) => setHover({ code: s.code!, ...rel(e, wrapRef.current) }) : undefined}
                    onMouseLeave={() => setHover(null)}
                  >
                    <title>{s.name}</title>
                  </path>
                );
              })}
            </g>
            <g>
              {markers.map((m) => (
                <a
                  key={m.code}
                  href={`/database?country=${m.code}`}
                  aria-label={`${m.name}: ${plural(m.n, "incident")}`}
                  onClick={(e) => {
                    e.preventDefault();
                    open(m.code);
                  }}
                  onMouseMove={(e) => setHover({ code: m.code, ...rel(e, wrapRef.current) })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ code: m.code, x: m.x, y: m.y })}
                  onBlur={() => setHover(null)}
                  className="cursor-pointer outline-none"
                >
                  <circle cx={m.x} cy={m.y} r={m.r} fill="#F15A24" fillOpacity={hover?.code === m.code ? 0.95 : 0.72} />
                  <circle cx={m.x} cy={m.y} r={m.r} fill="none" stroke="#F15A24" strokeOpacity={0.9} strokeWidth={hover?.code === m.code ? 1.5 : 0.75} />
                </a>
              ))}
            </g>
          </svg>
        )}
        {hovered && hovered.country && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] border border-paper/30 bg-ink px-3 py-2 text-sm text-paper"
            style={{ left: hovered.x, top: hovered.y }}
            role="tooltip"
          >
            <span className="font-medium">{hovered.country.name}</span>
            <span className="mono ml-2 text-paper/70">{formatNumber(hovered.n)}</span>
          </div>
        )}
      </div>

      <div className="lg:col-span-3">
        <p className="label text-muted">Most reported countries</p>
        {counts && top.length === 0 && <p className="mt-4 text-sm text-muted">No incidents with a known location yet.</p>}
        <ol className="mt-4 divide-y divide-rule-dark border-y border-rule-dark">
          {top.map((m, i) => (
            <li key={m.code}>
              <Link href={`/database?country=${m.code}`} className="group flex items-baseline justify-between gap-3 py-2.5 text-sm hover:text-accent">
                <span className="flex items-baseline gap-3">
                  <span className="mono text-[0.6875rem] text-muted">{String(i + 1).padStart(2, "0")}</span>
                  {m.name}
                </span>
                <span className="mono text-paper/80 group-hover:text-accent">{formatNumber(m.n)}</span>
              </Link>
            </li>
          ))}
        </ol>
        {counts && (
          <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted">
            {plural(markers.length, "country", "countries")} · {plural(total, "located incident")}
            {unlocated > 0 && <> · {formatNumber(unlocated)} without a disclosed location</>}. Marker area is proportional to the number of
            reported incidents. Click a country to filter the database.
          </p>
        )}
      </div>
    </div>
  );
}

function rel(e: React.MouseEvent, el: HTMLElement | null) {
  const r = el?.getBoundingClientRect();
  return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
}
