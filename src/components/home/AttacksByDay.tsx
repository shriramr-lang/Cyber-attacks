"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { countryName } from "@/lib/countries";
import { formatDate, formatNumber, NOT_DISCLOSED } from "@/lib/format";
import { loadIndex } from "@/lib/index-data";
import { CategoryTag, StatusTag } from "@/components/Tag";
import { CATEGORY_LABEL } from "@/lib/taxonomy";
import type { AttackCategory, IndexEntry } from "@/lib/types";
import { useWidth } from "@/components/charts/useWidth";

const DAYS = 30;
const DAY_MS = 86_400_000;
const INK = "#37352F";
const MUTED = "#73726E";
const GRID = "#E9E9E7";
const COLUMN_HOVER = "#F1F1EF";
/** Tallest the stack may grow before the squares shrink to fit. */
const MAX_PLOT_HEIGHT = 340;
const MAX_PITCH = 22;
const MIN_PITCH = 6;
const GAP = 2;
const AXIS = { left: 26, bottom: 26, top: 6 };

type Group = "data_breach" | "ransomware" | "rest";

// Two hues checked for colour-blind separation; everything else folds into grey.
const GROUPS: { key: Group; label: string; color: string }[] = [
  { key: "data_breach", label: "Data breach", color: "#E8873A" },
  { key: "ransomware", label: "Ransomware", color: "#9F2F2D" },
  { key: "rest", label: "Other types", color: "#B4B2AC" },
];
const GROUP_INDEX: Record<Group, number> = { data_breach: 0, ransomware: 1, rest: 2 };
const groupOf = (c: AttackCategory): Group => (c === "data_breach" || c === "ransomware" ? c : "rest");

type Status = "loading" | "ready" | "error";
interface Day {
  key: string;
  items: IndexEntry[];
}

export function AttacksByDay() {
  const [entries, setEntries] = useState<IndexEntry[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [configured, setConfigured] = useState(true);
  const [showTable, setShowTable] = useState(false);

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

  const days = useMemo(() => buildDays(entries), [entries]);
  const total = days.reduce((n, d) => n + d.items.length, 0);
  const counts = useMemo(() => {
    const c: Record<Group, number> = { data_breach: 0, ransomware: 0, rest: 0 };
    for (const d of days) for (const e of d.items) c[groupOf(e.category)] += 1;
    return c;
  }, [days]);
  const busiest = days.reduce<Day | null>((best, d) => (d.items.length > (best?.items.length ?? 0) ? d : best), null);

  return (
    <div className="border-t border-rule pt-5">
      <h2 className="text-xl font-bold sm:text-2xl">Every attack reported in the last 30 days</h2>
      <p className="mt-1 max-w-2xl text-[0.9375rem] text-muted-strong">
        Each square is one attack, placed on the day it was reported. Hover over or tap a square to see who was hit.
      </p>

      {status === "loading" && <Frame>Loading the last 30 days…</Frame>}
      {status === "error" && <Frame>The incident index could not be loaded. Please try again later.</Frame>}
      {status === "ready" && !configured && <Frame>Not connected to a database yet, so there are no incidents to show.</Frame>}
      {status === "ready" && configured && total === 0 && <Frame>No attacks have been reported in the last 30 days.</Frame>}

      {status === "ready" && total > 0 && (
        <>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-10">
            <div className="lg:order-last lg:w-[17.5rem] lg:shrink-0">
              <p className="text-[0.9375rem]">
                <span className="mono text-2xl font-semibold">{formatNumber(total)}</span>{" "}
                <span className="text-muted-strong">{total === 1 ? "attack" : "attacks"} in 30 days</span>
              </p>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[0.9375rem] lg:flex-col" aria-label="Key">
                {GROUPS.map((g) => (
                  <li key={g.key} className="flex items-center gap-2">
                    <svg width="12" height="12" aria-hidden="true" className="shrink-0">
                      <rect width="12" height="12" rx="2" fill={g.color} />
                    </svg>
                    <span>{g.label}</span>
                    <span className="mono text-muted-strong">{formatNumber(counts[g.key])}</span>
                  </li>
                ))}
              </ul>
              {busiest && (
                <p className="mt-3 text-[0.875rem] text-muted-strong">
                  Busiest day: {shortDate(busiest.key)}, with {formatNumber(busiest.items.length)}{" "}
                  {busiest.items.length === 1 ? "attack" : "attacks"}.
                </p>
              )}
              <button type="button" className="btn mt-4 hidden lg:inline-flex" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)}>
                {showTable ? "Hide the table" : "Show as a table"}
              </button>
            </div>
            <div className="min-w-0 flex-1 lg:max-w-[43rem]">
              <DayChart days={days} total={total} />
            </div>
          </div>
          <button type="button" className="btn mt-4 lg:hidden" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)}>
            {showTable ? "Hide the table" : "Show as a table"}
          </button>
          {showTable && <DayTable days={days} />}
        </>
      )}
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-5 flex min-h-[280px] items-center justify-center border border-rule px-6 text-center text-sm text-muted-strong">
      <p className="max-w-md">{children}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chart
// ---------------------------------------------------------------------------
interface Pick {
  col: number;
  row: number;
}

function DayChart({ days, total }: { days: Day[]; total: number }) {
  const router = useRouter();
  const [ref, width] = useWidth<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const [sel, setSel] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState(false); // touch and keyboard: tooltip stays open with a link
  const lastPointer = useRef<string>("mouse");

  const maxCount = Math.max(4, ...days.map((d) => d.items.length));
  const pitch = Math.max(
    MIN_PITCH,
    Math.min(MAX_PITCH, Math.floor((width - AXIS.left) / DAYS), Math.floor(MAX_PLOT_HEIGHT / maxCount)),
  );
  const plotW = pitch * DAYS;
  const plotH = pitch * maxCount;
  const svgW = AXIS.left + plotW;
  const svgH = AXIS.top + plotH + AXIS.bottom;
  const size = pitch - GAP;
  const radius = Math.min(3, size / 4);
  const gridStep = maxCount > 30 ? 10 : 5;
  const ticks: number[] = [];
  for (let v = gridStep; v <= maxCount; v += gridStep) ticks.push(v);

  const squareX = (col: number) => AXIS.left + col * pitch + GAP / 2;
  const squareY = (row: number) => AXIS.top + plotH - (row + 1) * pitch + GAP / 2;

  const pickAt = (clientX: number, clientY: number): Pick | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = clientX - rect.left - AXIS.left;
    const y = clientY - rect.top - AXIS.top;
    const col = Math.floor(x / pitch);
    if (col < 0 || col >= DAYS || y < -pitch || y > plotH + AXIS.bottom) return null;
    const n = days[col].items.length;
    if (!n) return null;
    // The whole column is the hit area: the nearest square in it wins.
    const row = Math.min(n - 1, Math.max(0, Math.floor((plotH - y) / pitch)));
    return { col, row };
  };

  const open = (p: Pick) => router.push(`/incidents/${days[p.col].items[p.row].slug}`);

  const step = (from: number, dir: 1 | -1) => {
    for (let c = from + dir; c >= 0 && c < DAYS; c += dir) if (days[c].items.length) return c;
    return null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    const last = step(DAYS, -1);
    const first = step(-1, 1);
    if (last === null || first === null) return;
    const move = (p: Pick) => {
      e.preventDefault();
      setSel(p);
      setPinned(true);
    };
    if (!sel) {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
        move({ col: last, row: days[last].items.length - 1 });
      }
      return;
    }
    const n = days[sel.col].items.length;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const col = step(sel.col, e.key === "ArrowRight" ? 1 : -1);
      if (col !== null) move({ col, row: Math.min(sel.row, days[col].items.length - 1) });
      else e.preventDefault();
    } else if (e.key === "ArrowUp") {
      move({ col: sel.col, row: Math.min(n - 1, sel.row + 1) });
    } else if (e.key === "ArrowDown") {
      move({ col: sel.col, row: Math.max(0, sel.row - 1) });
    } else if (e.key === "Home") {
      move({ col: first, row: 0 });
    } else if (e.key === "End") {
      move({ col: last, row: 0 });
    } else if (e.key === "Enter") {
      open(sel);
    } else if (e.key === "Escape") {
      setSel(null);
      setPinned(false);
    }
  };

  const labelEvery = pitch * 7 >= 44 ? 7 : 14;
  const entry = sel ? days[sel.col].items[sel.row] : null;

  return (
    <div ref={ref} className="relative select-none">
      {width > 0 && (
        <svg
          ref={svgRef}
          width={svgW}
          height={svgH}
          className={`block overflow-visible outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2383e2] ${entry ? "cursor-pointer" : ""}`}
          tabIndex={0}
          role="img"
          aria-label={`Chart of the ${formatNumber(total)} attacks reported in the last 30 days, one square per attack, stacked by day. Use the arrow keys to move between attacks and Enter to open one.`}
          onPointerDown={(e) => {
            lastPointer.current = e.pointerType;
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" && !pinned) setSel(pickAt(e.clientX, e.clientY));
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse" && !pinned) setSel(null);
          }}
          onClick={(e) => {
            const p = pickAt(e.clientX, e.clientY);
            if (!p) {
              setSel(null);
              setPinned(false);
              return;
            }
            const touch = lastPointer.current !== "mouse";
            if (touch && !(pinned && sel?.col === p.col && sel.row === p.row)) {
              setSel(p);
              setPinned(true);
              return;
            }
            open(p);
          }}
          onKeyDown={onKey}
          onBlur={(e) => {
            // Keep the tooltip when focus moves to its own link.
            if (e.relatedTarget instanceof Node && ref.current?.contains(e.relatedTarget)) return;
            if (pinned) {
              setPinned(false);
              setSel(null);
            }
          }}
        >
          {sel && <rect x={AXIS.left + sel.col * pitch} y={AXIS.top} width={pitch} height={plotH} fill={COLUMN_HOVER} />}
          {ticks.map((v) => {
            const y = AXIS.top + plotH - v * pitch;
            return (
              <g key={v}>
                <line x1={AXIS.left} x2={AXIS.left + plotW} y1={y} y2={y} stroke={GRID} strokeWidth={1} />
                <text x={AXIS.left - 6} y={y} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED} className="mono">
                  {v}
                </text>
              </g>
            );
          })}
          {days.map((d, col) =>
            d.items.map((e, row) => (
              <rect
                key={e.id}
                x={squareX(col)}
                y={squareY(row)}
                width={size}
                height={size}
                rx={radius}
                fill={GROUPS[GROUP_INDEX[groupOf(e.category)]].color}
              />
            )),
          )}
          {sel && (
            <rect
              x={squareX(sel.col) - 2}
              y={squareY(sel.row) - 2}
              width={size + 4}
              height={size + 4}
              rx={radius + 1}
              fill="none"
              stroke={INK}
              strokeWidth={1.5}
            />
          )}
          <line x1={AXIS.left} x2={AXIS.left + plotW} y1={AXIS.top + plotH + 0.5} y2={AXIS.top + plotH + 0.5} stroke={INK} strokeOpacity={0.6} />
          {days.map((d, col) => {
            const fromEnd = DAYS - 1 - col;
            if (fromEnd % labelEvery !== 0) return null;
            const x = AXIS.left + col * pitch + pitch / 2;
            const anchor = fromEnd === 0 ? "end" : col === 0 ? "start" : "middle";
            return (
              <g key={d.key}>
                <line x1={x} x2={x} y1={AXIS.top + plotH} y2={AXIS.top + plotH + 4} stroke={INK} strokeOpacity={0.6} />
                <text
                  x={fromEnd === 0 ? AXIS.left + plotW : x}
                  y={AXIS.top + plotH + 18}
                  textAnchor={anchor}
                  fontSize={11}
                  fill={MUTED}
                  className="mono"
                >
                  {fromEnd === 0 ? "Today" : shortDate(d.key)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {entry && sel && (
        <Tooltip
          entry={entry}
          dayCount={days[sel.col].items.length}
          day={days[sel.col].key}
          x={squareX(sel.col) + size / 2}
          y={squareY(sel.row)}
          size={size}
          width={width}
          pinned={pinned}
        />
      )}
      <p className="sr-only" aria-live="polite">
        {entry
          ? `${entry.org}, ${countryName(entry.country) ?? "country not disclosed"}, ${CATEGORY_LABEL[entry.category]}, reported ${formatDate(entry.reported)}.`
          : ""}
      </p>
    </div>
  );
}

function Tooltip({
  entry: e,
  day,
  dayCount,
  x,
  y,
  size,
  width,
  pinned,
}: {
  entry: IndexEntry;
  day: string;
  dayCount: number;
  x: number;
  y: number;
  size: number;
  width: number;
  pinned: boolean;
}) {
  const half = 130;
  const left = Math.min(Math.max(x, half), Math.max(half, width - half));
  const above = y > 170;
  return (
    <div
      className="pointer-events-none absolute z-10 w-[260px] rounded-md border border-rule bg-paper p-3 text-left shadow-[0_8px_24px_rgba(15,15,15,0.12)]"
      style={{ left, top: above ? y - 8 : y + size + 8, transform: `translate(-50%, ${above ? "-100%" : "0"})` }}
      role="tooltip"
    >
      <p className="label text-muted-strong">
        {shortDate(day)}: {formatNumber(dayCount)} {dayCount === 1 ? "attack" : "attacks"} reported
      </p>
      <p className="mt-1 font-medium leading-snug">{e.org}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem]">
        <dt className="text-muted-strong">Country</dt>
        <dd>{countryName(e.country) ?? NOT_DISCLOSED}</dd>
        <dt className="text-muted-strong">Attack type</dt>
        <dd>
          <CategoryTag category={e.category} />
        </dd>
        <dt className="text-muted-strong">Status</dt>
        <dd>
          <StatusTag status={e.verification} />
        </dd>
      </dl>
      {pinned ? (
        <Link href={`/incidents/${e.slug}`} className="pointer-events-auto label mt-3 inline-block">
          Open record
        </Link>
      ) : (
        <p className="mt-2 text-[0.75rem] text-muted">Click to open the record.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table view
// ---------------------------------------------------------------------------
function DayTable({ days }: { days: Day[] }) {
  const rows = [...days].reverse();
  const TH = "border-b border-rule px-3 py-2 font-medium text-muted-strong";
  const TD = "border-b border-rule px-3 py-1.5";
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full max-w-2xl border-collapse text-left text-sm">
        <caption className="sr-only">Attacks reported each day in the last 30 days, by type</caption>
        <thead>
          <tr className="label">
            <th scope="col" className={TH}>Date reported</th>
            {GROUPS.map((g) => (
              <th key={g.key} scope="col" className={`${TH} text-right`}>{g.label}</th>
            ))}
            <th scope="col" className={`${TH} text-right`}>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => {
            const c = [0, 0, 0];
            for (const e of d.items) c[GROUP_INDEX[groupOf(e.category)]] += 1;
            return (
              <tr key={d.key}>
                <th scope="row" className={`${TD} mono font-normal whitespace-nowrap`}>{formatDate(d.key)}</th>
                {c.map((n, i) => (
                  <td key={GROUPS[i].key} className={`${TD} mono text-right`}>{n}</td>
                ))}
                <td className={`${TD} mono text-right font-medium`}>{d.items.length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
/** The last 30 days (UTC, oldest first), each with its attacks stacked by type. */
export function buildDays(entries: IndexEntry[], today = new Date()): Day[] {
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const keys = Array.from({ length: DAYS }, (_, i) => new Date(end - (DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10));
  const byDay = new Map<string, IndexEntry[]>(keys.map((k) => [k, []]));
  for (const e of entries) byDay.get(e.reported.slice(0, 10))?.push(e);
  return keys.map((key) => ({
    key,
    items: byDay
      .get(key)!
      .sort((a, b) => GROUP_INDEX[groupOf(a.category)] - GROUP_INDEX[groupOf(b.category)] || a.id.localeCompare(b.id)),
  }));
}

const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function shortDate(key: string) {
  return SHORT.format(new Date(`${key}T00:00:00Z`));
}
