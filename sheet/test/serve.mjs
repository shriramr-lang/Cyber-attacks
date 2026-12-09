// Serves Code.gs over HTTP from an in-memory sheet, for trying the website
// locally without Google. Holds a few FICTIONAL records from the test fixtures.
//   node sheet/test/serve.mjs            -> http://localhost:8787/exec
//   SHEET_API_URL=http://localhost:8787/exec npm run dev
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { get, KEY, makeContext, post } from "./fakes.mjs";

const fixtures = new URL("../../supabase/functions/tests/fixtures/", import.meta.url);
const { api, sheets } = makeContext({ "https://feeds.test/a.xml": readFileSync(new URL("feed-a.xml", fixtures), "utf8") });
api.setup();
const feeds = sheets.get("feeds");
const header = feeds.cells[0];
feeds.cells.length = 1;
feeds.cells.push(header.map((h) => ({ slug: "fixture-news", name: "Fixture News (fictional)", type: "rss", feed_url: "https://feeds.test/a.xml",
  homepage_url: "https://fixture.example", source_type: "publication", content_kind: "incidents", reliability: "high", auto_publish: true,
  enabled: true, max_age_days: 3650 })[h] ?? ""));
post(api, { action: "collect" });
const urls = post(api, { action: "next_batch", limit: 10 }).items.map((i) => i.url);
const base = { organisation_type: "company", city: null, attack_date_precision: "day", reported_date: null, secondary_categories: [],
  threat_actor_type: null, attribution_basis: null, affected_count: null, affected_count_note: null, financial_impact_usd: null,
  financial_impact_note: null, data_compromised: [], incident_status: "unknown", confidence: 0.9 };
const out = post(api, { action: "submit", results: [
  { url: urls.find((u) => u.includes("northwind")), classification: "confirmed_attack", advisory: null, incidents: [{ ...base,
    organisation_name: "Northwind Health", industry: "healthcare", country_code: "GB", category: "ransomware", attack_date: "2026-12-01",
    description: "Fictional test record: Northwind Health said a ransomware attack forced it to take clinic systems offline.",
    threat_actor: null, severity: "high", affected_count: 1200, affected_count_note: "patients",
    initial_access: "exploited_vulnerability", exploited_cves: ["CVE-2099-0001"], affected_technology: ["Fictional VPN appliance"],
    how_it_happened: "Fictional test record: attackers used a flaw in an internet-facing VPN appliance to get in, then encrypted clinic servers.",
    root_cause: "Fictional test record: the appliance had not been patched for the flaw.",
    response: "Fictional test record: Northwind isolated affected systems, reset staff passwords and brought in outside responders.",
    discovered_date: "2026-12-02" }] },
  { url: urls.find((u) => u.includes("fabrikam")), classification: "reported_attack", advisory: null, incidents: [{ ...base,
    organisation_name: "Fabrikam Logistics", industry: "transportation", country_code: "US", category: "data_breach", attack_date: null,
    description: "Fictional test record: a group says it stole shipment data from Fabrikam Logistics.", threat_actor: "DemoGroup",
    threat_actor_type: "cybercriminal", attribution_basis: "claimed_by_actor", severity: "medium" }] },
] });
const today = new Date().toISOString().slice(0, 10);
post(api, { action: "briefing", edition_date: today, title: "Northwind Health ransomware (fictional)", summary: "Fictional test briefing.",
  items: out.created.map((c) => ({ public_id: c.public_id, headline: `${c.public_id} (fictional)`, what_happened: "Test.", impact: "None.", why_noteworthy: "Test." })) });
post(api, { action: "run", started_at: `${today}T05:00:00Z`, finished_at: `${today}T05:20:00Z`, status: "succeeded", summary: "fixture run" });

const port = Number(process.env.PORT || 8787);
createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (body) => { res.writeHead(200, { "content-type": "application/json" }); res.end(body); };
  if (req.method === "GET") return send(JSON.stringify(get(api, url.searchParams.get("view") || "status")));
  let data = "";
  req.on("data", (c) => (data += c));
  req.on("end", () => send(api.doPost({ postData: { contents: data } }).body));
}).listen(port, () => console.log(`Fake sheet on http://localhost:${port}/exec (write key: ${KEY})`));
