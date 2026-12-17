// Runtime configuration. Apart from whether SHEET_API_URL is set, only
// NEXT_PUBLIC_* values are read here. No secret is ever read in this file.
export const SITE_NAME = "Cyberattacks.fyi";
export const SITE_TAGLINE = "A public record of cyberattacks happening around the world.";
export const SITE_DESCRIPTION =
  "A public, searchable record of publicly reported cyberattacks around the world. Every incident links to its original sources. Updated daily.";

// On Vercel, fall back to the project's production domain (a system variable Vercel exposes at build time).
const VERCEL_URL = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || (VERCEL_URL ? `https://${VERCEL_URL}` : "http://localhost:3000")).replace(/\/$/, "");
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

/**
 * The beehiiv subscribe form for the weekly email (beehiiv: Grow, Subscribe forms).
 * Public by design: it is the ID in the form's embed code. No signup box shows without it.
 */
const BEEHIIV_FORM = (process.env.NEXT_PUBLIC_BEEHIIV_FORM_ID || "").trim();
export const BEEHIIV_FORM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(BEEHIIV_FORM) ? BEEHIIV_FORM : null;

/**
 * Demo mode: the public pages show a generated, entirely fictional dataset
 * (src/lib/demo), every page says so, search engines are told not to index
 * the site and the editorial dashboard is switched off. Off unless
 * NEXT_PUBLIC_DEMO_MODE=1. Never enable it on the real site.
 */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

/** True when the site can reach a Supabase project. */
export const hasSupabase = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * True when the public pages read the Google Sheet (sheet/Code.gs) instead of
 * Supabase. SHEET_API_URL is server-only, so this is false in the browser;
 * only use it in server code.
 */
export const hasSheet = !DEMO_MODE && Boolean(process.env.SHEET_API_URL);

/** True when the public pages have data to show (the sheet, Supabase, or the demo dataset). */
export const isConfigured = DEMO_MODE || hasSheet || hasSupabase;

/** Public data is cached for this many seconds (pages and API routes). */
export const REVALIDATE_SECONDS = 300;
export const PUBLIC_DATA_TAG = "public-data";
export const PAGE_SIZE = 50;

/** Plum's cyber insurance page. Every call to action on /about (and the incident pages' cover note) goes here. */
export const PLUM_CYBER_URL = "https://www.plumhq.com/buy-cyber-insurance";
export function plumCyberUrl(placement: string) {
  return `${PLUM_CYBER_URL}?utm_source=cyberattacks.fyi&utm_medium=referral&utm_campaign=${encodeURIComponent(placement)}`;
}
