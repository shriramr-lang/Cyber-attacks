"use client";

import { quadtree, type Quadtree } from "d3-quadtree";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countryName } from "@/lib/countries";
import { formatDate, formatNumber, NOT_DISCLOSED } from "@/lib/format";
import { filterByRange, loadIndex, RANGES, type RangeKey } from "@/lib/index-data";
import { CategoryTag, StatusTag } from "@/components/Tag";
import { CATEGORY_LABEL, INDUSTRIES, industryName } from "@/lib/taxonomy";
import type { IndexEntry } from "@/lib/types";
import { computeLayout, type CloudLayout, type CloudNode, type GroupBy } from "./layout";

const INK = "#37352F";
const ACCENT = "#E03E3E";
const PAPER = "#FFFFFF";
const CONFIRMED = "#37352F";
const REPORTED = "#ACABA6";
const LABEL = "#37352F";

type Status = "loading" | "ready" | "error";

export function CyberCloud() {
  const [entries, setEntries] = useState<IndexEntry[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [configured, setConfigured] = useState(true);
  const [range, setRange] = useState<RangeKey>("all");
  const [industry, setIndustry] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("category");

  useEffect(() => {
    let live = true;
    loadIndex()
      .then((r) => {
        if (!live) return;
        setEntries(r.entries);
        setConfigured(r.configured);
        setStatus("ready");
      })
      .catch(() => live && setStatus("error"));
    return () => {
      live = false;
    };
  }, []);

  const filtered = useMemo(() => {
    let list = filterByRange(entries, range);
    if (groupBy === "category" && industry) list = list.filter((e) => e.industry === industry);
    return list;
  }, [entries, range, industry, groupBy]);

  const industryOptions = useMemo(
    () => optionCounts(entries, (e) => e.industry, (s) => industryName(s) ?? s, INDUSTRIES.map((i) => i.slug)),
    [entries],
  );
  const active = range !== "all" || (groupBy === "category" && industry !== "");
  const reset = () => {
    setRange("all");
    setIndustry("");
  };

  return (
    <div>
      <div className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="seg" role="group" aria-label="Group the circles by">
            {GROUPS.map((g) => (
              <button key={g.key} type="button" aria-pressed={groupBy === g.key} onClick={() => setGroupBy(g.key)}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Date reported">
            {RANGES.map((r) => (
              <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
                {r.key === "all" ? "All" : r.key.toUpperCase()}
              </button>
            ))}
          </div>
          {groupBy === "category" && (
            <>
              <label className="sr-only" htmlFor="cloud-industry">Industry</label>
              <select id="cloud-industry" className="field max-w-[13rem]" value={industry} data-active={industry !== ""}
                onChange={(e) => setIndustry(e.target.value)}>
                <option value="">All industries</option>
                {industryOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label} ({o.count})</option>
                ))}
              </select>
            </>
          )}
          {active && (
            <button type="button" className="btn btn-quiet" onClick={reset}>
              Reset
            </button>
          )}
        </div>
        {status === "ready" && entries.length > 0 && (
          <p className="mono text-[0.8125rem] text-muted-strong">
            Showing {formatNumber(filtered.length)} of {formatNumber(entries.length)} incidents
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-rule py-2 text-[0.8125rem] md:flex-row md:items-center md:justify-between">
        <Legend />
        <p className="text-muted-strong">Hover a circle to see what happened. Click to open the record.</p>
      </div>

      {status === "loading" && <Frame>Loading the cloud…</Frame>}
      {status === "error" && <Frame>The incident index could not be loaded. Please try again later.</Frame>}
      {status === "ready" && !configured && <Frame>Not connected to a database yet, so there are no incidents to show.</Frame>}
      {status === "ready" && configured && entries.length === 0 && (
        <Frame>
          No incidents have been published yet. The cloud grows by one node for every sourced incident the daily pipeline publishes.
        </Frame>
      )}
      {status === "ready" && entries.length > 0 && filtered.length === 0 && (
        <Frame>
          No incidents match these filters.{" "}
          <button type="button" className="link" onClick={reset}>Reset filters</button>
        </Frame>
      )}
      {status === "ready" && filtered.length > 0 && <CloudCanvas entries={filtered} groupBy={groupBy} />}
    </div>
  );
}

const GROUPS: { key: GroupBy; label: string }[] = [
  { key: "category", label: "Type of attack" },
  { key: "industry", label: "Industry" },
];

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[320px] items-center justify-center border border-rule px-6 text-center text-sm text-muted-strong md:min-h-[420px]">
      <p className="max-w-md">{children}</p>
    </div>
  );
}

function Legend() {
  const item = (swatch: React.ReactNode, text: string) => (
    <li className="flex items-center gap-2">
      <svg width="12" height="12" aria-hidden="true">{swatch}</svg>
      {text}
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Legend">
      <li className="font-bold">Each circle is one attack.</li>
      {item(<circle cx="6" cy="6" r="5" fill={CONFIRMED} />, "Confirmed")}
      {item(<circle cx="6" cy="6" r="5" fill={REPORTED} />, "Reported")}
      {item(<circle cx="6" cy="6" r="4.5" fill="none" stroke={CONFIRMED} />, "Alleged")}
      {item(<circle cx="6" cy="6" r="5" fill={ACCENT} />, "Critical severity")}
      <li>Bigger circle: more severe</li>
    </ul>
  );
}

function optionCounts(
  entries: IndexEntry[],
  pick: (e: IndexEntry) => string | null,
  label: (v: string) => string,
  order?: string[],
) {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const v = pick(e);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const list = [...counts].map(([value, count]) => ({ value, count, label: label(value) }));
  if (order) list.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
  else list.sort((a, b) => a.label.localeCompare(b.label));
  return list;
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------
function CloudCanvas({ entries, groupBy }: { entries: IndexEntry[]; groupBy: GroupBy }) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const treeRef = useRef<Quadtree<CloudNode> | null>(null);
  const [width, setWidth] = useState(0);
  const [fit, setFit] = useState<number | undefined>(undefined);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false); // touch: tooltip stays open with a link
  const [entered, setEntered] = useState(false);
  const lastPointer = useRef<string>("mouse");
  const reducedMotion = usePrefersReducedMotion();

  // Track container width (layout is recomputed only when it actually changes).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let frame = 0;
    const ro = new ResizeObserver((items) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(Math.round(items[0].contentRect.width)));
    });
    ro.observe(el);
    // Room left below the cloud's top edge on first view, so the whole cloud fits without scrolling.
    const top = el.getBoundingClientRect().top + window.scrollY;
    setFit(Math.round(window.innerHeight - top - 16));
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  const layout = useMemo<CloudLayout | null>(() => (width ? computeLayout(entries, groupBy, width, fit) : null), [entries, groupBy, width, fit]);

  // Keyboard order: most recently reported first.
  const order = useMemo(
    () => (layout ? layout.nodes.map((_, i) => i).sort((a, b) => layout.nodes[b].entry.reported.localeCompare(layout.nodes[a].entry.reported)) : []),
    [layout],
  );

  // Draw the static base layer (nodes, labels) with an entrance animation.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!layout || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = layout.width * dpr;
    canvas.height = layout.height * dpr;
    canvas.style.height = `${layout.height}px`;
    const base = (baseRef.current ??= document.createElement("canvas"));
    base.width = canvas.width;
    base.height = canvas.height;
    treeRef.current = quadtree<CloudNode>().x((n) => n.x).y((n) => n.y).addAll(layout.nodes);
    setHover(null);
    setPinned(false);

    const ctx = canvas.getContext("2d")!;
    const bctx = base.getContext("2d")!;
    const duration = reducedMotion ? 0 : layout.nodes.length > 4000 ? 700 : 1100;
    const start = performance.now();
    let raf = 0;
    setEntered(duration === 0);

    const frame = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      drawBase(bctx, layout, dpr, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      if (t < 1) raf = requestAnimationFrame(frame);
      else setEntered(true);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [layout, reducedMotion]);

  // Overlay: a ring around the hovered node.
  useEffect(() => {
    const canvas = canvasRef.current;
    const base = baseRef.current;
    if (!layout || !canvas || !base || !entered) return;
    const dpr = canvas.width / layout.width;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    if (hover === null) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = layout.nodes[hover];
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 3, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [hover, layout, entered]);

  const pick = useCallback(
    (clientX: number, clientY: number): number | null => {
      const canvas = canvasRef.current;
      const tree = treeRef.current;
      if (!canvas || !tree || !layout) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const found = tree.find(x, y, 24);
      if (!found) return null;
      const d = Math.hypot(found.x - x, found.y - y);
      return d <= Math.max(found.r + 4, 7) ? layout.nodes.indexOf(found) : null;
    },
    [layout],
  );

  const node = layout && hover !== null ? layout.nodes[hover] : null;

  return (
    <div ref={wrapRef} className="relative min-h-[300px] select-none border-y border-rule">
      {layout && (
      <canvas
        ref={canvasRef}
        className={`block w-full outline-none ${node ? "cursor-pointer" : ""}`}
        style={{ height: layout.height }}
        tabIndex={0}
        role="img"
        aria-label={`The Cyber Cloud: ${layout.nodes.length} incidents grouped by ${groupBy === "industry" ? "industry" : "type of attack"}. Use the arrow keys to move between incidents and Enter to open one.`}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" && !pinned) setHover(pick(e.clientX, e.clientY));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !pinned) setHover(null);
        }}
        onClick={(e) => {
          const i = pick(e.clientX, e.clientY);
          if (i === null) {
            setHover(null);
            setPinned(false);
            return;
          }
          const touch = lastPointer.current !== "mouse";
          if (touch && !(pinned && hover === i)) {
            setHover(i);
            setPinned(true);
            return;
          }
          router.push(`/incidents/${layout.nodes[i].entry.slug}`);
        }}
        onKeyDown={(e) => {
          if (!order.length) return;
          const pos = hover === null ? -1 : order.indexOf(hover);
          if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            e.preventDefault();
            setHover(order[(pos + 1) % order.length]);
            setPinned(true);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault();
            setHover(order[(pos - 1 + order.length) % order.length]);
            setPinned(true);
          } else if (e.key === "Enter" && hover !== null) {
            router.push(`/incidents/${layout.nodes[hover].entry.slug}`);
          } else if (e.key === "Escape") {
            setHover(null);
            setPinned(false);
          }
        }}
        onBlur={() => {
          if (pinned) {
            setPinned(false);
            setHover(null);
          }
        }}
      />
      )}
      {node && layout && <Tooltip node={node} layout={layout} pinned={pinned} />}
      <p className="sr-only" aria-live="polite">
        {node ? `${node.entry.org}, ${countryName(node.entry.country) ?? "country not disclosed"}, ${CATEGORY_LABEL[node.entry.category]}, reported ${formatDate(node.entry.reported)}.` : ""}
      </p>
    </div>
  );
}

function Tooltip({ node, layout, pinned }: { node: CloudNode; layout: CloudLayout; pinned: boolean }) {
  const e = node.entry;
  const left = Math.min(Math.max(node.x, 130), layout.width - 130);
  const above = node.y > 150;
  return (
    <div
      className="pointer-events-none absolute z-10 w-[260px] -translate-x-1/2 rounded-md border border-rule bg-paper p-3 text-left shadow-[0_8px_24px_rgba(15,15,15,0.12)]"
      style={{ left, top: above ? node.y - node.r - 10 : node.y + node.r + 10, transform: `translate(-50%, ${above ? "-100%" : "0"})` }}
      role="tooltip"
    >
      <p className="label text-muted-strong">{e.id}</p>
      <p className="mt-1 font-medium leading-snug">{e.org}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem]">
        <dt className="text-muted-strong">Country</dt>
        <dd>{countryName(e.country) ?? NOT_DISCLOSED}</dd>
        <dt className="text-muted-strong">{e.attack ? "Attack" : "Reported"}</dt>
        <dd className="mono">{formatDate(e.attack ?? e.reported)}</dd>
        <dt className="text-muted-strong">Attack type</dt>
        <dd><CategoryTag category={e.category} /></dd>
        <dt className="text-muted-strong">Status</dt>
        <dd><StatusTag status={e.verification} /></dd>
      </dl>
      {pinned && (
        <Link href={`/incidents/${e.slug}`} className="pointer-events-auto label mt-3 inline-block">
          Open record
        </Link>
      )}
    </div>
  );
}

/** Draws nodes and group labels. `t` (0..1) drives the entrance animation. */
function drawBase(ctx: CanvasRenderingContext2D, layout: CloudLayout, dpr: number, t: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const groupCentres = layout.groups.map((g) => ({ x: g.x, y: g.y + g.r }));
  const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const progress = (i: number) => {
    if (t >= 1) return 1;
    const n = layout.nodes[i];
    const g = groupCentres[n.group];
    const d = Math.min(1, Math.hypot(n.x - g.x, n.y - g.y) / (layout.groups[n.group].r || 1));
    return ease((t - d * 0.45 - (n.group % 6) * 0.03) / 0.5);
  };
  const pos = (i: number, p: number) => {
    const n = layout.nodes[i];
    const g = groupCentres[n.group];
    return { x: g.x + (n.x - g.x) * p, y: g.y + (n.y - g.y) * p };
  };

  // Nodes, batched by style for speed.
  const batches: Record<"confirmed" | "reported" | "alleged" | "critical" | "criticalRing", number[]> = {
    confirmed: [], reported: [], alleged: [], critical: [], criticalRing: [],
  };
  layout.nodes.forEach((n, i) => {
    const e = n.entry;
    if (e.severity === "critical") (e.verification === "alleged" ? batches.criticalRing : batches.critical).push(i);
    else batches[e.verification].push(i);
  });
  const fill = (ids: number[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const i of ids) {
      const p = progress(i);
      if (p <= 0) continue;
      const { x, y } = pos(i, p);
      const r = layout.nodes[i].r * p;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  const ring = (ids: number[], color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.fillStyle = PAPER;
    for (const i of ids) {
      const p = progress(i);
      if (p <= 0) continue;
      const { x, y } = pos(i, p);
      const r = Math.max(0.5, layout.nodes[i].r * p - 0.5);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };
  fill(batches.reported, REPORTED);
  fill(batches.confirmed, CONFIRMED);
  ring(batches.alleged, CONFIRMED);
  fill(batches.critical, ACCENT);
  ring(batches.criticalRing, ACCENT);

  // Group labels.
  ctx.globalAlpha = ease(t * 1.5);
  ctx.fillStyle = LABEL;
  ctx.font = `500 10px ${getComputedStyle(document.body).getPropertyValue("--font-plex-mono") || "monospace"}, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (const l of labelPlacements(ctx, layout)) ctx.fillText(l.text, l.x, l.y);
  ctx.globalAlpha = 1;
}

const labelCache = new WeakMap<CloudLayout, { text: string; x: number; y: number }[]>();

/**
 * Labels go above each group; if that collides with another label or with
 * nodes of a neighbouring group, try below; otherwise leave it out (the
 * tooltip still names the group). Computed once per layout.
 */
function labelPlacements(ctx: CanvasRenderingContext2D, layout: CloudLayout) {
  const cached = labelCache.get(layout);
  if (cached) return cached;
  const out: { text: string; x: number; y: number }[] = [];
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const hitsNodes = (b: { x0: number; x1: number; y0: number; y1: number }, own: number) =>
    layout.nodes.some((n) => n.group !== own && n.x + n.r > b.x0 && n.x - n.r < b.x1 && n.y + n.r > b.y0 && n.y - n.r < b.y1);
  layout.groups.forEach((g, gi) => {
    const text = `${g.label}  ${g.count}`;
    const half = ctx.measureText(text).width / 2 + 4;
    const x = Math.min(Math.max(g.x, half), layout.width - half);
    for (const baseline of [Math.max(14, g.y - 6), g.bottom + 16]) {
      if (baseline > layout.height - 2) continue;
      const box = { x0: x - half, x1: x + half, y0: baseline - 12, y1: baseline + 2 };
      const clash = placed.some((p) => p.x0 < box.x1 && p.x1 > box.x0 && p.y0 < box.y1 && p.y1 > box.y0) || hitsNodes(box, gi);
      if (!clash) {
        placed.push(box);
        out.push({ text, x, y: baseline });
        break;
      }
    }
  });
  labelCache.set(layout, out);
  return out;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}
