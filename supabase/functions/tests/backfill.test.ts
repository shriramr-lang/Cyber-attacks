import { assertEquals } from "jsr:@std/assert@1.0.13";
import { archivePageUrl, rssAdapter } from "../_shared/adapters/rss.ts";
import { cisaKevAdapter } from "../_shared/adapters/cisa_kev.ts";
import { parseBackfill } from "../ingest/handler.ts";
import type { SourceRow } from "../_shared/types.ts";

const NOW = new Date("2026-12-07T12:00:00Z");
const DAY = 86_400_000;

function source(over: Partial<SourceRow> = {}): SourceRow {
  return {
    id: "src", slug: "fixture-news", name: "Fixture News", homepage_url: "https://news.example",
    feed_url: "https://news.example/feed/", source_type: "publication", integration_method: "rss", adapter: "rss",
    content_kind: "incidents", reliability: "high", enabled: true, auto_publish: true, config: {},
    consecutive_failures: 0, items_fetched_total: 0, ...over,
  };
}

/** An RSS page whose items are `ages` days old (newest first). */
function page(ages: number[], prefix: string) {
  const items = ages.map((age, i) =>
    `<item><title>Ransomware attack ${prefix}-${i}</title><link>https://news.example/${prefix}-${i}</link>` +
    `<pubDate>${new Date(NOW.getTime() - age * DAY).toUTCString()}</pubDate><description>Systems were hit.</description></item>`
  ).join("");
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture</title>${items}</channel></rss>`;
}

/** Replaces fetch for the duration of `fn`; `routes` maps a URL to a body (or a status code). */
async function withFetch(routes: Record<string, string | number>, fn: (requested: string[]) => Promise<void>) {
  const original = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    requested.push(url);
    const route = routes[url] ?? 404;
    return Promise.resolve(typeof route === "number" ? new Response("not found", { status: route }) : new Response(route, { status: 200 }));
  }) as typeof fetch;
  try {
    await fn(requested);
  } finally {
    globalThis.fetch = original;
  }
}

Deno.test("archive page URLs for WordPress and Blogger feeds", () => {
  const wp = source({ config: { paging: "wordpress" } });
  assertEquals(archivePageUrl(wp, 1), "https://news.example/feed/");
  assertEquals(archivePageUrl(wp, 3), "https://news.example/feed/?paged=3");
  const blogger = source({ config: { paging: "blogger", paging_url: "https://news.example/feeds/posts/default" } });
  assertEquals(archivePageUrl(blogger, 1), "https://news.example/feeds/posts/default?start-index=1&max-results=25");
  assertEquals(archivePageUrl(blogger, 3), "https://news.example/feeds/posts/default?start-index=51&max-results=25");
  assertEquals(archivePageUrl(source(), 2), null);
  assertEquals(archivePageUrl(source({ config: { paging: "blogger" } }), 2), null);
});

Deno.test("daily runs read only the front page, even for pageable feeds", async () => {
  const src = source({ config: { paging: "wordpress" } });
  await withFetch({ "https://news.example/feed/": page([1, 20], "front") }, async (requested) => {
    const items = await rssAdapter(src, { now: NOW, userAgent: "test" });
    assertEquals(requested, ["https://news.example/feed/"]);
    assertEquals(items.map((i) => i.url), ["https://news.example/front-0"]); // 20 days > default 14-day window
  });
});

Deno.test("backfill pages back until a whole page is older than the cutoff", async () => {
  const src = source({ config: { paging: "wordpress" } });
  await withFetch({
    "https://news.example/feed/": page([1, 5], "p1"),
    "https://news.example/feed/?paged=2": page([10, 28], "p2"),
    "https://news.example/feed/?paged=3": page([31, 40], "p3"), // entirely older than 30 days: stop here
    "https://news.example/feed/?paged=4": page([50], "p4"),
  }, async (requested) => {
    const items = await rssAdapter(src, { now: NOW, userAgent: "test", backfill: { maxAgeDays: 30, startPage: 1, maxPages: 10 } });
    assertEquals(requested.length, 3);
    assertEquals(items.map((i) => i.url), ["p1-0", "p1-1", "p2-0", "p2-1"].map((s) => `https://news.example/${s}`));
  });
});

Deno.test("backfill stops at the end of the archive, at max_pages and at the deadline", async () => {
  const src = source({ config: { paging: "wordpress" } });
  const routes = {
    "https://news.example/feed/?paged=2": page([10], "p2"),
    "https://news.example/feed/?paged=3": page([11], "p3"),
    "https://news.example/feed/?paged=4": page([12], "p4"),
  };
  // 404 past the end keeps what was read.
  await withFetch(routes, async (requested) => {
    const items = await rssAdapter(src, { now: NOW, userAgent: "test", backfill: { maxAgeDays: 90, startPage: 3, maxPages: 5 } });
    assertEquals(requested.length, 3);
    assertEquals(items.length, 2);
  });
  // max_pages bounds the run.
  await withFetch(routes, async (requested) => {
    await rssAdapter(src, { now: NOW, userAgent: "test", backfill: { maxAgeDays: 90, startPage: 2, maxPages: 2 } });
    assertEquals(requested, ["https://news.example/feed/?paged=2", "https://news.example/feed/?paged=3"]);
  });
  // No time left: nothing is requested.
  await withFetch(routes, async (requested) => {
    const items = await rssAdapter(src, {
      now: NOW, userAgent: "test", deadline: Date.now() + 5_000, backfill: { maxAgeDays: 90, startPage: 2, maxPages: 5 },
    });
    assertEquals(requested.length, 0);
    assertEquals(items.length, 0);
  });
});

Deno.test("backfill stops when a page repeats entries it already returned", async () => {
  const src = source({ config: { paging: "wordpress" } });
  const same = page([2, 3], "same"); // a feed that ignores ?paged
  await withFetch({ "https://news.example/feed/": same, "https://news.example/feed/?paged=2": same }, async (requested) => {
    const items = await rssAdapter(src, { now: NOW, userAgent: "test", backfill: { maxAgeDays: 90, startPage: 1, maxPages: 10 } });
    assertEquals(requested.length, 2);
    assertEquals(items.length, 2);
  });
});

Deno.test("backfill widens the window of feeds that cannot be paged", async () => {
  await withFetch({ "https://news.example/feed/": page([1, 20, 100], "x") }, async (requested) => {
    const items = await rssAdapter(source(), { now: NOW, userAgent: "test", backfill: { maxAgeDays: 90, startPage: 1, maxPages: 10 } });
    assertEquals(requested.length, 1);
    assertEquals(items.length, 2);
  });
});

Deno.test("backfill sets the KEV lookback", async () => {
  const kev = JSON.stringify({
    vulnerabilities: [
      { cveID: "CVE-2026-0001", dateAdded: "2026-12-01", vendorProject: "Acme", product: "Gateway" },
      { cveID: "CVE-2026-0002", dateAdded: "2026-08-01", vendorProject: "Acme", product: "Gateway" },
    ],
  });
  const src = source({ slug: "cisa-kev", adapter: "cisa_kev", feed_url: "https://kev.example/kev.json", content_kind: "advisories" });
  await withFetch({ "https://kev.example/kev.json": kev }, async () => {
    assertEquals((await cisaKevAdapter(src, { now: NOW, userAgent: "test" })).length, 1);
    assertEquals((await cisaKevAdapter(src, { now: NOW, userAgent: "test", backfill: { maxAgeDays: 180, startPage: 1, maxPages: 1 } })).length, 2);
  });
});

Deno.test("parseBackfill validates the request", () => {
  assertEquals(parseBackfill(undefined), {});
  assertEquals(parseBackfill({ max_age_days: 90 }), { backfill: { maxAgeDays: 90, startPage: 1, maxPages: 30 } });
  assertEquals(parseBackfill({ max_age_days: 90, start_page: 4, max_pages: 10 }), { backfill: { maxAgeDays: 90, startPage: 4, maxPages: 10 } });
  for (const bad of [{}, { max_age_days: 0 }, { max_age_days: 731 }, { max_age_days: 1.5 }, { max_age_days: "90" },
    { max_age_days: 90, max_pages: 101 }, { max_age_days: 90, start_page: 0 }, [], "90"]) {
    assertEquals(typeof parseBackfill(bad).error, "string", JSON.stringify(bad));
  }
});
