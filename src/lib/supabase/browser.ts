"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEMO_MODE, SUPABASE_ANON_KEY, SUPABASE_URL, hasSupabase } from "../config";

let client: SupabaseClient | null = null;

/** Browser client used by the admin dashboard (session kept in localStorage). */
export function browserDb(): SupabaseClient | null {
  if (DEMO_MODE || !hasSupabase) return null;
  client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "cyberattacks-admin" },
  });
  return client;
}
