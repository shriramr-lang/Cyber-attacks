// Who may trigger the pipeline: the scheduler (x-cron-secret) or a signed-in
// administrator (Supabase Auth JWT whose user is listed in public.admin_users).
import { env } from "./env.ts";
import type { Db } from "./supabase.ts";

export type Caller = { kind: "cron" } | { kind: "admin"; userId: string; email: string | null };

function timingSafeEqual(a: string, b: string) {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

let vaultSecret: string | undefined;

/**
 * The scheduler's shared secret: the CRON_SECRET function secret if set,
 * otherwise the value generated in Supabase Vault (read through a
 * service-role-only RPC, see migration 20261207000100_cron_secret.sql).
 */
export async function cronSecret(db: Db): Promise<string | null> {
  const fromEnv = env.cronSecret();
  if (fromEnv) return fromEnv;
  if (vaultSecret) return vaultSecret;
  const { data, error } = await db.rpc("pipeline_cron_secret");
  if (error) {
    console.error("Could not read the cron secret from Vault:", error.message);
    return null;
  }
  if (typeof data === "string" && data.length >= 16) vaultSecret = data;
  return vaultSecret ?? null;
}

export async function authorize(req: Request, db: Db): Promise<Caller | null> {
  const provided = req.headers.get("x-cron-secret");
  if (provided) {
    const secret = await cronSecret(db);
    if (secret && secret.length >= 16 && timingSafeEqual(provided, secret)) return { kind: "cron" };
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const admin = await db.from("admin_users").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!admin.data) return null;
  return { kind: "admin", userId: data.user.id, email: data.user.email ?? null };
}
