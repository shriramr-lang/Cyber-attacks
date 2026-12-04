// Runtime configuration. Only NEXT_PUBLIC_* values are read here; every
// secret (service role key, LLM key, cron secret) lives in Supabase.
export const SITE_NAME = "Cyberattacks.fyi";
export const SITE_TAGLINE = "A public record of cyberattacks happening around the world.";
export const SITE_DESCRIPTION =
  "A public, searchable record of publicly reported cyberattacks around the world. Every incident links to its original sources. Updated daily.";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

/** True when the site can reach a Supabase project. */
export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/** Public data is cached for this many seconds (pages and API routes). */
export const REVALIDATE_SECONDS = 300;
export const PUBLIC_DATA_TAG = "public-data";
export const PAGE_SIZE = 50;
