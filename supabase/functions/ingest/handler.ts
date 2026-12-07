// POST /functions/v1/ingest
//   body: { trigger?: "cron"|"manual"|"continuation", mode?: "resume", run_id?: string,
//           sources?: string[] (slugs), wait?: boolean }
// Auth: x-cron-secret header (scheduler) or an administrator's JWT.
import { authorize, cronSecret } from "../_shared/auth.ts";
import { env } from "../_shared/env.ts";
import { corsHeaders, json } from "../_shared/http.ts";
import { activeRun, createRun, executeRun, isAlive, loadRun, reapStaleRuns } from "../_shared/pipeline.ts";
import { log } from "../_shared/store.ts";
import { type Db, serviceClient } from "../_shared/supabase.ts";
import { runInBackground } from "../_shared/runtime.ts";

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
    trigger?: string; mode?: string; run_id?: string; sources?: string[]; wait?: boolean;
  };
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
      const pending = await db.from("source_items").select("id", { count: "exact", head: true }).eq("status", "pending").lt("attempts", 3);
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
      message: caller.kind === "admin" ? `Manual refresh triggered by ${caller.email ?? caller.userId}.` : `Scheduled run started (${trigger}).`,
    });
  }

  const work = executeRun(db, runId, {
    deadline,
    sourceSlugs: Array.isArray(body.sources) ? body.sources.filter((s) => typeof s === "string") : undefined,
    requestContinuation: (id) => requestContinuation(db, id),
  });

  if (body.wait) {
    const result = await work;
    return json({ run_id: runId, ...result });
  }
  runInBackground(work);
  return json({ status: "accepted", run_id: runId }, 202);
}
