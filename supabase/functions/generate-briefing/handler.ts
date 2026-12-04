// POST /functions/v1/generate-briefing
//   body: { edition_date?: "YYYY-MM-DD", force?: boolean }
// Auth: x-cron-secret header or an administrator's JWT.
import { authorize } from "../_shared/auth.ts";
import { generateBriefing } from "../_shared/briefing.ts";
import { corsHeaders, json } from "../_shared/http.ts";
import { log } from "../_shared/store.ts";
import { serviceClient } from "../_shared/supabase.ts";

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const db = serviceClient();
  const caller = await authorize(req, db);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const body = await req.json().catch(() => ({})) as { edition_date?: string; force?: boolean };
  const editionDate = body.edition_date && /^\d{4}-\d{2}-\d{2}$/.test(body.edition_date) ? body.edition_date : undefined;
  try {
    const result = await generateBriefing(db, { editionDate, force: Boolean(body.force) });
    await log(db, { runId: null, stage: "briefing", message: result.message });
    return json(result);
  } catch (err) {
    await log(db, { runId: null, stage: "briefing", level: "error", message: `Briefing generation failed: ${(err as Error).message}` });
    return json({ error: (err as Error).message }, 500);
  }
}
