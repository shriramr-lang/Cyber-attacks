import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isConfigured, PUBLIC_DATA_TAG, REVALIDATE_SECONDS, SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";

let client: SupabaseClient | null = null;

/**
 * Anonymous, read-only client for server components. Requests go through
 * Next's data cache (tagged so the admin dashboard can revalidate on publish).
 * Row Level Security limits it to published, sourced records.
 */
export function publicDb(): SupabaseClient {
  if (!isConfigured) throw new NotConfiguredError();
  client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, next: { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_DATA_TAG] } }),
    },
  });
  return client;
}

export class NotConfiguredError extends Error {
  constructor() {
    super("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).");
  }
}
