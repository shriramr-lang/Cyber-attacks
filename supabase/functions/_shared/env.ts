// Runtime configuration. Every value comes from Edge Function secrets/env vars;
// nothing sensitive is hard-coded or sent to the browser.
const get = (name: string): string | undefined => {
  const v = Deno.env.get(name);
  return v === undefined || v === "" ? undefined : v;
};
const num = (name: string, fallback: number) => {
  const v = Number(get(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const env = {
  supabaseUrl: () => get("SUPABASE_URL"),
  serviceRoleKey: () => get("SUPABASE_SERVICE_ROLE_KEY") ?? get("SUPABASE_SECRET_KEY"),
  cronSecret: () => get("CRON_SECRET"),
  anthropicApiKey: () => get("ANTHROPIC_API_KEY"),
  llmModel: () => get("LLM_MODEL") ?? "claude-opus-5-5",
  llmEffort: () => (get("LLM_EFFORT") ?? "medium") as "low" | "medium" | "high" | "xhigh" | "max",
  llmBatchSize: () => num("LLM_BATCH_SIZE", 6),
  llmConcurrency: () => num("LLM_CONCURRENCY", 3),
  autoPublishMinConfidence: () => num("AUTO_PUBLISH_MIN_CONFIDENCE", 0.75),
  briefingAutoPublish: () => get("BRIEFING_AUTO_PUBLISH") === "true",
  timeBudgetMs: () => num("PIPELINE_TIME_BUDGET_MS", 110_000),
  maxContinuations: () => num("PIPELINE_MAX_CONTINUATIONS", 12),
  fetchUserAgent: () => get("FETCH_USER_AGENT") ?? "CyberattacksFYI/1.0 (+https://cyberattacks.fyi/methodology)",
  secUserAgent: () => get("SEC_USER_AGENT"),
  nvdApiKey: () => get("NVD_API_KEY"),
  functionsBaseUrl: () => get("FUNCTIONS_BASE_URL") ?? (get("SUPABASE_URL") ? `${get("SUPABASE_URL")}/functions/v1` : undefined),
};

export function llmEnabled(): boolean {
  return Boolean(env.anthropicApiKey());
}
