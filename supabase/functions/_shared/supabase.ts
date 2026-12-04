import { createClient, type SupabaseClient } from "./deps.ts";
import { env } from "./env.ts";

export type Db = SupabaseClient;

/** Service-role client. Server-side only: bypasses RLS. */
export function serviceClient(): Db {
  const url = env.supabaseUrl();
  const key = env.serviceRoleKey();
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for Edge Functions.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Throws on Supabase errors; returns data. */
export function must<T>(result: { data: T; error: { message: string } | null }, context: string): T {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}
