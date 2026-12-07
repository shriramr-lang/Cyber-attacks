// POST /functions/v1/ingest
//   body: { trigger?: "cron"|"manual"|"continuation", mode?: "resume", run_id?: string,
//           sources?: string[] (slugs), wait?: boolean,
//           backfill?: { max_age_days: number, start_page?: number, max_pages?: number } }
// backfill starts a one-off run that also reads older archive pages (see README).
// Auth: x-cron-secret header (scheduler) or an administrator's JWT.
import { authorize, cronSecret } from "../_shared/auth.ts";
import { env, llmEnabled } from "../_shared/env.ts";
import { corsHeaders, json } from "../_shared/http.ts";
import { activeRun, createRun, executeRun, isAlive, loadRun, reapStaleRuns } from "../_shared/pipeline.ts";
import { log } from "../_shared/store.ts";
import { type Db, serviceClient } from "../_shared/supabase.ts";
import { runInBackground } from "../_shared/runtime.ts";
import type { Backfill } from "../_shared/types.ts";

const int = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** Validates the optional backfill request. Returns an error message when invalid. */
export function parseBackfill(v: unknown): { backfill?: Backfill; error?: string } {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) return { error: "backfill must be an object" };
  const o = v as Record<string, unknown>;
  const maxAgeDays = int(o.max_age_days, 1, 730);
  const startPage = o.start_page === undefined ? 1 : int(o.start_page, 1, 1000);
  const maxPages = o.max_pages === undefined ? 30 : int(o.max_pages, 1, 100);
  if (maxAgeDays === null) return { error: "backfill.max_age_days must be an integer from 1 to 730" };
  if (startPage === null) return { error: "backfill.start_page must be an integer from 1 to 1000" };
  if (maxPages === null) return { error: "backfill.max_pages must be an integer from 1 to 100" };
  return { backfill: { maxAgeDays, startPage, maxPages } };
}

async function requestContinuation(db: Db, runId: string): Promise<boolean> {
  const base = env.functionsBaseUrl();
  const secret = await cronSecret(db);
  if (!base || !secret) return false;
  try {
    const res = await fetch(`${base}/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify({ trigger: "continuation", run_id: runId }),
    });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const startedAt = Date.now();
  const db = serviceClient();
  const caller = await authorize(req, db);
  if (!caller) return json({ error: "Unauthorized" }, 401);

  const body = await req.json().catch(() => ({})) as {
    trigger?: string; mode?: string; run_id?: string; sources?: string[]; wait?: boolean; backfill?: unknown;
  };
  const { backfill, error: backfillError } = parseBackfill(body.backfill);
  if (backfillError) return json({ error: backfillError }, 400);
  const deadline = startedAt + env.timeBudgetMs();
  await reapStaleRuns(db);

  let runId: string;
  if (body.run_id) {
    // Continuation of an existing run.
    const run = await loadRun(db, body.run_id).catch(() => null);
    if (!run || run.status !== "running") return json({ error: "Run is not active" }, 409);
    runId = run.id;
  } else if (body.mode === "resume") {
    // Watchdog: continue a run whose chain broke, or drain leftover reports.
    const running = await activeRun(db);
    if (running && isAlive(running)) return json({ status: "noop", reason: "A run is in progress", run_id: running.id });
    if (running) runId = running.id;
    else {
      // Reports stored while no LLM was configured count too once one is.
      const waiting = llmEnabled() ? ["pending", "needs_llm"] : ["pending"];
      const pending = await db.from("source_items").select("id", { count: "exact", head: true }).in("status", waiting).lt("attempts", 3);
      if (!pending.count) return json({ status: "noop", reason: "Nothing pending" });
      runId = (await createRun(db, "continuation", null, "process")).id;
    }
  } else {
    const running = await activeRun(db);
    if (running && isAlive(running)) return json({ error: "An ingestion run is already in progress", run_id: running.id }, 409);
    const trigger = caller.kind === "admin" ? "manual" : body.trigger === "cron" ? "cron" : "manual";
    const run = await createRun(db, trigger, caller.kind === "admin" ? caller.userId : null);
    runId = run.id;
    await log(db, {
      runId, stage: "fetch",
      message: (caller.kind === "admin" ? `Manual refresh triggered by ${caller.email ?? caller.userId}` : `Scheduled run started (${trigger})`) +
        (backfill ? " with an archive backfill." : "."),
    });
  }

  const work = executeRun(db, runId, {
    deadline,
    sourceSlugs: Array.isArray(body.sources) ? body.sources.filter((s) => typeof s === "string") : undefined,
    // Only a new run fetches; continuations and resumes go straight to processing.
    backfill: body.run_id || body.mode === "resume" ? undefined : backfill,
    requestContinuation: (id) => requestContinuation(db, id),
  });

  if (body.wait) {
    const result = await work;
    return json({ run_id: runId, ...result });
  }
  runInBackground(work);
  return json({ status: "accepted", run_id: runId }, 202);
}
