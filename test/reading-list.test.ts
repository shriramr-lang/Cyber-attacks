// Run with: node --experimental-strip-types --test test/reading-list.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { articleText, pageFacts, toRss } from "../src/lib/reading-list.ts";

const para = (s: string) => `<p>${s} ${"More detail about the incident follows here. ".repeat(2)}</p>`;
const page = `<!doctype html><html><head>
<title>Fallback title | Example News</title>
<meta property="og:title" content="Bank &amp; insurer hit by ransomware">
<meta content="Example News" property="og:site_name">
<meta name="description" content="Systems were shut down after the attack.">
<meta property="article:published_time" content="2026-10-21T09:30:00+05:30">
<script>var ad = "<p>not article text at all, just a script string</p>";</script>
</head><body><nav><p>Home | World | India | Business | Technology | Sport</p></nav>
<article>${para("The bank said attackers encrypted servers on Monday.")}${para("It informed CERT-In and the police.")}${para("Customers were told to watch for fraud.")}</article>
<footer><p>Copyright Example News. All rights reserved. Terms and privacy.</p></footer></body></html>`;

test("pageFacts reads the headline, date, outlet and standfirst from meta tags", () => {
  const f = pageFacts("https://news.example.com/a", page);
  assert.equal(f.title, "Bank & insurer hit by ransomware");
  assert.equal(f.published, "2026-10-21T04:00:00.000Z");
  assert.equal(f.site, "Example News");
  assert.equal(f.description, "Systems were shut down after the attack.");
});

test("articleText keeps the article paragraphs and drops scripts, menus and footers", () => {
  const t = articleText(page);
  assert.match(t, /^The bank said attackers encrypted servers/);
  assert.equal(t.split("\n\n").length, 3);
  assert.doesNotMatch(t, /script string|Copyright|Home \|/);
});

test("pageFacts falls back to <title> and JSON-LD dates", () => {
  const f = pageFacts("https://x.example/b", `<title>Only a title</title><script type="application/ld+json">{"datePublished":"2026-06-03"}</script>`);
  assert.equal(f.title, "Only a title");
  assert.equal(f.published, "2026-06-03T00:00:00.000Z");
});

test("the feed reads back through the Sheet's own feed parser", () => {
  const ctx: Record<string, unknown> = {};
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL("../sheet/Code.gs", import.meta.url), "utf8"), ctx);
  const parseFeed = ctx.parseFeed_ as (xml: string) => { title: string; url: string; publishedAt: string | null; summaryHtml: string; contentHtml: string }[];
  const stripHtml = ctx.stripHtml_ as (s: string) => string;

  const tricky = { ...pageFacts("https://news.example.com/a?id=1&x=2", page), description: "Odd ]]> marker & <b>tags</b>" };
  const untitled = { url: "https://news.example.com/none", title: "", published: null, site: "", description: "", text: "Body" };
  const entries = parseFeed(toRss([tricky, untitled], "https://cyberattacks-fyi.vercel.app"));

  assert.equal(entries.length, 1);
  const e = entries[0];
  assert.equal(e.title, "Bank & insurer hit by ransomware");
  assert.equal(e.url, "https://news.example.com/a?id=1&x=2");
  assert.equal(e.publishedAt, "2026-10-21T04:00:00.000Z");
  assert.equal(stripHtml(e.summaryHtml), "Odd ]]> marker & tags");
  const body = stripHtml(e.contentHtml);
  assert.match(body, /^The bank said attackers encrypted servers/);
  assert.match(body, /It informed CERT-In and the police\./);
  assert.ok(body.includes("\n"), "paragraph breaks survive");
});
