// The daily ingestion pipeline.
//
//   fetch     -> every enabled source is fetched independently (one failing
//                source never stops the run); new reports become source_items.
//   process   -> pending reports are classified/extracted (Claude), then
//                deduplicated and stored. Runs in time-boxed slices; when the
//                time budget is spent the function re-invokes itself.
//                Extraction comes from the Claude API when ANTHROPIC_API_KEY is
//                set, or is submitted beforehand by the scheduled Claude task
//                (supabase/migrations/*_agent_extraction.sql); both are
//                validated the same way before anything is stored.
//   finalize  -> run status/summary, source health, daily briefing.
import { ADAPTERS } from "./adapters/index.ts";
import { generateBriefing } from "./briefing.ts";
import { env, llmEnabled } from "./env.ts";
import {
  accountLevelError, adjudicateDuplicate, AGENT_EXTRACTOR, type ExtractionInput, type ExtractionResult, extractBatch,
  type LlmCallInfo, LlmUnavailableError, ModelRefusalError, sanitizeResult,
} from "./extraction.ts";
import { ConfigError } from "./http.ts";
import { type IncidentDraft, log, storeIncident, type StoreContext, upsertAdvisory } from "./store.ts";
import { type Db, must } from "./supabase.ts";
import { ATTACK_CLASSIFICATIONS, VERIFICATION_BY_CLASSIFICATION } from "./taxonomy.ts";
import { isoDate } from "./text.ts";
import type { AdapterContext, Backfill, FetchedItem, SourceRow, StructuredIncident } from "./types.ts";

export type Extractor = (items: ExtractionInput[]) => Promise<{ results: Map<string, ExtractionResult>; info: LlmCallInfo }>;

export interface RunRow {
  id: string;
  trigger: string;
  status: string;
  stage: "fetch" | "process" | "finalize" | "done";
  started_at: string;
  heartbeat_at: string;
  continuations: number;
  sources_attempted: number;
  sources_failed: number;
  items_fetched: number;
  items_new: number;
  items_processed: number;
  items_failed: number;
  incidents_created: number;
  incidents_updated: number;
  incidents_queued: number;
  advisories_upserted: number;
  llm_calls: number;
}

export interface PipelineOptions {
  /** Absolute epoch ms by which this invocation must stop working. */
  deadline: number;
  sourceSlugs?: string[];
  extractor?: Extractor | null;
  adjudicate?: StoreContext["adjudicate"] | null;
  /** Called when work remains after the deadline. */
  requestContinuation?: (runId: string) => Promise<boolean>;
  now?: Date;
  generateBriefingOnFinish?: boolean;
  /** One-off archive backfill for this run's fetch stage. */
  backfill?: Backfill;
}

const RUN_COLUMNS =
  "id,trigger,status,stage,started_at,heartbeat_at,continuations,sources_attempted,sources_failed,items_fetched,items_new," +
  "items_processed,items_failed,incidents_created,incidents_updated,incidents_queued,advisories_upserted,llm_calls";

type Counters = Partial<Pick<RunRow,
  "sources_attempted" | "sources_failed" | "items_fetched" | "items_new" | "items_processed" | "items_failed" |
  "incidents_created" | "incidents_updated" | "incidents_queued" | "advisories_upserted" | "llm_calls" | "continuations">>;

async function bump(db: Db, runId: string, delta: Counters, stage: RunRow["stage"] | null = null) {
  must(await db.rpc("bump_ingestion_run", { p_run: runId, p_delta: delta, p_stage: stage }), "update run counters");
}

const STALE_AFTER_MS = 10 * 60_000;
const DEAD_AFTER_MS = 2 * 60 * 60_000;

/** Marks runs that stopped reporting as failed and releases abandoned claims. */
export async function reapStaleRuns(db: Db) {
  await db.from("source_items").update({ status: "pending", claimed_at: null })
    .eq("status", "processing").lt("claimed_at", new Date(Date.now() - 30 * 60_000).toISOString());
  const cutoff = new Date(Date.now() - DEAD_AFTER_MS).toISOString();
  const stale = await db.from("ingestion_runs").select("id").eq("status", "running").lt("heartbeat_at", cutoff);
  for (const r of stale.data ?? []) {
    await db.from("ingestion_runs").update({
      status: "failed", stage: "done", finished_at: new Date().toISOString(),
      summary: "Run stopped reporting progress (timed out) and was closed automatically.",
    }).eq("id", r.id);
    await log(db, { runId: r.id, stage: "finalize", level: "error", message: "Run timed out and was marked as failed." });
  }
}

export async function activeRun(db: Db): Promise<RunRow | null> {
  const res = await db.from("ingestion_runs").select(RUN_COLUMNS).eq("status", "running").order("started_at", { ascending: false }).limit(1);
  return ((res.data ?? [])[0] as unknown as RunRow) ?? null;
}

export function isAlive(run: RunRow) {
  return Date.now() - new Date(run.heartbeat_at).getTime() < STALE_AFTER_MS;
}

export async function createRun(db: Db, trigger: string, triggeredBy: string | null, stage: RunRow["stage"] = "fetch"): Promise<RunRow> {
  return must(
    await db.from("ingestion_runs").insert({ trigger, triggered_by: triggeredBy, stage, llm_enabled: llmEnabled() }).select(RUN_COLUMNS).single(),
    "create run",
  ) as unknown as RunRow;
}

export async function loadRun(db: Db, id: string): Promise<RunRow> {
  return must(await db.from("ingestion_runs").select(RUN_COLUMNS).eq("id", id).single(), "load run") as unknown as RunRow;
}

// ---------------------------------------------------------------------------
// Fetch stage
// ---------------------------------------------------------------------------
const PREFILTER = new RegExp(
  [
    "cyber ?-?attack", "ransomware", "breach", "hack(?:ed|ers?|ing)?\\b", "compromis", "stolen", "\\bleak", "exfiltrat", "extort",
    "ddos", "denial[- ]of[- ]service", "phish", "malware", "wiper", "intrusion", "unauthori[sz]ed (?:access|party|actor)",
    "threat actor", "espionage", "cyber ?incident", "security incident", "claims? (?:responsibility|attack)",
    "business email compromise", "\\bbec\\b", "account takeover", "infostealer", "supply[- ]chain attack", "zero[- ]day",
    "exploit", "item 1\\.05", "data theft", "disrupt", "outage",
  ].join("|"),
  "i",
);

export function looksRelevant(title: string, excerpt: string | null): boolean {
  return PREFILTER.test(`${title} ${excerpt ?? ""}`);
}

async function loadSources(db: Db, slugs?: string[]): Promise<SourceRow[]> {
  let q = db.from("sources").select("*").eq("enabled", true).neq("adapter", "manual").order("slug");
  if (slugs?.length) q = q.in("slug", slugs);
  return must(await q, "load sources") as SourceRow[];
}

export async function fetchStage(db: Db, run: RunRow, opts: PipelineOptions) {
  const sources = await loadSources(db, opts.sourceSlugs);
  const now = opts.now ?? new Date();
  const userAgent = env.fetchUserAgent();
  await log(db, { runId: run.id, stage: "fetch", message: `Fetching ${sources.length} enabled sources.` });
  if (opts.backfill) {
    const { maxAgeDays, startPage, maxPages } = opts.backfill;
    await log(db, { runId: run.id, stage: "fetch",
      message: `Archive backfill: reports up to ${maxAgeDays} days old, archive pages ${startPage}–${startPage + maxPages - 1}.` });
  }
  const ctx: AdapterContext = { now, userAgent, backfill: opts.backfill, deadline: opts.deadline };

  // Limited parallelism; each source is isolated.
  const queue = [...sources];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) {
      const source = queue.shift()!;
      await fetchSource(db, run, source, ctx);
    }
  });
  await Promise.all(workers);
  await bump(db, run.id, {}, "process");
}

async function fetchSource(db: Db, run: RunRow, source: SourceRow, ctx: AdapterContext) {
  const adapter = ADAPTERS[source.adapter];
  const startedAt = new Date().toISOString();
  await db.from("sources").update({ last_fetch_at: startedAt }).eq("id", source.id);
  try {
    if (!adapter) throw new ConfigError(`No adapter registered for "${source.adapter}"`);
    const items = await adapter(source, ctx);
    const { inserted, advisories } = await storeFetchedItems(db, run, source, items);
    await db.from("sources").update({
      last_success_at: new Date().toISOString(), last_status: "ok", last_error: null, consecutive_failures: 0,
      items_fetched_total: source.items_fetched_total + inserted,
    }).eq("id", source.id);
    await bump(db, run.id, { sources_attempted: 1, items_fetched: items.length, items_new: inserted, advisories_upserted: advisories });
    await log(db, { runId: run.id, sourceId: source.id, stage: "fetch",
      message: `Fetched ${items.length} items: ${inserted} new, ${advisories} advisories upserted.` });
  } catch (err) {
    const message = (err as Error).message ?? String(err);
    await db.from("sources").update({
      last_status: "error", last_error: message.slice(0, 1000), consecutive_failures: source.consecutive_failures + 1,
    }).eq("id", source.id);
    await bump(db, run.id, { sources_attempted: 1, sources_failed: 1 });
    await log(db, { runId: run.id, sourceId: source.id, stage: "fetch", level: "error",
      message: `Fetch failed: ${message}`, details: { configuration: err instanceof ConfigError } });
  }
}

async function storeFetchedItems(db: Db, run: RunRow, source: SourceRow, items: FetchedItem[]) {
  let inserted = 0;
  let advisories = 0;
  const useLlm = llmEnabled();

  // Advisories delivered in structured form (KEV, NVD) or from advisory feeds.
  for (const item of items.filter((i) => i.kind === "advisory" && i.advisory)) {
    let sourceItemId: string | null = null;
    if (source.adapter === "rss") {
      const res = await db.from("source_items").upsert({
        source_id: source.id, url: item.url, external_id: item.externalId, title: item.title, excerpt: item.excerpt,
        published_at: item.publishedAt, status: "processed", classification: "advisory", run_id: run.id,
        processed_at: new Date().toISOString(),
      }, { onConflict: "url", ignoreDuplicates: true }).select("id");
      if (res.error) throw new Error(`store advisory item: ${res.error.message}`);
      if (res.data?.length) { inserted++; sourceItemId = res.data[0].id; }
      else continue; // already stored on an earlier run
    }
    await upsertAdvisory(db, item.advisory!, source.id, sourceItemId);
    advisories++;
  }

  // Reports and structured incidents -> source_items queue.
  const rows = items.filter((i) => i.kind !== "advisory").map((i) => {
    const structured = i.kind === "structured_incident";
    const relevant = structured || source.adapter === "sec_8k" || looksRelevant(i.title, i.excerpt ?? i.bodyText);
    const status = !relevant ? "skipped" : structured || useLlm ? "pending" : "needs_llm";
    return {
      source_id: source.id,
      url: i.url,
      external_id: i.externalId,
      title: i.title,
      excerpt: i.excerpt,
      body_text: relevant ? i.bodyText ?? i.excerpt : null,
      author: i.author,
      published_at: i.publishedAt,
      status,
      classification: relevant ? null : "not_relevant",
      extraction: structured ? { structured: i.structured } : null,
      run_id: run.id,
      processed_at: relevant ? null : new Date().toISOString(),
    };
  });
  for (let i = 0; i < rows.length; i += 50) {
    const res = await db.from("source_items").upsert(rows.slice(i, i + 50), { onConflict: "url", ignoreDuplicates: true }).select("id");
    if (res.error) throw new Error(`store items: ${res.error.message}`);
    inserted += res.data?.length ?? 0;
  }
  return { inserted, advisories };
}

// ---------------------------------------------------------------------------
// Process stage
// ---------------------------------------------------------------------------
interface ClaimedItem {
  id: string;
  source_id: string;
  url: string;
  title: string;
  excerpt: string | null;
  body_text: string | null;
  published_at: string | null;
  attempts: number;
  /** structured: from a structured feed. agent: result submitted by the scheduled Claude task. */
  extraction: { structured?: StructuredIncident; agent?: unknown } | null;
}

const CLAIM_COLUMNS = "id,source_id,url,title,excerpt,body_text,published_at,attempts,extraction";

async function selectPending(db: Db, limit: number, extracted: boolean): Promise<ClaimedItem[]> {
  let q = db.from("source_items").select(CLAIM_COLUMNS).eq("status", "pending").lt("attempts", 3);
  q = extracted ? q.not("extraction", "is", null) : q.is("extraction", null);
  // Oldest first: the original report becomes the primary source; follow-ups enrich it.
  const res = await q.order("published_at", { ascending: true, nullsFirst: false }).limit(limit);
  return (must(res, "load pending items") ?? []) as ClaimedItem[];
}

/**
 * Claims reports that are ready to store (structured, or extracted by the
 * scheduled task) first, then, when an extractor is available, reports that
 * still need one. Ready reports never wait behind reports the API cannot take.
 */
async function claimItems(db: Db, runId: string, limit: number, includeUnextracted: boolean): Promise<ClaimedItem[]> {
  const items = await selectPending(db, limit, true);
  if (includeUnextracted && items.length < limit) items.push(...await selectPending(db, limit - items.length, false));
  const claimed: ClaimedItem[] = [];
  for (const it of items) {
    const upd = await db.from("source_items").update({ status: "processing", attempts: it.attempts + 1, run_id: runId, claimed_at: new Date().toISOString() })
      .eq("id", it.id).eq("status", "pending").select("id");
    if (upd.data?.length) claimed.push({ ...it, attempts: it.attempts + 1 });
  }
  return claimed;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      out[idx] = await fn(items[idx]);
    }
  }));
  return out;
}

function draftFromStructured(s: StructuredIncident): IncidentDraft {
  return {
    organisation_name: s.organisation_name,
    organisation_type: s.organisation_type,
    industry: s.industry,
    country_code: s.country_code,
    city: null,
    attack_date: null,
    attack_date_precision: null,
    reported_date: s.reported_date,
    category: s.category,
    secondary_categories: [],
    description: s.description,
    threat_actor: s.threat_actor,
    threat_actor_type: s.threat_actor_type,
    attribution_basis: s.attribution_basis,
    affected_count: null,
    affected_count_note: null,
    financial_impact_usd: null,
    financial_impact_note: null,
    data_compromised: [],
    severity: "unknown",
    incident_status: "unknown",
    verification: s.verification,
    confidence: 1,
  };
}

async function finishItem(db: Db, id: string, patch: Record<string, unknown>) {
  await db.from("source_items").update({ ...patch, processed_at: new Date().toISOString() }).eq("id", id);
}

/**
 * Records a failure. Permanent failures (or the 3rd attempt) end as "failed";
 * otherwise the item stays claimed until the end of this invocation and is then
 * released for a later retry (never retried immediately in the same slice).
 */
async function failItem(db: Db, item: ClaimedItem, message: string, permanent: boolean, retryLater: Set<string>) {
  const final = permanent || item.attempts >= 3;
  await db.from("source_items").update({
    error: message.slice(0, 1000), ...(final ? { status: "failed", body_text: null, processed_at: new Date().toISOString() } : {}),
  }).eq("id", item.id);
  if (!final) retryLater.add(item.id);
  return final;
}

/** Puts claimed reports back in the queue without using up an attempt. */
async function restoreItems(db: Db, items: ClaimedItem[]) {
  for (const it of items) {
    await db.from("source_items").update({ status: "pending", attempts: Math.max(0, it.attempts - 1), claimed_at: null, error: null })
      .eq("id", it.id);
  }
}

async function releaseRetries(db: Db, retryLater: Set<string>) {
  const ids = [...retryLater];
  for (let i = 0; i < ids.length; i += 100) {
    await db.from("source_items").update({ status: "pending", claimed_at: null }).in("id", ids.slice(i, i + 100)).eq("status", "processing");
  }
}

/** Returns true when no pending items remain. */
export async function processStage(db: Db, run: RunRow, opts: PipelineOptions): Promise<boolean> {
  let extractor = opts.extractor === undefined ? (llmEnabled() ? extractBatch : null) : opts.extractor;
  if (extractor) {
    // Reports that arrived while no LLM was configured become eligible again.
    await db.from("source_items").update({ status: "pending" }).eq("status", "needs_llm");
  } else {
    // Without an API extractor, reports wait for the scheduled Claude task.
    await db.from("source_items").update({ status: "needs_llm" }).eq("status", "pending").is("extraction", null);
  }
  /** Set when the Claude API turns the account away; the run then only stores ready reports. */
  let refused: string | null = null;
  const countries = must(await db.from("countries").select("code"), "load countries") as { code: string }[];
  const sources = new Map((must(await db.from("sources").select("*"), "load sources") as SourceRow[]).map((s) => [s.id, s]));
  const storeCtx: StoreContext = {
    db,
    runId: run.id,
    countryCodes: new Set(countries.map((c) => c.code)),
    adjudicate: opts.adjudicate === undefined
      ? (llmEnabled()
        ? (existing, draft) => adjudicateDuplicate({
          existing: {
            organisation: existing.organisationName, category: existing.category, reported_date: existing.reported_date,
            attack_date: existing.attack_date, description: existing.description, threat_actor: existing.actorName,
          },
          candidate: {
            organisation: draft.organisation_name, category: draft.category, reported_date: draft.reported_date,
            attack_date: draft.attack_date, description: draft.description, threat_actor: draft.threat_actor,
          },
        })
        : undefined)
      : opts.adjudicate ?? undefined,
  };

  const batchSize = env.llmBatchSize();
  const concurrency = env.llmConcurrency();
  const SAFETY_MS = 25_000;
  const retryLater = new Set<string>();
  try {
    return await processLoop();
  } finally {
    await releaseRetries(db, retryLater);
  }

  async function processLoop(): Promise<boolean> {
  while (Date.now() < opts.deadline - SAFETY_MS) {
    const claimed = await claimItems(db, run.id, batchSize * concurrency, Boolean(extractor));
    if (!claimed.length) {
      if (refused) throw new LlmUnavailableError(refused);
      return retryLater.size === 0;
    }

    const submitted = new Set(claimed.filter((i) => !i.extraction?.structured && i.extraction?.agent !== undefined).map((i) => i.id));
    const needsLlm = claimed.filter((i) => !i.extraction?.structured && !submitted.has(i.id));
    const extracted = new Map<string, ExtractionResult>();
    const failures = new Map<string, { message: string; permanent: boolean }>();
    let llmCalls = 0;
    let model: string | null = null;
    let unavailable: string | null = null;

    // Results from the scheduled Claude task get the same validation as API output.
    for (const item of claimed.filter((i) => submitted.has(i.id))) {
      const raw = item.extraction!.agent;
      const result = raw && typeof raw === "object" ? sanitizeResult({ ...raw, item_id: item.id }) : null;
      if (result) extracted.set(item.id, result);
      else {
        failures.set(item.id, { message: "The submitted extraction did not validate", permanent: true });
        // Forget it, so retrying the report from the admin asks the task again.
        await db.from("source_items").update({ extraction: null }).eq("id", item.id);
      }
    }

    if (needsLlm.length && !extractor) {
      for (const it of needsLlm) await db.from("source_items").update({ status: "needs_llm" }).eq("id", it.id);
    } else if (needsLlm.length && extractor) {
      const extract = extractor;
      const batches: ClaimedItem[][] = [];
      for (let i = 0; i < needsLlm.length; i += batchSize) batches.push(needsLlm.slice(i, i + batchSize));
      await mapLimit(batches, concurrency, async (batch) => {
        const inputs: ExtractionInput[] = batch.map((it) => ({
          id: it.id,
          title: it.title,
          publication: sources.get(it.source_id)?.name ?? "Unknown",
          publishedAt: it.published_at,
          url: it.url,
          text: it.body_text ?? it.excerpt ?? "",
        }));
        try {
          llmCalls++;
          const { results, info } = await extract(inputs);
          model = info.model;
          for (const [id, r] of results) extracted.set(id, r);
          for (const it of batch) if (!results.has(it.id)) failures.set(it.id, { message: "No result returned for this report", permanent: false });
        } catch (err) {
          const account = accountLevelError(err);
          if (account) {
            unavailable ??= account;
            return;
          }
          const refusal = err instanceof ModelRefusalError;
          for (const it of batch) failures.set(it.id, { message: (err as Error).message, permanent: refusal });
        }
      });
    }
    if (unavailable) {
      // Stop calling the API for the rest of this run, put back what it did not
      // finish, and still store everything that is ready.
      refused ??= unavailable;
      extractor = null;
      const unfinished = needsLlm.filter((it) => !extracted.has(it.id));
      for (const it of unfinished) failures.delete(it.id);
      await restoreItems(db, unfinished);
    }

    const delta: Counters = { llm_calls: llmCalls };
    const inc = (k: keyof Counters, n = 1) => { delta[k] = (delta[k] ?? 0) + n; };

    // Store sequentially so later reports can match incidents created earlier in the batch.
    for (const item of claimed) {
      const source = sources.get(item.source_id)!;
      const failure = failures.get(item.id);
      if (failure) {
        if (await failItem(db, item, failure.message, failure.permanent, retryLater)) inc("items_failed");
        await log(db, { runId: run.id, sourceId: item.source_id, stage: "extract", level: "warn",
          message: `Extraction failed for "${item.title.slice(0, 120)}": ${failure.message}` });
        continue;
      }
      try {
        if (item.extraction?.structured) {
          const outcome = await storeIncident(storeCtx, source, item, draftFromStructured(item.extraction.structured));
          tally(outcome, inc);
          await finishItem(db, item.id, { status: "processed", classification: "alleged_attack", error: null });
          inc("items_processed");
          continue;
        }
        const result = extracted.get(item.id);
        if (!result) continue; // needs_llm
        const outcomes: string[] = [];
        if (ATTACK_CLASSIFICATIONS.includes(result.classification)) {
          const verification = VERIFICATION_BY_CLASSIFICATION[result.classification as keyof typeof VERIFICATION_BY_CLASSIFICATION];
          for (const incident of result.incidents) {
            const draft: IncidentDraft = {
              ...incident,
              reported_date: incident.reported_date ?? isoDate(item.published_at) ?? isoDate(new Date())!,
              data_compromised: incident.data_compromised,
              verification,
            };
            const outcome = await storeIncident(storeCtx, source, item, draft);
            tally(outcome, inc);
            outcomes.push(outcome.action);
          }
        } else if (result.advisory && (result.advisory.cve_ids.length || source.source_type === "government")) {
          const existing = result.advisory.cve_ids.length
            ? await db.from("advisories").select("id").overlaps("cve_ids", result.advisory.cve_ids).limit(1)
            : { data: [] };
          if (!existing.data?.length) {
            await upsertAdvisory(db, {
              external_id: result.advisory.cve_ids.length ? `report:${result.advisory.cve_ids[0]}` : `report:${item.id}`,
              kind: result.classification === "vulnerability" ? "vulnerability" : "advisory",
              title: result.advisory.title,
              summary: result.advisory.summary,
              url: item.url,
              published_date: isoDate(item.published_at) ?? isoDate(new Date())!,
              cve_ids: result.advisory.cve_ids,
              vendor: result.advisory.vendor,
              product: result.advisory.product,
              cvss_score: null,
              severity: "unknown",
              exploited_in_wild: result.advisory.exploited_in_wild,
              ransomware_use: null,
              remediation_due: null,
            }, source.id, item.id);
            inc("advisories_upserted");
          }
        }
        await finishItem(db, item.id, {
          status: "processed",
          classification: result.classification,
          extraction: { ...result, outcomes },
          llm_model: submitted.has(item.id) ? AGENT_EXTRACTOR : model,
          body_text: null,
          error: result.dropped.length ? result.dropped.join("; ").slice(0, 1000) : null,
        });
        inc("items_processed");
      } catch (err) {
        const account = accountLevelError(err); // e.g. duplicate adjudication after credits ran out
        if (account) {
          await restoreItems(db, claimed.slice(claimed.indexOf(item)));
          await bump(db, run.id, delta);
          throw new LlmUnavailableError(account);
        }
        if (await failItem(db, item, (err as Error).message, false, retryLater)) inc("items_failed");
        await log(db, { runId: run.id, sourceId: item.source_id, stage: "store", level: "error",
          message: `Storing "${item.title.slice(0, 120)}" failed: ${(err as Error).message}` });
      }
    }
    await bump(db, run.id, delta);
  }
  // Out of time: is anything left that this run could handle?
  let left = db.from("source_items").select("id", { count: "exact", head: true }).eq("status", "pending").lt("attempts", 3);
  if (!extractor) left = left.not("extraction", "is", null);
  return ((await left).count ?? 0) === 0 && retryLater.size === 0;
  }
}

function tally(outcome: Awaited<ReturnType<typeof storeIncident>>, inc: (k: keyof Counters, n?: number) => void) {
  if (outcome.action === "created") inc(outcome.published ? "incidents_created" : "incidents_queued");
  else if (outcome.action === "merged") inc("incidents_updated");
}

// ---------------------------------------------------------------------------
// Finalize
// ---------------------------------------------------------------------------
export async function finalizeRun(db: Db, run: RunRow, opts: PipelineOptions, note?: string) {
  const r = await loadRun(db, run.id);
  const status = r.sources_attempted > 0 && r.sources_failed === r.sources_attempted
    ? "failed"
    : r.sources_failed > 0 || r.items_failed > 0 || note ? "partial" : "succeeded";
  const awaiting = await db.from("source_items").select("id", { count: "exact", head: true }).eq("status", "needs_llm");
  const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const parts = [
    `${r.sources_attempted - r.sources_failed}/${n(r.sources_attempted, "source")} fetched`,
    n(r.items_new, "new report"),
    `${r.items_processed} processed`,
    `${n(r.incidents_created, "incident")} published`,
    `${r.incidents_queued} queued for review`,
    `${r.incidents_updated} updated`,
    n(r.advisories_upserted, "advisory", "advisories"),
  ];
  if (r.items_failed) parts.push(`${n(r.items_failed, "report")} failed`);
  if ((awaiting.count ?? 0) > 0) parts.push(`${n(awaiting.count ?? 0, "report")} waiting for extraction`);
  if (note) parts.push(note);
  const summary = parts.join(" · ");
  must(await db.from("ingestion_runs").update({
    status, stage: "done", finished_at: new Date().toISOString(), heartbeat_at: new Date().toISOString(), summary,
  }).eq("id", run.id), "finalize run");
  await log(db, { runId: run.id, stage: "finalize", level: status === "failed" ? "error" : "info", message: `Run ${status}: ${summary}` });

  if (opts.generateBriefingOnFinish !== false) {
    try {
      const b = await generateBriefing(db, { runId: run.id });
      await log(db, { runId: run.id, stage: "briefing", message: b.message });
    } catch (err) {
      await log(db, { runId: run.id, stage: "briefing", level: "error", message: `Briefing generation failed: ${(err as Error).message}` });
    }
  }
  return { status, summary };
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------
export async function executeRun(db: Db, runId: string, opts: PipelineOptions): Promise<{ done: boolean; status?: string; summary?: string }> {
  let run = await loadRun(db, runId);
  try {
    if (run.stage === "fetch") {
      await fetchStage(db, run, opts);
      run = await loadRun(db, runId);
    }
    if (run.stage === "process") {
      let done: boolean;
      try {
        done = await processStage(db, run, opts);
      } catch (err) {
        if (!(err instanceof LlmUnavailableError)) throw err;
        await log(db, { runId, stage: "extract", level: "error",
          message: `The Claude API refused the request, so processing stopped: ${err.message.slice(0, 600)}` });
        const f = await finalizeRun(db, await loadRun(db, runId), opts,
          "processing stopped: the Claude API refused the account (check the API key and credit balance); reports stay queued");
        return { done: true, ...f };
      }
      if (!done) {
        run = await loadRun(db, runId);
        if (run.continuations < env.maxContinuations() && opts.requestContinuation) {
          await bump(db, runId, { continuations: 1 });
          const ok = await opts.requestContinuation(runId);
          if (ok) {
            await log(db, { runId, stage: "extract", message: `Time budget reached; continuing in a new invocation (#${run.continuations + 1}).` });
            return { done: false };
          }
          await log(db, { runId, stage: "extract", level: "warn", message: "Could not start a continuation (check the cron_secret in Vault or CRON_SECRET)." });
        }
        const f = await finalizeRun(db, run, opts, "remaining reports will be processed in the next run");
        return { done: true, ...f };
      }
      await bump(db, runId, {}, "finalize");
      run = await loadRun(db, runId);
    }
    if (run.stage === "finalize") {
      const f = await finalizeRun(db, run, opts);
      return { done: true, ...f };
    }
    return { done: true, status: run.status };
  } catch (err) {
    await log(db, { runId, stage: "finalize", level: "error", message: `Run aborted: ${(err as Error).message}` });
    await db.from("ingestion_runs").update({
      status: "failed", stage: "done", finished_at: new Date().toISOString(), summary: `Aborted: ${(err as Error).message}`.slice(0, 1000),
    }).eq("id", runId);
    return { done: true, status: "failed", summary: (err as Error).message };
  }
}
