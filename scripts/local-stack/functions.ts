// Local stand-in for `supabase functions serve` when Docker is unavailable.
// Serves both Edge Functions on one port; the local gateway proxies
// /functions/v1/<name> here (LOCAL_FUNCTIONS_URL, default http://127.0.0.1:54340).
//
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=... \
//     deno run -A scripts/local-stack/functions.ts
//
// Prefer `supabase functions serve` whenever the Supabase CLI is available.
import { handler as ingest } from "../../supabase/functions/ingest/handler.ts";
import { handler as generateBriefing } from "../../supabase/functions/generate-briefing/handler.ts";

const routes: Record<string, (req: Request) => Promise<Response>> = {
  "/ingest": ingest,
  "/generate-briefing": generateBriefing,
};

const port = Number(Deno.env.get("LOCAL_FUNCTIONS_PORT") ?? 54340);
Deno.serve({ port, hostname: "127.0.0.1" }, (req) => {
  const route = routes[new URL(req.url).pathname];
  return route ? route(req) : new Response(JSON.stringify({ error: "Unknown function" }), { status: 404 });
});
