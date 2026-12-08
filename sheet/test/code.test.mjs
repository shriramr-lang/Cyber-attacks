// Runs sheet/Code.gs against in-memory fakes of the Apps Script services.
//   node --test sheet/test/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { get, KEY, makeContext, post } from "./fakes.mjs";
const fixtures = new URL("../../supabase/functions/tests/fixtures/", import.meta.url);
const today = new Date().toISOString().slice(0, 10);


const kev = JSON.stringify({ vulnerabilities: [
  { cveID: "CVE-2026-11111", vendorProject: "ExampleSoft", product: "Gateway", vulnerabilityName: "Auth bypass", dateAdded: today, shortDescription: "Bypass.", dueDate: today, knownRansomwareCampaignUse: "Known" },
  { cveID: "CVE-2020-00001", vendorProject: "Old", product: "Thing", dateAdded: "2020-01-01" },
] });
const nvd = JSON.stringify({ vulnerabilities: [{ cve: { id: "CVE-2026-22222", published: `${today}T01:00:00.000`, descriptions: [{ lang: "en", value: "A critical flaw. More text." }], metrics: { cvssMetricV31: [{ cvssData: { baseScore: 9.8, baseSeverity: "CRITICAL" } }] } } }] });

function seededContext() {
  const ctx = makeContext({
    "https://feeds.test/a.xml": readFileSync(new URL("feed-a.xml", fixtures), "utf8"),
    "https://feeds.test/b.atom": readFileSync(new URL("feed-b.atom", fixtures), "utf8"),
    "https://kev.test/": kev,
    "https://nvd.test/": nvd,
  });
  assert.equal(ctx.api.setup(), "Setup complete.");
  const feeds = ctx.sheets.get("feeds");
  const header = feeds.cells[0];
  feeds.cells.length = 1; // replace the real default feeds with fixtures
  const row = (o) => header.map((h) => o[h] ?? "");
  feeds.cells.push(
    row({ slug: "fixture-news", name: "Fixture News", type: "rss", feed_url: "https://feeds.test/a.xml", source_type: "publication", content_kind: "incidents", reliability: "high", auto_publish: true, enabled: true, max_age_days: 3650 }),
    row({ slug: "fixture-atom", name: "Fixture Atom", type: "rss", feed_url: "https://feeds.test/b.atom", source_type: "publication", content_kind: "incidents", reliability: "high", auto_publish: true, enabled: true, max_age_days: 3650 }),
    row({ slug: "kev", name: "CISA KEV", type: "cisa_kev", feed_url: "https://kev.test/kev.json", source_type: "government", content_kind: "advisories", reliability: "high", auto_publish: false, enabled: true }),
    row({ slug: "nvd", name: "NVD", type: "nvd", feed_url: "https://nvd.test/cves", source_type: "government", content_kind: "advisories", reliability: "high", auto_publish: false, enabled: true }),
    row({ slug: "broken", name: "Broken", type: "rss", feed_url: "https://feeds.test/missing.xml", reliability: "high", enabled: true }),
    row({ slug: "off", name: "Disabled", type: "rss", feed_url: "https://feeds.test/disabled.xml", enabled: false }),
  );
  return ctx;
}

const incident = (over) => ({
  organisation_name: "Northwind Health", organisation_type: "company", industry: "healthcare", country_code: "gb", city: null,
  attack_date: "2026-12-01", attack_date_precision: "day", reported_date: null, category: "ransomware", secondary_categories: ["ransomware", "data_breach"],
  description: "Northwind Health confirmed a ransomware attack that forced systems offline at its clinics.", threat_actor: "SomeGroup",
  threat_actor_type: "ransomware_group", attribution_basis: null, affected_count: null, affected_count_note: null, financial_impact_usd: null,
  financial_impact_note: null, data_compromised: [], severity: "high", incident_status: "ongoing", confidence: 0.9, ...over,
});

// --- Tests ------------------------------------------------------------------
test("setup creates every tab once and the daily trigger", () => {
  const { api, sheets, triggers } = makeContext({});
  api.setup();
  api.setup();
  assert.deepEqual([...sheets.keys()].sort(), ["advisories", "briefings", "feeds", "incidents", "links", "queue", "runs"]);
  assert.equal(triggers.length, 1);
  assert.equal(triggers[0].fn, "collect");
  const feeds = sheets.get("feeds").objects();
  assert.equal(feeds.length, 13, "the default feeds are added once");
  assert.equal(feeds.find((f) => f.slug === "cisa-kev").max_age_days, 30);
  assert.equal(feeds.find((f) => f.slug === "bleepingcomputer").auto_publish, true);
  assert.ok(feeds.every((f) => f.enabled === true && /^https:\/\//.test(f.feed_url)));
});

test("dates typed into the sheet come back as plain dates", () => {
  const { api, sheets, ctx } = seededContext();
  post(api, { action: "enqueue", items: [{ url: "https://news.test/a", source: "fixture-news", publication: "Fixture News", title: "A", published_at: "2026-12-05T00:00:00Z", text: "Ransomware." }] });
  post(api, { action: "next_batch" });
  post(api, { action: "submit", results: [{ url: "https://news.test/a", classification: "confirmed_attack", advisory: null, incidents: [incident({})] }] });
  const tab = sheets.get("incidents");
  const col = tab.cells[0].indexOf("attack_date");
  tab.cells[1][col] = vm.runInContext("new Date('2026-11-30T00:00:00Z')", ctx);
  assert.equal(get(api, "site").incidents[0].attack_date, "2026-11-30");
});

test("writes need the key", () => {
  const { api } = seededContext();
  assert.deepEqual(JSON.parse(api.doPost({ postData: { contents: JSON.stringify({ key: "wrong", action: "status" }) } }).body), { error: "unauthorized" });
  assert.deepEqual(JSON.parse(api.doPost({ postData: { contents: "not json" } }).body), { error: "The request body must be JSON." });
});

test("collect queues articles, skips irrelevant ones and stores advisories", () => {
  const { api, sheets, fetched } = seededContext();
  const out = post(api, { action: "collect" });
  const byFeed = Object.fromEntries(out.feeds.map((f) => [f.feed, f]));
  assert.equal(byFeed["fixture-news"].added, 3);
  assert.equal(byFeed["fixture-atom"].added, 1);
  assert.equal(byFeed.kev.added, 1, "the 2020 KEV entry is outside the lookback");
  assert.equal(byFeed.nvd.added, 1);
  assert.equal(byFeed.broken.ok, false);
  assert.ok(fetched.some((u) => u.includes("missing")), "a broken feed is tried");
  assert.ok(!fetched.some((u) => u.includes("disabled")), "a disabled feed is not fetched");

  const queue = sheets.get("queue").objects();
  assert.equal(queue.length, 5);
  const contoso = queue.find((q) => q.url.includes("contoso"));
  assert.equal(contoso.status, "skipped");
  assert.equal(contoso.text, "");
  const northwind = queue.find((q) => q.url.includes("northwind-ransomware"));
  assert.equal(northwind.url, "https://fixture.example/northwind-ransomware", "tracking parameters are removed");
  assert.equal(northwind.status, "waiting");
  assert.ok(northwind.text.includes("systems offline"));
  assert.ok(!northwind.text.includes("alert(1)"), "scripts are stripped");
  assert.equal(northwind.published_at, "2026-12-02T09:15:00.000Z");

  const feeds = sheets.get("feeds").objects();
  assert.equal(feeds.find((f) => f.slug === "broken").last_status, "error");
  assert.equal(feeds.find((f) => f.slug === "fixture-news").items_total, 3);
  assert.equal(feeds.find((f) => f.slug === "off").last_status, "");

  // Running again adds nothing new.
  const again = post(api, { action: "collect" });
  assert.equal(again.feeds.find((f) => f.feed === "fixture-news").added, 0);
  assert.equal(sheets.get("queue").objects().length, 5);
  assert.equal(sheets.get("advisories").objects().length, 2);

  const adv = get(api, "advisories").advisories;
  const kevRow = adv.find((a) => a.external_id === "kev:CVE-2026-11111");
  assert.equal(kevRow.exploited_in_wild, true);
  assert.equal(kevRow.ransomware_use, true);
  assert.equal(kevRow.published_date, today);
  assert.deepEqual(kevRow.cve_ids, ["CVE-2026-11111"]);
  assert.equal(adv.find((a) => a.external_id === "nvd:CVE-2026-22222").cvss_score, 9.8);
});

test("next_batch leases articles oldest first", () => {
  const { api } = seededContext();
  post(api, { action: "collect" });
  const first = post(api, { action: "next_batch", limit: 2 });
  assert.equal(first.items.length, 2);
  assert.ok(first.items[0].published <= first.items[1].published);
  assert.equal(first.remaining_after_this_batch, 2);
  const second = post(api, { action: "next_batch", limit: 10 });
  assert.equal(second.items.length, 2);
  assert.equal(post(api, { action: "next_batch" }).items.length, 0, "leased articles are not handed out twice");
});

test("submit validates results, creates incidents and applies the publication rules", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));

  const out = post(api, { action: "submit", results: [
    { url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({})] },
    { url: url("fabrikam-claim"), classification: "alleged_attack", advisory: null, incidents: [incident({
      organisation_name: "Fabrikam Logistics", industry: "transportation", country_code: null, category: "data_breach", attack_date: null,
      threat_actor: "DemoGroup", attribution_basis: "claimed_by_actor", description: "A group claims it stole shipment data from Fabrikam Logistics.", confidence: 0.8,
    })] },
    { url: url("widget-zero-day"), classification: "vulnerability", incidents: [], advisory: {
      title: "Widgets zero-day", summary: "Exploited.", cve_ids: ["cve-2026-99999"], vendor: "ExampleSoft", product: "Widgets", exploited_in_wild: true,
    } },
    { url: url("northwind-update"), classification: "bogus", incidents: [] },
    { url: "https://not.queued/x", classification: "not_relevant", incidents: [] },
  ] });
  assert.equal(out.accepted, 3);
  assert.deepEqual(out.rejected.map((r) => r.reason.split(":")[0]), ["classification must be one of", "not in the queue"]);
  assert.deepEqual(out.created.map((c) => [c.public_id, c.status]), [["CA-000001", "published"], ["CA-000002", "review"]]);
  assert.equal(out.still_waiting, 0, "the rejected article stays leased");

  const [northwind, fabrikam] = sheets.get("incidents").objects();
  assert.equal(northwind.country, "GB");
  assert.equal(northwind.reported_date, "2026-12-02", "falls back to the article date");
  assert.equal(northwind.secondary_categories, "data_breach");
  assert.equal(northwind.threat_actor, "", "no attribution without a basis");
  assert.equal(northwind.verification, "confirmed");
  assert.equal(fabrikam.status, "review");
  assert.match(fabrikam.review_note, /^Alleged/);
  assert.equal(fabrikam.threat_actor, "DemoGroup");

  const links = sheets.get("links").objects();
  assert.deepEqual(links.map((l) => [l.public_id, l.role]), [["CA-000001", "primary"], ["CA-000002", "primary"]]);
  assert.equal(links[0].publication, "Fixture News");

  const queue = sheets.get("queue").objects();
  const done = queue.find((q) => q.url === url("northwind-ransomware"));
  assert.equal(done.status, "done");
  assert.equal(done.text, "", "article text is not kept after processing");
  assert.match(done.result, /CA-000001 published/);
  assert.equal(queue.find((q) => q.url === url("northwind-update")).status, "waiting");
  assert.ok(sheets.get("advisories").objects().some((a) => a.external_id === "report:CVE-2026-99999"));

  // Submitting the same article twice is refused.
  const again = post(api, { action: "submit", results: [{ url: url("northwind-ransomware"), classification: "not_relevant", incidents: [] }] });
  assert.match(again.rejected[0].reason, /already processed/);
});

test("follow-up reports merge, and unannounced duplicates wait for review", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [{ url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({})] }] });

  // The task recognised the follow-up and merged it.
  const merged = post(api, { action: "submit", results: [{ url: url("northwind-update"), classification: "confirmed_attack", advisory: null, incidents: [incident({
    organisation_name: "Northwind Health Ltd", merge_into: "CA-000001", category: "data_breach", affected_count: 120000, affected_count_note: "patients",
    data_compromised: ["names", "medical records"], severity: "medium", attack_date: null,
  })] }] });
  assert.deepEqual(merged.merged, ["CA-000001"]);
  const n = sheets.get("incidents").objects()[0];
  assert.equal(n.affected_count, 120000);
  assert.equal(n.data_compromised, "names; medical records");
  assert.equal(n.severity, "high", "the 100,000 floor applies and severity never drops");
  assert.equal(sheets.get("links").objects().filter((l) => l.public_id === "CA-000001").length, 2);

  // Without merge_into, the same organisation within the window is held for review.
  post(api, { action: "enqueue", items: [{ url: "https://news.test/northwind-3", source: "fixture-news", publication: "Fixture News", title: "Northwind again", published_at: "2026-12-05T00:00:00Z", text: "More on Northwind." }] });
  const leased = post(api, { action: "next_batch" }).items;
  assert.equal(leased.length, 1);
  const dup = post(api, { action: "submit", results: [{ url: "https://news.test/northwind-3", classification: "confirmed_attack", advisory: null, incidents: [incident({ organisation_name: "Northwind Health Inc.", reported_date: "2026-12-05" })] }] });
  assert.equal(dup.created[0].status, "review");
  assert.match(sheets.get("incidents").objects()[1].review_note, /Possible duplicate of CA-000001/);
});

test("the read API shows only published records", () => {
  const { api } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [
    { url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({ description: "=HYPERLINK(\"http://evil\") is not a formula here." })] },
    { url: url("fabrikam-claim"), classification: "alleged_attack", advisory: null, incidents: [incident({ organisation_name: "Fabrikam Logistics", category: "data_breach" })] },
  ] });
  post(api, { action: "briefing", edition_date: today, title: "Northwind Health ransomware", summary: "One record.", items: [{ public_id: "CA-000001" }] });
  post(api, { action: "briefing", edition_date: "2026-01-01", status: "draft", title: "Draft", summary: "", items: [] });
  post(api, { action: "run", started_at: "2026-12-08T06:00:00Z", finished_at: "2026-12-08T06:20:00Z", status: "succeeded", summary: "2 reports" });

  const site = get(api, "site");
  assert.deepEqual(site.incidents.map((i) => i.public_id), ["CA-000001"]);
  assert.equal(site.incidents[0].description.startsWith("=HYPERLINK"), true, "stored as text, not run as a formula");
  assert.deepEqual(site.incidents[0].secondary_categories, ["data_breach"]);
  assert.equal(site.incidents[0].affected_count, null);
  assert.deepEqual(site.links.map((l) => l.public_id), ["CA-000001"]);
  assert.deepEqual(site.briefings.map((b) => b.edition_date), [today]);
  assert.equal(site.status.last_run_status, "succeeded");
  assert.equal(site.status.queue_waiting, 2);
  assert.ok(site.feeds.some((f) => f.slug === "kev"));
  assert.ok(!JSON.stringify(site).includes("Fabrikam"), "records under review never leave the sheet");
  assert.deepEqual(get(api, "nope"), { error: "unknown view" });
});

test("helpers: URLs, cells and feeds", () => {
  const { api } = makeContext({});
  assert.equal(api.canonicalUrl_("HTTPS://Example.COM/a?utm_source=x&id=2#top"), "https://example.com/a?id=2");
  assert.equal(api.canonicalUrl_("https://example.com?utm_medium=rss"), "https://example.com");
  assert.equal(api.cell_("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(api.cell_("2026-12-08"), "'2026-12-08");
  assert.equal(api.cell_("000123"), "'000123");
  assert.equal(api.cell_("Northwind"), "Northwind");
  assert.equal(api.cell_(42), 42);
  const atom = api.parseFeed_(readFileSync(new URL("feed-b.atom", fixtures), "utf8"));
  assert.equal(atom.length, 1);
  assert.equal(atom[0].url, "https://other.example/2026/12/03/northwind-update");
  assert.equal(atom[0].publishedAt, "2026-12-03T10:00:00.000Z");
});

// --- The website's reader, fed by the script's real output -------------------
test("the website builds its dataset from the read API", async (t) => {
  let datasetFromViews;
  try {
    const { createJiti } = await import("jiti");
    const jiti = createJiti(import.meta.url, { alias: { "server-only": new URL("stubs/empty.mjs", import.meta.url).pathname } });
    ({ datasetFromViews } = await jiti.import(new URL("../../src/lib/sheet.ts", import.meta.url).pathname));
  } catch (err) {
    t.skip(`could not load src/lib/sheet.ts: ${err.message}`);
    return;
  }
  const { api } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [
    { url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({ affected_count: 1200 })] },
    { url: url("fabrikam-claim"), classification: "reported_attack", advisory: null, incidents: [incident({ organisation_name: "Fabrikam Logistics", country_code: "us", category: "data_breach", threat_actor: "DemoGroup", attribution_basis: "claimed_by_actor" })] },
  ] });
  post(api, { action: "submit", results: [{ url: url("northwind-update"), classification: "confirmed_attack", advisory: null, incidents: [incident({ merge_into: "CA-000001" })] }] });
  post(api, { action: "briefing", edition_date: today, title: "Two attacks", summary: "Two records.", items: [
    { public_id: "CA-000002", headline: "Fabrikam Logistics data breach", what_happened: "Data stolen.", impact: "Unknown.", why_noteworthy: "Logistics." },
    { public_id: "CA-999999", headline: "Not a record" },
  ] });
  post(api, { action: "run", started_at: `${today}T05:00:00Z`, finished_at: `${today}T05:30:00Z`, status: "succeeded", summary: "3 reports" });

  const data = datasetFromViews(get(api, "site"), get(api, "advisories").advisories, `${today}T12:00:00.000Z`);
  assert.deepEqual(data.incidents.map((i) => i.public_id), ["CA-000001", "CA-000002"], "newest reported first (2 and 1 December)");
  const n = data.byPublicId.get("CA-000001");
  assert.equal(n.slug, "ca-000001-northwind-health");
  assert.equal(n.country_name, "United Kingdom");
  assert.equal(n.industry_name, "Healthcare");
  assert.equal(n.source_count, 2);
  assert.equal(n.primary_source_name, "Fixture News");
  assert.equal(n.affected_count, 1200);
  assert.deepEqual(data.sources.get(n.id).map((s) => s.role), ["primary", "additional"]);
  assert.equal(data.byPublicId.get("CA-000002").threat_actor_id, "actor-demogroup");
  assert.ok(data.searchText.get("CA-000002").includes("fabrikam"));
  assert.equal(data.briefings.length, 1);
  assert.deepEqual(data.briefings[0].items.map((i) => i.slug), ["ca-000002-fabrikam-logistics"], "unknown records are left out of a briefing");
  assert.equal(data.status.total_incidents, 2);
  assert.equal(data.status.countries_affected, 2);
  assert.equal(data.status.last_refresh_status, "succeeded");
  assert.equal(data.status.latest_briefing_date, today);
  assert.equal(data.advisories.length, 2);
  assert.equal(data.advisories.find((a) => a.id === "kev:CVE-2026-11111").source_name, "CISA KEV");
  assert.equal(data.registry.length, 6);
  assert.equal(data.index.rows.length, 2);
});
