// End-to-end pipeline test against a local database (Supabase CLI stack or
// scripts/local-stack). Uses fictional fixture feeds and a deterministic mock
// extractor — no network access and no LLM calls.
//
//   INTEGRATION=1 SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... \
//     deno test -A tests/pipeline.integration.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { createClient } from "../_shared/deps.ts";
import type { ExtractionInput, ExtractionResult } from "../_shared/extraction.ts";
import { sanitizeResult } from "../_shared/extraction.ts";
import { createRun, executeRun } from "../_shared/pipeline.ts";
import { AGENT_EXTRACTOR } from "../_shared/extraction.ts";
import { serviceClient } from "../_shared/supabase.ts";

const enabled = Deno.env.get("INTEGRATION") === "1";

function mockExtractor(inputs: ExtractionInput[]) {
  const results = new Map<string, ExtractionResult>();
  const incident = (over: Record<string, unknown>) => ({
    organisation_type: "company", industry: null, country_code: null, city: null, attack_date: null, attack_date_precision: null,
    reported_date: null, secondary_categories: [], threat_actor: null, threat_actor_type: null, attribution_basis: null,
    affected_count: null, affected_count_note: null, financial_impact_usd: null, financial_impact_note: null, data_compromised: [],
    severity: "unknown", incident_status: "unknown", confidence: 0.9, ...over,
  });
  for (const it of inputs) {
    let raw: unknown;
    if (it.url.includes("northwind-ransomware")) {
      raw = { item_id: it.id, classification: "confirmed_attack", advisory: null, incidents: [incident({
        organisation_name: "Northwind Health", industry: "healthcare", country_code: "GB", attack_date: "2026-12-01",
        category: "ransomware", severity: "high", incident_status: "ongoing",
        description: "Northwind Health confirmed a ransomware attack that forced systems offline and disrupted its clinics.",
      })] };
    } else if (it.url.includes("northwind-update")) {
      raw = { item_id: it.id, classification: "confirmed_attack", advisory: null, incidents: [incident({
        organisation_name: "Northwind Health Ltd", industry: "healthcare", country_code: "GB", category: "data_breach",
        secondary_categories: ["ransomware"], affected_count: 120000, affected_count_note: "patients",
        data_compromised: ["names", "medical records"], severity: "high",
        description: "Northwind Health said data on 120,000 patients was stolen in the ransomware attack on its clinics.",
      })] };
    } else if (it.url.includes("fabrikam-claim")) {
      raw = { item_id: it.id, classification: "alleged_attack", advisory: null, incidents: [incident({
        organisation_name: "Fabrikam Logistics", industry: "transportation", category: "data_breach",
        threat_actor: "DemoGroup", threat_actor_type: "cybercriminal", attribution_basis: "claimed_by_actor", confidence: 0.8,
        description: "A group calling itself DemoGroup claims it stole shipment data from Fabrikam Logistics.",
      })] };
    } else if (it.url.includes("widget-zero-day")) {
      raw = { item_id: it.id, classification: "vulnerability", incidents: [], advisory: {
        title: "ExampleSoft Widgets zero-day exploited", summary: "CVE-2026-99999 is being exploited.", cve_ids: ["CVE-2026-99999"],
        vendor: "ExampleSoft", product: "Widgets", exploited_in_wild: true,
      } };
    } else {
      raw = { item_id: it.id, classification: "not_relevant", incidents: [], advisory: null };
    }
    results.set(it.id, sanitizeResult(raw, "2026-12-04")!);
  }
  return Promise.resolve({ results, info: { model: "mock", inputTokens: 0, outputTokens: 0 } });
}

// Removes everything the fixtures create, so the test can be re-run on any local database.
const FIXTURE_SLUGS = ["test-fixture-a", "test-fixture-b", "test-fixture-broken"];
const FIXTURE_ORGS = ["northwind health", "fabrikam logistics", "contoso bank"];
async function cleanupFixtures(db: ReturnType<typeof serviceClient>) {
  await db.from("sources").delete().in("slug", FIXTURE_SLUGS); // cascades to reports and their incident links
  const orgs = (await db.from("organisations").select("id").in("normalized_name", FIXTURE_ORGS)).data ?? [];
  if (orgs.length) {
    const ids = orgs.map((o: { id: string }) => o.id);
    await db.from("incidents").delete().in("organisation_id", ids);
    await db.from("organisations").delete().in("id", ids);
  }
  await db.from("advisories").delete().contains("cve_ids", ["CVE-2026-99999"]);
}

Deno.test({ name: "pipeline ingests, deduplicates, queues and publishes", ignore: !enabled, sanitizeResources: false, sanitizeOps: false }, async () => {
  const fixtures = new URL("./fixtures/", import.meta.url);
  const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    const name = new URL(req.url).pathname.slice(1);
    try {
      return new Response(await Deno.readTextFile(new URL(name, fixtures)), { headers: { "Content-Type": "application/xml" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
  const base = `http://127.0.0.1:${server.addr.port}`;
  const db = serviceClient();
  const slugs = FIXTURE_SLUGS;

  try {
    await cleanupFixtures(db);
    const ins = await db.from("sources").insert([
      { slug: "test-fixture-a", name: "Fixture News", homepage_url: base, feed_url: `${base}/feed-a.xml`, source_type: "publication",
        integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: { max_age_days: 3650 } },
      { slug: "test-fixture-b", name: "Fixture Atom", homepage_url: base, feed_url: `${base}/feed-b.atom`, source_type: "publication",
        integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: { max_age_days: 3650 } },
      { slug: "test-fixture-broken", name: "Broken Feed", homepage_url: base, feed_url: `${base}/missing.xml`, source_type: "publication",
        integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: {} },
    ]);
    assertEquals(ins.error, null);

    const run = await createRun(db, "test", null);
    const result = await executeRun(db, run.id, {
      deadline: Date.now() + 120_000, sourceSlugs: slugs, extractor: mockExtractor, adjudicate: null, now: new Date("2026-12-04T06:00:00Z"),
    });
    assertEquals(result.status, "partial", "one broken source makes the run partial, not failed");

    const runRow = (await db.from("ingestion_runs").select("*").eq("id", run.id).single()).data!;
    assertEquals(runRow.sources_attempted, 3);
    assertEquals(runRow.sources_failed, 1);
    assertEquals(runRow.items_new, 5);

    const broken = (await db.from("sources").select("last_status,last_error,consecutive_failures").eq("slug", "test-fixture-broken").single()).data!;
    assertEquals(broken.last_status, "error");
    assertEquals(broken.consecutive_failures, 1);

    const contoso = (await db.from("source_items").select("status,classification").eq("url", "https://fixture.example/contoso-fine").single()).data!;
    assertEquals(contoso.status, "skipped");
    assertEquals(contoso.classification, "not_relevant");

    // Two reports about Northwind -> one incident with two sources, enriched by the follow-up.
    const org = (await db.from("organisations").select("id,name").eq("normalized_name", "northwind health")).data!;
    assertEquals(org.length, 1);
    const northwind = (await db.from("incidents").select("*").eq("organisation_id", org[0].id)).data!;
    assertEquals(northwind.length, 1);
    const n = northwind[0];
    assertEquals(n.publication_status, "published");
    assertEquals(n.affected_count, 120000);
    assertEquals(n.verification_status, "confirmed");
    const links = (await db.from("incident_sources").select("role").eq("incident_id", n.id)).data!;
    assertEquals(links.length, 2);

    // Alleged claim -> review queue, with attribution recorded.
    const fab = (await db.from("organisations").select("id").eq("normalized_name", "fabrikam logistics").single()).data!;
    const f = (await db.from("incidents").select("publication_status,verification_status,threat_actor_id,attribution_basis,review_reason")
      .eq("organisation_id", fab.id).single()).data!;
    assertEquals(f.publication_status, "pending_review");
    assertEquals(f.verification_status, "alleged");
    assertEquals(f.attribution_basis, "claimed_by_actor");
    assert(f.threat_actor_id);

    // Vulnerability -> advisories, never incidents.
    const adv = (await db.from("advisories").select("kind,cve_ids").contains("cve_ids", ["CVE-2026-99999"])).data!;
    assertEquals(adv.length, 1);
    assertEquals(adv[0].kind, "vulnerability");

    // Public (anon) view exposes only the published, sourced incident.
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const pub = await anon.from("incident_feed").select("organisation_name,source_count").in("organisation_id", [org[0].id, fab.id]);
    assertEquals(pub.data, [{ organisation_name: "Northwind Health", source_count: 2 }]);

    // Re-running is idempotent: nothing new, no duplicate incidents.
    const run2 = await createRun(db, "test", null);
    await executeRun(db, run2.id, { deadline: Date.now() + 60_000, sourceSlugs: slugs, extractor: mockExtractor, adjudicate: null, generateBriefingOnFinish: false });
    const run2Row = (await db.from("ingestion_runs").select("items_new").eq("id", run2.id).single()).data!;
    assertEquals(run2Row.items_new, 0);
    assertEquals((await db.from("incidents").select("id").eq("organisation_id", org[0].id)).data!.length, 1);
  } finally {
    await cleanupFixtures(db);
    await server.shutdown();
  }
});

Deno.test({ name: "an account-level API error stops the run and keeps reports queued", ignore: !enabled, sanitizeResources: false, sanitizeOps: false }, async () => {
  const fixtures = new URL("./fixtures/", import.meta.url);
  const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    try {
      return new Response(await Deno.readTextFile(new URL(new URL(req.url).pathname.slice(1), fixtures)), { headers: { "Content-Type": "application/xml" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
  const base = `http://127.0.0.1:${server.addr.port}`;
  const db = serviceClient();
  let calls = 0;
  // Shaped like the Anthropic SDK's error for an account without credits.
  const noCredits = () => {
    calls++;
    return Promise.reject(Object.assign(new Error(
      '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}',
    ), { status: 400 }));
  };

  try {
    await cleanupFixtures(db);
    const ins = await db.from("sources").insert({
      slug: "test-fixture-a", name: "Fixture News", homepage_url: base, feed_url: `${base}/feed-a.xml`, source_type: "publication",
      integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: { max_age_days: 3650 },
    }).select("id").single();
    assertEquals(ins.error, null);

    const run = await createRun(db, "test", null);
    const result = await executeRun(db, run.id, {
      deadline: Date.now() + 60_000, sourceSlugs: ["test-fixture-a"], extractor: noCredits, adjudicate: null, generateBriefingOnFinish: false,
    });
    assertEquals(result.status, "partial");
    assert(result.summary?.includes("Claude API refused the account"));
    assertEquals(calls, 1, "stops after the first refused call instead of trying every batch");

    const items = (await db.from("source_items").select("status,attempts,error").eq("source_id", ins.data!.id).neq("status", "skipped")).data!;
    assert(items.length > 0);
    for (const it of items) assertEquals(it, { status: "pending", attempts: 0, error: null });

    const logs = (await db.from("ingestion_logs").select("level,message").eq("run_id", run.id).eq("level", "error")).data!;
    assert(logs.some((l: { message: string }) => l.message.includes("credit balance is too low")));
  } finally {
    await cleanupFixtures(db);
    await server.shutdown();
  }
});

// What the scheduled Claude task does through agent.submit(): park a result on each report.
async function submitLikeTheTask(db: ReturnType<typeof serviceClient>, sourceId: string, only?: (url: string) => boolean) {
  const items = (await db.from("source_items").select("id,url,title,published_at,body_text").eq("source_id", sourceId)
    .in("status", ["pending", "needs_llm"])).data! as { id: string; url: string; title: string; published_at: string | null; body_text: string | null }[];
  const chosen = items.filter((i) => !only || only(i.url));
  const { results } = await mockExtractor(chosen.map((i) => ({
    id: i.id, title: i.title, publication: "Fixture News", publishedAt: i.published_at, url: i.url, text: i.body_text ?? "",
  })));
  for (const [id, result] of results) {
    const { dropped: _dropped, ...raw } = result;
    const upd = await db.from("source_items").update({ extraction: { agent: raw, submitted_at: new Date().toISOString() }, status: "pending" }).eq("id", id);
    assertEquals(upd.error, null);
  }
  return chosen;
}

async function fixtureServer() {
  const fixtures = new URL("./fixtures/", import.meta.url);
  return Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    try {
      return new Response(await Deno.readTextFile(new URL(new URL(req.url).pathname.slice(1), fixtures)), { headers: { "Content-Type": "application/xml" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
}

Deno.test({ name: "reports extracted by the scheduled task are stored without an API key", ignore: !enabled, sanitizeResources: false, sanitizeOps: false }, async () => {
  const server = await fixtureServer();
  const base = `http://127.0.0.1:${server.addr.port}`;
  const db = serviceClient();
  try {
    await cleanupFixtures(db);
    const ins = await db.from("sources").insert({
      slug: "test-fixture-a", name: "Fixture News", homepage_url: base, feed_url: `${base}/feed-a.xml`, source_type: "publication",
      integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: { max_age_days: 3650 },
    }).select("id").single();
    assertEquals(ins.error, null);
    const sourceId = ins.data!.id;

    // 1. The daily run fetches; with no extractor the reports wait.
    const run1 = await createRun(db, "test", null);
    await executeRun(db, run1.id, { deadline: Date.now() + 60_000, sourceSlugs: ["test-fixture-a"], extractor: null, adjudicate: null, generateBriefingOnFinish: false });
    const waiting = (await db.from("source_items").select("status").eq("source_id", sourceId).neq("status", "skipped")).data!;
    assertEquals(waiting.map((w: { status: string }) => w.status), ["needs_llm", "needs_llm", "needs_llm"]);

    // 2. The task submits results; one of them is malformed.
    const submitted = await submitLikeTheTask(db, sourceId);
    assertEquals(submitted.length, 3);
    const zeroDay = submitted.find((i) => i.url.includes("widget-zero-day"))!;
    await db.from("source_items").update({ extraction: { agent: { classification: "bogus", incidents: [] } } }).eq("id", zeroDay.id);

    // 3. A processing run stores them, still without an API extractor.
    const run2 = await createRun(db, "test", null, "process");
    const result = await executeRun(db, run2.id, { deadline: Date.now() + 60_000, extractor: null, adjudicate: null, generateBriefingOnFinish: false });
    assertEquals(result.status, "partial", "the malformed result counts as a failed report");

    const org = (await db.from("organisations").select("id").eq("normalized_name", "northwind health")).data!;
    assertEquals(org.length, 1);
    const incident = (await db.from("incidents").select("publication_status,verification_status").eq("organisation_id", org[0].id).single()).data!;
    assertEquals(incident, { publication_status: "published", verification_status: "confirmed" });

    const items = (await db.from("source_items").select("url,status,llm_model,extraction,body_text").eq("source_id", sourceId).neq("status", "skipped")).data!;
    for (const it of items) {
      if (it.url.includes("widget-zero-day")) {
        assertEquals(it.status, "failed");
        assertEquals(it.extraction, null, "a retry asks the task again");
      } else {
        assertEquals(it.status, "processed");
        assertEquals(it.llm_model, AGENT_EXTRACTOR);
        assertEquals(it.body_text, null);
      }
    }
    const run2Row = (await db.from("ingestion_runs").select("items_processed,items_failed,llm_calls").eq("id", run2.id).single()).data!;
    assertEquals(run2Row, { items_processed: 2, items_failed: 1, llm_calls: 0 });
  } finally {
    await cleanupFixtures(db);
    await server.shutdown();
  }
});

Deno.test({ name: "a refused API key does not hold back results from the scheduled task", ignore: !enabled, sanitizeResources: false, sanitizeOps: false }, async () => {
  const server = await fixtureServer();
  const base = `http://127.0.0.1:${server.addr.port}`;
  const db = serviceClient();
  let calls = 0;
  const noCredits = () => {
    calls++;
    return Promise.reject(Object.assign(new Error("400 Your credit balance is too low to access the Anthropic API."), { status: 400 }));
  };
  try {
    await cleanupFixtures(db);
    const ins = await db.from("sources").insert({
      slug: "test-fixture-a", name: "Fixture News", homepage_url: base, feed_url: `${base}/feed-a.xml`, source_type: "publication",
      integration_method: "rss", adapter: "rss", reliability: "high", auto_publish: true, config: { max_age_days: 3650 },
    }).select("id").single();
    const sourceId = ins.data!.id;
    const run1 = await createRun(db, "test", null);
    await executeRun(db, run1.id, { deadline: Date.now() + 60_000, sourceSlugs: ["test-fixture-a"], extractor: null, adjudicate: null, generateBriefingOnFinish: false });
    await submitLikeTheTask(db, sourceId, (url) => url.includes("northwind"));

    const run2 = await createRun(db, "test", null, "process");
    const result = await executeRun(db, run2.id, { deadline: Date.now() + 60_000, extractor: noCredits, adjudicate: null, generateBriefingOnFinish: false });
    assertEquals(result.status, "partial");
    assert(result.summary?.includes("Claude API refused the account"));
    assertEquals(calls, 1);

    const items = (await db.from("source_items").select("url,status,attempts").eq("source_id", sourceId).neq("status", "skipped")).data!;
    for (const it of items) {
      if (it.url.includes("northwind")) assertEquals(it.status, "processed");
      else assertEquals({ status: it.status, attempts: it.attempts }, { status: "pending", attempts: 0 });
    }
  } finally {
    await cleanupFixtures(db);
    await server.shutdown();
  }
});
