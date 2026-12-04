// Deterministic layout for THE CYBER CLOUD.
//
// One circle per published incident. Incidents are grouped (category, region or
// industry); each group becomes an organic disc of nodes, and the discs are
// arranged into a cloud with a seeded force simulation. The same data and the
// same canvas width always produce the same picture — nothing moves randomly
// between page loads.
import { forceCollide, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { packSiblings } from "d3-hierarchy";
import { countryByCode } from "@/lib/countries";
import { CATEGORY_LABEL, CATEGORY_SHORT, industryName } from "@/lib/taxonomy";
import type { IndexEntry, Severity } from "@/lib/types";

export type GroupBy = "category" | "region" | "industry";

export interface CloudNode {
  entry: IndexEntry;
  group: number;
  x: number;
  y: number;
  r: number;
}

export interface CloudGroup {
  key: string;
  label: string;
  count: number;
  x: number;
  /** Top edge of the group's nodes (labels sit above it). */
  y: number;
  /** Bottom edge of the group's nodes (fallback label position). */
  bottom: number;
  r: number;
}

export interface CloudLayout {
  width: number;
  height: number;
  nodes: CloudNode[];
  groups: CloudGroup[];
  /** Pairs of node indices: incidents linked by the same threat actor or the same organisation. */
  links: [number, number][];
}

const REL_SIZE: Record<Severity, number> = { critical: 1, high: 0.78, medium: 0.62, low: 0.5, unknown: 0.5 };
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MAX_LINKS = 4000;

/** Small seeded PRNG (mulberry32) so d3-force's jiggle is reproducible. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function groupKey(e: IndexEntry, by: GroupBy): string {
  if (by === "category") return e.category;
  if (by === "industry") return e.industry ?? "_none";
  return countryByCode(e.country)?.region ?? "_none";
}

export function groupLabel(key: string, by: GroupBy, short = false): string {
  if (key === "_none") return short ? "Not disclosed" : by === "industry" ? "Industry not disclosed" : "Location not disclosed";
  if (by === "category") return (short ? CATEGORY_SHORT : CATEGORY_LABEL)[key as keyof typeof CATEGORY_LABEL] ?? key;
  if (by === "industry") {
    const name = industryName(key) ?? key;
    return short ? name.split(/ & |, /)[0] : name;
  }
  return key;
}

interface SimNode extends SimulationNodeDatum {
  r: number;
}

export function computeLayout(entries: IndexEntry[], by: GroupBy, width: number): CloudLayout {
  const mobile = width < 640;
  const maxHeight = mobile ? Math.round(width * 1.3) : Math.round(Math.min(width * 0.6, 860));
  if (!entries.length || width <= 0) return { width, height: mobile ? 320 : 420, nodes: [], groups: [], links: [] };

  // --- Sizing: aim for nodes covering ~20% of the target area, within limits.
  const targetArea = width * maxHeight;
  const sumRel2 = entries.reduce((s, e) => s + REL_SIZE[e.severity] ** 2, 0);
  const scale = Math.max(2.4, Math.min(11, Math.sqrt((0.2 * targetArea) / (Math.PI * sumRel2))));
  const gap = Math.max(0.8, scale * 0.22);

  // --- Groups, largest first (ties by key for stability).
  const byGroup = new Map<string, IndexEntry[]>();
  for (const e of entries) {
    const k = groupKey(e, by);
    const list = byGroup.get(k);
    if (list) list.push(e);
    else byGroup.set(k, [e]);
  }
  const groupKeys = [...byGroup.keys()].sort((a, b) => byGroup.get(b)!.length - byGroup.get(a)!.length || a.localeCompare(b));

  const nodes: CloudNode[] = [];
  const groups: CloudGroup[] = [];
  const local: { x: number; y: number }[] = []; // node offsets from the group centre

  groupKeys.forEach((key, gi) => {
    // Newest incidents sit near the centre, so sizes and highlights scatter naturally.
    const members = byGroup.get(key)!.slice().sort((a, b) => b.reported.localeCompare(a.reported) || a.id.localeCompare(b.id));
    // Area-weighted sunflower: each node claims an annulus proportional to its size.
    let area = 0;
    members.forEach((entry, k) => {
      const r = REL_SIZE[entry.severity] * scale;
      const claim = Math.PI * (r + gap) ** 2;
      const rho = Math.sqrt((area + claim / 2) / (Math.PI * 0.82));
      area += claim;
      const theta = k * GOLDEN_ANGLE + gi * 0.9;
      nodes.push({ entry, group: gi, x: 0, y: 0, r });
      local.push({ x: rho * Math.cos(theta), y: rho * Math.sin(theta) });
    });
    const radius = Math.sqrt(area / (Math.PI * 0.82)) + scale;
    groups.push({ key, label: groupLabel(key, by, mobile), count: members.length, x: 0, y: 0, bottom: 0, r: radius });
  });

  // --- Arrange the group discs: circle packing, then stretched to the canvas aspect.
  const labelSpace = 18;
  const packed = groups.map((g) => ({ r: g.r + labelSpace + scale * 2, x: 0, y: 0 }));
  packSiblings(packed);
  const aspect = mobile ? 0.8 : Math.max(1.3, Math.min(2.2, width / maxHeight));
  const sim = groups.map((g, i) => ({ x: packed[i].x * Math.sqrt(aspect), y: packed[i].y / Math.sqrt(aspect), r: packed[i].r }));
  if (groups.length > 1) {
    forceSimulation<SimNode>(sim)
      .randomSource(seeded(7))
      .force("collide", forceCollide<SimNode>((d) => d.r).strength(0.9).iterations(3))
      .force("x", forceX<SimNode>(0).strength(0.012))
      .force("y", forceY<SimNode>(0).strength(0.012 * aspect))
      .stop()
      .tick(240);
  }
  groups.forEach((g, i) => {
    g.x = sim[i].x;
    g.y = sim[i].y;
  });

  // --- Place nodes and relax overlaps with a short seeded simulation.
  const simNodes: (SimNode & { gx: number; gy: number })[] = nodes.map((n, i) => {
    const g = groups[n.group];
    return { x: g.x + local[i].x, y: g.y + local[i].y, r: n.r, gx: g.x, gy: g.y };
  });
  const ticks = nodes.length > 6000 ? 20 : nodes.length > 2000 ? 40 : 80;
  forceSimulation(simNodes)
    .randomSource(seeded(42))
    .force("collide", forceCollide<SimNode>((d) => d.r + gap / 2).strength(0.8))
    .force("x", forceX<(typeof simNodes)[number]>((d) => d.gx).strength(0.06))
    .force("y", forceY<(typeof simNodes)[number]>((d) => d.gy).strength(0.06))
    .stop()
    .tick(ticks);

  // --- Fit into the canvas (never enlarge small clouds by more than 25%).
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  simNodes.forEach((s) => {
    minX = Math.min(minX, s.x! - s.r);
    maxX = Math.max(maxX, s.x! + s.r);
    minY = Math.min(minY, s.y! - s.r);
    maxY = Math.max(maxY, s.y! + s.r);
  });
  minY -= labelSpace + 6; // room for the top group's label
  const margin = mobile ? 12 : 28;
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  let k = Math.min(1.25, (width - margin * 2) / bw);
  const minHeight = mobile ? 300 : 360;
  let height = Math.max(minHeight, Math.round(bh * k + margin * 2));
  if (height > maxHeight) {
    height = maxHeight;
    k = Math.min(k, (height - margin * 2) / bh);
  }
  const ox = (width - bw * k) / 2 - minX * k;
  const oy = (height - bh * k) / 2 - minY * k;

  nodes.forEach((n, i) => {
    n.x = simNodes[i].x! * k + ox;
    n.y = simNodes[i].y! * k + oy;
    n.r = Math.max(1.1, n.r * k);
  });
  // Group label anchors: centre of each group's actual nodes, top edge.
  const extents = groups.map(() => ({ minY: Infinity, maxY: -Infinity, sx: 0, n: 0 }));
  nodes.forEach((n) => {
    const e = extents[n.group];
    e.minY = Math.min(e.minY, n.y - n.r);
    e.maxY = Math.max(e.maxY, n.y + n.r);
    e.sx += n.x;
    e.n += 1;
  });
  groups.forEach((g, i) => {
    g.x = extents[i].sx / extents[i].n;
    g.y = extents[i].minY;
    g.bottom = extents[i].maxY;
    g.r = g.r * k;
  });

  return { width, height, nodes, groups, links: buildLinks(nodes) };
}

/** Links incidents that share a threat actor or an organisation (chained by date). */
function buildLinks(nodes: CloudNode[]): [number, number][] {
  const chains = new Map<string, number[]>();
  nodes.forEach((n, i) => {
    const keys = [`o:${n.entry.orgId}`];
    if (n.entry.actor) keys.push(`a:${n.entry.actor.toLowerCase()}`);
    for (const key of keys) {
      const list = chains.get(key);
      if (list) list.push(i);
      else chains.set(key, [i]);
    }
  });
  const links: [number, number][] = [];
  const seen = new Set<string>();
  for (const list of chains.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => nodes[a].entry.reported.localeCompare(nodes[b].entry.reported) || a - b);
    for (let i = 1; i < list.length && links.length < MAX_LINKS; i++) {
      const a = Math.min(list[i - 1], list[i]);
      const b = Math.max(list[i - 1], list[i]);
      const id = `${a}-${b}`;
      if (!seen.has(id)) {
        seen.add(id);
        links.push([a, b]);
      }
    }
  }
  return links;
}
