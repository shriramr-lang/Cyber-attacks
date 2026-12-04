import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1.0.13";
import { parseFeed } from "../_shared/rss.ts";
import { canonicalUrl, contentTokens, extractCves, jaccard, normalizeName, stripHtml } from "../_shared/text.ts";
import { sanitizeResult } from "../_shared/extraction.ts";
import { decide, scoreDuplicate, type DedupeRecord } from "../_shared/dedupe.ts";
import { looksRelevant } from "../_shared/pipeline.ts";

const fixture = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}`, import.meta.url));

Deno.test("parses RSS 2.0 items, strips tracking params and HTML", () => {
  const entries = parseFeed(fixture("feed-a.xml"));
  assertEquals(entries.length, 4);
  const first = entries[0];
  assertEquals(first.url, "https://fixture.example/northwind-ransomware");
  assertEquals(first.author, "Fixture Reporter");
  assertEquals(first.publishedAt, "2026-12-02T09:15:00.000Z");
  assert(stripHtml(first.summaryHtml).includes("systems offline & divert"));
  assertFalse(stripHtml(first.contentHtml).includes("alert(1)"));
});

Deno.test("parses Atom entries and prefers rel=alternate links", () => {
  const [entry] = parseFeed(fixture("feed-b.atom"));
  assertEquals(entry.url, "https://other.example/2026/12/03/northwind-update");
  assertEquals(entry.publishedAt, "2026-12-03T10:00:00.000Z");
  assertEquals(entry.author, "Atom Writer");
  assert(stripHtml(entry.summaryHtml).startsWith("Northwind Health now says"));
});

Deno.test("text helpers", () => {
  assertEquals(normalizeName("The Acme Corporation, Inc."), "acme");
  assertEquals(normalizeName("Société Générale S.A."), "societe generale");
  assertEquals(canonicalUrl("https://Example.com/a?utm_source=x&id=2#frag"), "https://example.com/a?id=2");
  assertEquals(extractCves("see cve-2026-1234 and CVE-2026-1234, CVE-2025-99999"), ["CVE-2026-1234", "CVE-2025-99999"]);
  assert(jaccard(contentTokens("Northwind ransomware clinics"), contentTokens("ransomware at Northwind clinics")) > 0.9);
});

Deno.test("prefilter keeps attack reporting and drops unrelated news", () => {
  assert(looksRelevant("Northwind Health confirms ransomware attack", null));
  assert(looksRelevant("Company discloses Item 1.05 event", null));
  assertFalse(looksRelevant("Contoso Bank fined over old compliance failures", "Regulators fined Contoso Bank for record-keeping lapses."));
});

const baseIncident = {
  organisation_name: "Northwind Health",
  organisation_type: "company",
  industry: "healthcare",
  country_code: "gb",
  city: null,
  attack_date: "2026-12-01",
  attack_date_precision: null,
  reported_date: "2026-12-02",
  category: "ransomware",
  secondary_categories: ["ransomware", "data_breach"],
  description: "Northwind Health confirmed a ransomware attack that disrupted clinics.",
  threat_actor: "DemoGroup",
  threat_actor_type: "ransomware_group",
  attribution_basis: null,
  affected_count: 250000,
  affected_count_note: null,
  financial_impact_usd: null,
  financial_impact_note: null,
  data_compromised: [],
  severity: "medium",
  incident_status: "ongoing",
  confidence: 0.9,
};

Deno.test("sanitizeResult enforces integrity rules", () => {
  const res = sanitizeResult({ item_id: "a", classification: "confirmed_attack", incidents: [baseIncident], advisory: null }, "2026-12-04")!;
  const inc = res.incidents[0];
  assertEquals(inc.country_code, "GB");
  assertEquals(inc.threat_actor, null, "actor without attribution basis is dropped");
  assertEquals(inc.attack_date_precision, "day");
  assertEquals(inc.secondary_categories, ["data_breach"]);
  assertEquals(inc.severity, "high", "severity floor from affected count");
});

Deno.test("sanitizeResult drops future dates, unnamed victims and non-attack incidents", () => {
  const future = sanitizeResult({
    item_id: "b", classification: "reported_attack",
    incidents: [{ ...baseIncident, attack_date: "2027-01-01", reported_date: "2026-12-02" }, { ...baseIncident, organisation_name: "an unnamed US hospital" }],
    advisory: null,
  }, "2026-12-04")!;
  assertEquals(future.incidents.length, 1);
  assertEquals(future.incidents[0].attack_date, null);
  const vuln = sanitizeResult({
    item_id: "c", classification: "vulnerability", incidents: [baseIncident],
    advisory: { title: "Widget zero-day", summary: "x", cve_ids: ["cve-2026-99999", "bogus"], vendor: null, product: null, exploited_in_wild: true },
  }, "2026-12-04")!;
  assertEquals(vuln.incidents.length, 0, "vulnerabilities never produce incidents");
  assertEquals(vuln.advisory?.cve_ids, []); // invalid list entries fail the whole array -> []
  assertEquals(sanitizeResult({ item_id: "d", classification: "made_up", incidents: [], advisory: null }), null);
});

const rec = (over: Partial<DedupeRecord> = {}): DedupeRecord => ({
  category: "ransomware", secondaryCategories: [], reportedDate: "2026-12-02", attackDate: null, threatActor: null,
  description: "Northwind Health confirmed a ransomware attack that disrupted its clinics.", ...over,
});

Deno.test("dedupe merges follow-up reports about the same attack", () => {
  const s = scoreDuplicate(rec(), rec({ reportedDate: "2026-12-03", category: "data_breach", secondaryCategories: ["ransomware"],
    description: "Northwind Health says 120,000 patients had data stolen in the ransomware attack on its clinics." }));
  assert(s.score >= 0.62, `expected merge, got ${s.score} ${s.reasons}`);
});

Deno.test("dedupe does not merge a second, separate attack on the same organisation", () => {
  const d = decide([{ id: "x", record: rec({ attackDate: "2026-03-01", reportedDate: "2026-03-05" }) }],
    rec({ attackDate: "2026-04-28", reportedDate: "2026-05-01", category: "ddos", description: "A DDoS attack knocked Northwind's website offline." }));
  assertEquals(d.action, "new");
});

Deno.test("dedupe keeps different threat actors apart", () => {
  const s = scoreDuplicate(rec({ threatActor: "alpha" }), rec({ threatActor: "beta" }));
  assert(s.score < 0.62);
});
