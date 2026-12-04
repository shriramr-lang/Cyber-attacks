"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isConfigured } from "../config";

let client: SupabaseClient | null = null;

/** Browser client used by the admin dashboard (session kept in localStorage). */
export function browserDb(): SupabaseClient | null {
  if (!isConfigured) return null;
  client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "cyberattacks-admin" },
  });
  return client;
}
