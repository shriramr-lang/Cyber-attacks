// RSS 2.0 / Atom / RSS 1.0 (RDF) parsing.
import { XMLParser } from "./deps.ts";
import { canonicalUrl, stripHtml } from "./text.ts";

export interface FeedEntry {
  title: string;
  url: string;
  guid: string | null;
  publishedAt: string | null;
  author: string | null;
  summaryHtml: string;
  contentHtml: string;
  categories: string[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  parseTagValue: false,
  isArray: (name: string) => ["item", "entry", "link", "category"].includes(name),
});

const asArray = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("#text" in o) return text(o["#text"]);
    if ("@_href" in o) return text(o["@_href"]);
  }
  return "";
}

function pickLink(links: unknown): string {
  const arr = asArray(links as unknown[]);
  // Atom: prefer rel="alternate" (or no rel); RSS: plain text
  const alt = arr.find((l) => typeof l === "object" && l !== null && ((l as Record<string, string>)["@_rel"] ?? "alternate") === "alternate");
  const chosen = alt ?? arr[0];
  if (chosen && typeof chosen === "object" && "@_href" in (chosen as object)) return text((chosen as Record<string, unknown>)["@_href"]);
  return text(chosen);
}

function parseDate(v: string): string | null {
  if (!v) return null;
  const d = new Date(v.trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function parseFeed(xml: string): FeedEntry[] {
  const doc = parser.parse(xml) as Record<string, any>;
  const rssItems = doc?.rss?.channel?.item ?? doc?.["rdf:RDF"]?.item ?? doc?.RDF?.item;
  const atomEntries = doc?.feed?.entry;
  const raw: Record<string, any>[] = asArray(rssItems ?? atomEntries);

  return raw
    .map((it) => {
      const url = pickLink(it.link) || text(it.guid);
      const title = stripHtml(text(it.title));
      const author = text(it["dc:creator"]) || text(it.author?.name ?? it.author) || null;
      const published = parseDate(text(it.pubDate) || text(it.published) || text(it["dc:date"]) || text(it.updated));
      return {
        title,
        url: url ? canonicalUrl(url) : "",
        guid: text(it.guid) || text(it.id) || null,
        publishedAt: published,
        author: author ? stripHtml(author) : null,
        summaryHtml: text(it.description) || text(it.summary),
        contentHtml: text(it["content:encoded"]) || text(it.content),
        categories: asArray(it.category).map((c) => stripHtml(text(c))).filter(Boolean),
      };
    })
    .filter((e) => e.url.startsWith("http") && e.title);
}
