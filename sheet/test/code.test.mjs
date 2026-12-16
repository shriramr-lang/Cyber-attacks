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

function seededContext(pages = {}) {
  const ctx = makeContext({
    ...pages,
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
  assert.equal(feeds.length, 23, "the default feeds are added once");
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

const technical = {
  initial_access: "exploited_vulnerability", exploited_cves: ["cve-2026-1234", "not-a-cve"], affected_technology: ["Citrix NetScaler", "citrix netscaler", "x"],
  how_it_happened: "The attackers exploited an unpatched remote-access gateway, moved to file servers and encrypted them.",
  root_cause: "A remote-access gateway that had not been patched.", response: "Northwind took systems offline and hired a forensic firm.",
  discovered_date: "2026-12-01",
};

test("technical analysis is validated, published and merged", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [{ url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident(technical)] }] });

  let n = sheets.get("incidents").objects()[0];
  assert.equal(n.initial_access, "exploited_vulnerability");
  assert.equal(n.exploited_cves, "CVE-2026-1234", "CVE IDs are normalised and junk dropped");
  assert.equal(n.affected_technology, "Citrix NetScaler", "duplicates and one-letter entries are dropped");
  assert.match(n.how_it_happened, /unpatched remote-access gateway/);
  assert.equal(n.discovered_date, "2026-12-01");
  assert.ok(n.enriched_at, "a record analysed at creation is not handed out for enrichment");

  const site = get(api, "site").incidents[0];
  assert.equal(site.initial_access, "exploited_vulnerability");
  assert.deepEqual(site.exploited_cves, ["CVE-2026-1234"]);
  assert.deepEqual(site.affected_technology, ["Citrix NetScaler"]);
  assert.equal(site.root_cause, "A remote-access gateway that had not been patched.");

  // A follow-up adds a dated response update and new CVEs; how it happened is kept unless the new account is clearly longer.
  post(api, { action: "submit", results: [{ url: url("northwind-update"), classification: "confirmed_attack", advisory: null, incidents: [incident({
    merge_into: "CA-000001", initial_access: "phishing", exploited_cves: ["CVE-2026-5678"], how_it_happened: "Short account of the attack.",
    response: "Northwind notified 120,000 patients and offered credit monitoring.", discovered_date: "2026-11-01",
  })] }] });
  n = sheets.get("incidents").objects()[0];
  assert.equal(n.initial_access, "exploited_vulnerability", "the first stated entry point is kept");
  assert.equal(n.exploited_cves, "CVE-2026-1234, CVE-2026-5678");
  assert.match(n.how_it_happened, /unpatched remote-access gateway/);
  assert.match(n.response, /^Northwind took systems offline.*\n\nUpdate 2026-12-03: Northwind notified 120,000 patients/s);
  assert.equal(n.discovered_date, "2026-12-01");

  // Invalid values are dropped, never stored.
  post(api, { action: "enqueue", items: [{ url: "https://news.test/other", source: "fixture-news", publication: "Fixture News", title: "Other", published_at: "2026-12-05T00:00:00Z", text: "x" }] });
  post(api, { action: "next_batch" });
  post(api, { action: "submit", results: [{ url: "https://news.test/other", classification: "confirmed_attack", advisory: null, incidents: [incident({
    organisation_name: "Contoso Bank", initial_access: "magic", how_it_happened: "short", discovered_date: "2026-11-01", attack_date: "2026-11-20",
  })] }] });
  const c = sheets.get("incidents").objects()[1];
  assert.deepEqual([c.initial_access, c.how_it_happened, c.discovered_date, c.enriched_at], ["", "", "", ""],
    "unknown access types, stubs and detection before the attack are dropped; nothing technical leaves it for enrichment");
});

test("enrich_batch hands out records with their articles, and enrich saves the analysis", () => {
  const article = "<html><nav><p>Home | News | A menu entry long enough to look like a paragraph of text</p></nav><article>" +
    "<p>Attackers broke in through an unpatched VPN appliance and deployed ransomware across the clinics.</p>" +
    "<p>Northwind took its systems offline, hired a forensic firm and informed the police.</p><script>alert(1)</script>" +
    "<p>The company has since enabled multi-factor authentication for all remote access.</p></article><footer><p>Copyright notice that should not appear in the text.</p></footer></html>";
  const { api, sheets, fetched } = seededContext({ "https://fixture.example/northwind-ransomware": article });
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [
    { url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({})] },
    { url: url("fabrikam-claim"), classification: "alleged_attack", advisory: null, incidents: [incident({ organisation_name: "Fabrikam Logistics", reported_date: "2026-11-01" })] },
  ] });

  const first = post(api, { action: "enrich_batch", limit: 1 });
  assert.equal(first.records.length, 1);
  assert.equal(first.remaining_after_this_batch, 1);
  const rec = first.records[0];
  assert.equal(rec.public_id, "CA-000001", "newest report first");
  assert.equal(rec.sources[0].url, "https://fixture.example/northwind-ransomware");
  assert.match(rec.sources[0].text, /unpatched VPN appliance[\s\S]*forensic firm[\s\S]*multi-factor/);
  assert.ok(!/menu entry|Copyright|alert\(1\)/.test(rec.sources[0].text), "menus, footers and scripts are left out");
  assert.ok(fetched.includes("https://fixture.example/northwind-ransomware"));

  const second = post(api, { action: "enrich_batch", limit: 5 });
  assert.deepEqual(second.records.map((r) => r.public_id), ["CA-000002"], "leased records are not handed out twice");
  assert.equal(second.records[0].sources[0].text, "");
  assert.equal(second.records[0].sources[0].fetch_error, "HTTP 404");

  const saved = post(api, { action: "enrich", results: [
    { public_id: "CA-000001", ...technical, how_it_happened: "Attackers broke in through an unpatched VPN appliance and deployed ransomware.", exploited_cves: [] },
    { public_id: "ca-000002" },
    { public_id: "CA-999999", root_cause: "x" },
  ] });
  assert.deepEqual(saved.updated, ["CA-000001"]);
  assert.deepEqual(saved.nothing_new, ["CA-000002"]);
  assert.equal(saved.rejected[0].reason, "no such record");
  assert.equal(saved.still_waiting, 0);
  const [n, f] = sheets.get("incidents").objects();
  assert.match(n.how_it_happened, /unpatched VPN appliance/);
  assert.equal(n.root_cause, technical.root_cause);
  assert.ok(n.enriched_at && f.enriched_at);
  assert.equal(f.how_it_happened, "");
  assert.equal(post(api, { action: "enrich_batch" }).records.length, 0, "done records are not handed out again");
  assert.match(get(api, "site").incidents[0].how_it_happened, /unpatched VPN appliance/);
});

test("the sheet refuses prose with em or en dashes, without losing the article", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = urls.find((u) => u.includes("northwind-ransomware"));
  const dashed = post(api, { action: "submit", results: [{ url, classification: "confirmed_attack", advisory: null,
    incidents: [incident({}), incident({ organisation_name: "Contoso Clinics", description: "Contoso Clinics said attackers were in its network on 16\u201317 March." })] }] });
  assert.equal(dashed.accepted, 0);
  assert.match(dashed.rejected[0].reason, /editorial standard: Contoso Clinics: description contains an em or en dash/);
  assert.equal(sheets.get("incidents").objects().length, 0, "nothing is half-stored");
  const fixed = post(api, { action: "submit", results: [{ url, classification: "confirmed_attack", advisory: null,
    incidents: [incident({}), incident({ organisation_name: "Contoso Clinics", description: "Contoso Clinics said attackers were in its network from 16 to 17 March." })] }] });
  assert.equal(fixed.accepted, 1, "the same article goes through once it is rewritten");
  assert.equal(sheets.get("incidents").objects().length, 2);

  const enriched = post(api, { action: "enrich", results: [{ public_id: "CA-000001", response: "Northwind took systems offline \u2014 and called the police." }] });
  assert.match(enriched.rejected[0].reason, /editorial standard: response contains/);
  assert.match(post(api, { action: "briefing", edition_date: today, title: "Northwind \u2014 ransomware", items: [] }).error, /editorial standard: title/);
});

test("records lists the text of live records, and revise rewrites, clears or re-opens it", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  const url = (part) => urls.find((u) => u.includes(part));
  post(api, { action: "submit", results: [
    { url: url("northwind-ransomware"), classification: "confirmed_attack", advisory: null, incidents: [incident({ ...technical })] },
    { url: url("fabrikam-claim"), classification: "alleged_attack", advisory: null, incidents: [incident({ organisation_name: "Fabrikam Logistics" })] },
  ] });
  const page = post(api, { action: "records", offset: 0, limit: 1 });
  assert.equal(page.total, 2);
  assert.deepEqual(page.records.map((r) => r.public_id), ["CA-000001"]);
  assert.equal(page.records[0].how_it_happened, technical.how_it_happened);
  assert.deepEqual(page.records[0].affected_technology, ["Citrix NetScaler"]);
  assert.equal(page.records[0].analysed, true);
  assert.equal(post(api, { action: "records", offset: 1 }).records[0].status, "review");

  const out = post(api, { action: "revise", results: [
    { public_id: "CA-000001", description: "Northwind Health said ransomware forced it to take clinic systems offline.", affected_technology: [],
      response: "Northwind isolated its systems.\n\nUpdate 2026-12-03: Northwind reset all staff passwords.", root_cause: technical.root_cause },
    { public_id: "CA-000002", reenrich: true },
    { public_id: "CA-000001", how_it_happened: "Attackers got in on 16\u201317 March through a VPN flaw." },
    { public_id: "CA-000003", description: "A record that does not exist." },
  ] });
  assert.deepEqual(out.updated, ["CA-000001"]);
  assert.deepEqual(out.unchanged, ["CA-000002"]);
  assert.deepEqual(out.reenrich, ["CA-000002"]);
  assert.match(out.rejected[0].reason, /editorial standard: how_it_happened/);
  assert.equal(out.rejected[1].reason, "no such record");
  const [n, f] = sheets.get("incidents").objects();
  assert.equal(n.description, "Northwind Health said ransomware forced it to take clinic systems offline.");
  assert.equal(n.affected_technology, "", "an empty list clears the field");
  assert.equal(n.response, "Northwind isolated its systems.\n\nUpdate 2026-12-03: Northwind reset all staff passwords.", "paragraphs are kept");
  assert.equal(n.how_it_happened, technical.how_it_happened, "a rejected revision changes nothing");
  assert.equal(f.enriched_at, "", "re-opened for a new technical analysis");
  assert.deepEqual(post(api, { action: "enrich_batch", limit: 5 }).records.map((r) => r.public_id), ["CA-000002"]);
});

test("set_status publishes, relabels or rejects a record on an editor's say", () => {
  const { api, sheets } = seededContext();
  post(api, { action: "collect" });
  const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
  post(api, { action: "submit", results: [
    { url: urls.find((u) => u.includes("fabrikam-claim")), classification: "alleged_attack", advisory: null,
      incidents: [incident({ organisation_name: "Fabrikam Logistics" })] },
  ] });
  assert.equal(sheets.get("incidents").objects()[0].status, "review");
  const out = post(api, { action: "set_status", items: [
    { public_id: "CA-000001", status: "published", verification: "reported", review_note: "" },
    { public_id: "CA-000001", status: "published" },
    { public_id: "CA-000001", status: "live" },
    { public_id: "CA-000001", verification: "certain" },
    { public_id: "CA-000001", review_note: "Checked \u2014 fine" },
    { public_id: "CA-000009", status: "published" },
  ] });
  assert.deepEqual(out.updated, ["CA-000001"]);
  assert.deepEqual(out.unchanged, ["CA-000001"]);
  assert.deepEqual(out.rejected.map((r) => r.reason), [
    "status must be published, review or rejected",
    "verification must be confirmed, reported or alleged",
    "editorial standard: review_note contains an em or en dash (use a full stop, comma, colon or brackets, and \"to\" for ranges)",
    "no such record",
  ]);
  const rec = sheets.get("incidents").objects()[0];
  assert.equal(rec.status, "published");
  assert.equal(rec.verification, "reported");
  assert.equal(rec.review_note, "");
  assert.ok(post(api, { action: "unknown_thing" }).error);
});

test("collect fetches the article itself when the feed only has a teaser", () => {
  const day = new Date().toUTCString();
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
    <item><title>Acme Corp hit by ransomware attack</title><link>https://news.test/acme</link><pubDate>${day}</pubDate><description>Acme was hit by ransomware.</description></item>
  </channel></rss>`;
  const page = "<html><body><header><p>Subscribe to our newsletter for the latest security news</p></header><div class=\"post\">" +
    "<p>Acme Corp said attackers used stolen VPN credentials to reach its network and encrypt servers.</p>" +
    "<h2>Response</h2><p>Acme isolated the affected systems and is restoring them from backups with outside help.</p>" +
    "<p>The company is resetting all employee passwords and rolling out multi-factor authentication.</p></div></body></html>";
  const { api, sheets, fetched } = makeContext({ "https://feeds.test/acme.xml": rss, "https://news.test/acme": page });
  api.setup();
  const feeds = sheets.get("feeds");
  const header = feeds.cells[0];
  feeds.cells.length = 1;
  feeds.cells.push(header.map((h) => ({ slug: "acme-news", name: "Acme News", type: "rss", feed_url: "https://feeds.test/acme.xml", content_kind: "incidents", reliability: "high", auto_publish: true, enabled: true })[h] ?? ""));
  assert.equal(post(api, { action: "collect" }).feeds[0].added, 1);
  const q = sheets.get("queue").objects()[0];
  assert.match(q.text, /^Acme was hit by ransomware\.\n\nAcme Corp said attackers used stolen VPN credentials/);
  assert.match(q.text, /multi-factor authentication/);
  assert.ok(!q.text.includes("newsletter"));
  post(api, { action: "collect" });
  assert.equal(fetched.filter((u) => u === "https://news.test/acme").length, 1, "an article already queued is not fetched again");
  assert.equal(api.articleText_("<p>Only one short paragraph.</p>"), "Only one short paragraph.");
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

test("feeds can be added, previewed, collected alone and backfilled from archive pages", () => {
  const day = (n) => new Date(Date.now() - n * 86_400_000).toUTCString();
  const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map(([t, u, d]) =>
    `<item><title>${t}</title><link>${u}</link><pubDate>${d}</pubDate><description>${t}.</description></item>`).join("")}</channel></rss>`;
  const { api, sheets, fetched } = seededContext({
    "https://wp.test/feed.xml?paged=2": rss([["Ransomware attack hits Mumbai port operator", "https://wp.test/port", day(20)],
      ["Hackers breached a Pune hospital last year", "https://wp.test/old", day(200)]]),
    "https://wp.test/feed.xml": rss([["Data breach at Bengaluru fintech exposes customer records", "https://wp.test/fintech", day(1)],
      ["Startup raises funding for new app", "https://wp.test/funding", day(2)]]),
  });

  const preview = post(api, { action: "preview_feed", url: "https://wp.test/feed.xml" });
  assert.equal(preview.ok, true);
  assert.equal(preview.count, 2);
  assert.equal(preview.relevant, 1);
  assert.equal(preview.items[0].host, "wp.test");
  assert.equal(post(api, { action: "preview_feed", url: "https://nothing.test/feed" }).ok, false);
  assert.equal(sheets.get("queue").objects().filter((q) => q.url.includes("wp.test")).length, 0, "a preview queues nothing");

  const added = post(api, { action: "feeds", items: [
    { slug: "india-news", name: "India News", feed_url: "https://wp.test/feed.xml", reliability: "high", auto_publish: true },
    { slug: "Bad Slug", name: "x", feed_url: "https://x.test/" },
    { slug: "no-url", name: "No URL" },
    { slug: "fixture-news", reliability: "nonsense" },
  ] });
  assert.deepEqual(added.added, ["india-news"]);
  assert.equal(added.rejected.length, 3);
  const feed = sheets.get("feeds").objects().find((f) => f.slug === "india-news");
  assert.equal(feed.reliability, "high");
  assert.equal(feed.enabled, true);
  assert.equal(post(api, { action: "feeds", items: [{ slug: "india-news", enabled: false }] }).updated[0], "india-news");
  assert.equal(sheets.get("feeds").objects().find((f) => f.slug === "india-news").enabled, false);
  post(api, { action: "feeds", items: [{ slug: "india-news", enabled: true }] });

  fetched.length = 0;
  const collected = post(api, { action: "collect", slugs: ["india-news"] });
  assert.deepEqual(collected.feeds.map((f) => f.feed), ["india-news"]);
  assert.ok(fetched.every((u) => u.startsWith("https://wp.test/")), "only the named feed is fetched");

  const back = post(api, { action: "backfill", slug: "india-news", days: 90, pages: 5 });
  assert.equal(back.pages_read, 2);
  assert.equal(back.done, true);
  assert.match(back.stopped, /older than 90 days/);
  const queue = sheets.get("queue").objects();
  assert.equal(queue.find((q) => q.url === "https://wp.test/port").status, "waiting");
  assert.equal(queue.find((q) => q.url === "https://wp.test/funding").status, "skipped");
  assert.equal(queue.find((q) => q.url === "https://wp.test/old"), undefined, "older than the window");
  assert.equal(queue.filter((q) => q.url === "https://wp.test/fintech").length, 1, "already queued by collect");

  // A feed that ignores ?paged= repeats its first page: the backfill stops instead of looping.
  post(api, { action: "feeds", items: [{ slug: "flat", name: "Flat", feed_url: "https://feeds.test/a.xml" }] });
  const flat = post(api, { action: "backfill", slug: "flat", days: 3650 });
  assert.equal(flat.done, true);
  assert.match(flat.stopped, /repeated earlier items/);
  assert.match(post(api, { action: "backfill", slug: "missing" }).error, /no feed/);
});
