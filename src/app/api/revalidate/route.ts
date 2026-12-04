import { revalidateTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { DEMO_MODE, hasSupabase, PUBLIC_DATA_TAG, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

/**
 * Lets an administrator refresh the public pages immediately after approving,
 * editing or publishing something (otherwise pages refresh within 5 minutes).
 * Requires the caller's Supabase session token and admin membership.
 */
export async function POST(request: Request) {
  if (DEMO_MODE || !hasSupabase) return Response.json({ error: "Not configured" }, { status: 503 });
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (i, init) => fetch(i, { ...init, cache: "no-store" }) },
  });
  const { data: user, error } = await db.auth.getUser(token);
  if (error || !user.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const admin = await db.rpc("is_admin");
  if (admin.error || admin.data !== true) return Response.json({ error: "Forbidden" }, { status: 403 });

  revalidateTag(PUBLIC_DATA_TAG, "max");
  return Response.json({ revalidated: true, at: new Date().toISOString() });
}
