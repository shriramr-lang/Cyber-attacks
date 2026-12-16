// Turns article pages into an RSS feed. Used by /api/reading-list so the Sheet's
// feed reader can queue articles that none of the subscribed feeds carry.
// No imports: the tests load this file directly with Node.

export type PageFacts = {
  url: string;
  title: string;
  published: string | null;
  site: string;
  description: string;
  text: string;
};

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘",
  rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

function clean(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** The content of the first <meta> whose property, name or itemprop is one of `keys`. */
export function metaContent(html: string, keys: string[]): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (!key || !keys.includes(key)) continue;
    const content = /\bcontent\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag)?.[2];
    if (content && content.trim()) return clean(content);
  }
  return "";
}

function jsonLdDate(html: string): string {
  const m = /"datePublished"\s*:\s*"([^"]+)"/.exec(html);
  return m ? m[1] : "";
}

function isoDate(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The readable text of an article page: paragraphs, list items and subheadings, without menus, scripts or footers. */
export function articleText(html: string, max = 12000): string {
  let h = html.replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const articles = h.match(/<article\b[\s\S]*?<\/article>/gi);
  if (articles) h = articles.sort((a, b) => b.length - a.length)[0];
  else h = h.replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const blocks: string[] = [];
  const re = /<(p|li|h2|h3|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(h))) {
    const t = clean(m[2]);
    if (t.length >= (m[1] === "p" || m[1] === "blockquote" ? 40 : 15) && !blocks.includes(t)) blocks.push(t);
  }
  const text = blocks.length >= 3 ? blocks.join("\n\n") : clean(h);
  return text.length > max ? text.slice(0, max).replace(/\s+\S*$/, "") : text;
}

/** Headline, date, outlet, standfirst and body text of an article page. */
export function pageFacts(url: string, html: string): PageFacts {
  const title = metaContent(html, ["og:title", "twitter:title"]) || clean(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const published = isoDate(
    metaContent(html, ["article:published_time", "datepublished", "publish-date", "pubdate", "date", "dc.date"]) || jsonLdDate(html),
  );
  return {
    url,
    title,
    published,
    site: metaContent(html, ["og:site_name"]),
    description: metaContent(html, ["og:description", "description", "twitter:description"]),
    text: articleText(html),
  };
}

function cdata(s: string): string {
  return `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** An RSS 2.0 feed of the pages that have a headline. Body text goes in content:encoded, one <p> per paragraph. */
export function toRss(pages: PageFacts[], selfLink: string): string {
  const items = pages
    .filter((p) => p.title)
    .map((p) => {
      const body = p.text.split(/\n{2,}/).map((para) => `<p>${escapeXml(para)}</p>`).join("");
      return [
        "<item>",
        `<title>${cdata(p.title)}</title>`,
        `<link>${escapeXml(p.url)}</link>`,
        `<guid isPermaLink="true">${escapeXml(p.url)}</guid>`,
        p.published ? `<pubDate>${new Date(p.published).toUTCString()}</pubDate>` : "",
        p.description ? `<description>${cdata(p.description)}</description>` : "",
        body ? `<content:encoded>${cdata(body)}</content:encoded>` : "",
        "</item>",
      ].join("");
    });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    `<channel><title>Reading list</title><link>${escapeXml(selfLink)}</link><description>Articles queued by hand</description>`,
    ...items,
    "</channel></rss>",
  ].join("\n");
}
