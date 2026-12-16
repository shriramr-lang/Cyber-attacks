// Clean, readable URLs for the browse pages: /countries/india, /attacks/ransomware,
// /industries/healthcare. Search engines index these; the filtered database views are not.
import { COUNTRIES, countryByCode, type Country } from "./countries";
import { CATEGORIES, INDUSTRIES } from "./taxonomy";
import type { AttackCategory, IndexEntry } from "./types";

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const COUNTRY_BY_SLUG = new Map(COUNTRIES.map((c) => [slugify(c.name), c]));

export function countrySlug(code: string): string | null {
  const c = countryByCode(code);
  return c ? slugify(c.name) : null;
}
export function countryFromSlug(slug: string): Country | null {
  return COUNTRY_BY_SLUG.get(slug) ?? null;
}
export function countryHref(code: string | null | undefined): string {
  const slug = code ? countrySlug(code) : null;
  return slug ? `/countries/${slug}` : "/countries";
}

// Names read with "the" in a sentence: "Cyberattacks in the United States".
const WITH_THE = new Set([
  "Bahamas",
  "Central African Republic",
  "Comoros",
  "Czech Republic",
  "Dominican Republic",
  "Gambia",
  "Maldives",
  "Netherlands",
  "Philippines",
  "Republic of the Congo",
  "Seychelles",
  "Vatican City",
]);
export function countryInSentence(name: string): string {
  return WITH_THE.has(name) || name.startsWith("United ") || name.endsWith(" Islands") ? `the ${name}` : name;
}

export const categorySlug = (c: AttackCategory) => c.replace(/_/g, "-");
const CATEGORY_BY_SLUG = new Map(CATEGORIES.map((c) => [categorySlug(c.value), c]));
export function categoryFromSlug(slug: string) {
  return CATEGORY_BY_SLUG.get(slug) ?? null;
}
export const categoryHref = (c: AttackCategory) => `/attacks/${categorySlug(c)}`;

const INDUSTRY_BY_SLUG = new Map(INDUSTRIES.map((i) => [i.slug, i]));
export function industryFromSlug(slug: string) {
  return INDUSTRY_BY_SLUG.get(slug) ?? null;
}
export const industryHref = (slug: string) => `/industries/${slug}`;

/**
 * Pages with fewer records than this are kept out of search results (noindex)
 * and out of the sitemap, so thin pages do not dilute the site.
 */
export const MIN_INDEXABLE = 3;

export interface Tally<K extends string = string> {
  key: K;
  n: number;
}

/** Counts entries by a key, largest first, ties broken by key. */
export function tally<K extends string>(entries: IndexEntry[], key: (e: IndexEntry) => K | null | undefined): Tally<K>[] {
  const m = new Map<K, number>();
  for (const e of entries) {
    const k = key(e);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

/** The latest reported date among the entries, or null. */
export function latestReported(entries: IndexEntry[]): string | null {
  let best: string | null = null;
  for (const e of entries) if (!best || e.reported > best) best = e.reported;
  return best;
}

/** How each attack type reads as a page title, and in the middle of a sentence. */
export const CATEGORY_TITLE: Record<AttackCategory, { title: string; phrase: string }> = {
  ransomware: { title: "Ransomware attacks", phrase: "ransomware attacks" },
  data_breach: { title: "Data breaches", phrase: "data breaches" },
  phishing: { title: "Phishing attacks", phrase: "phishing attacks" },
  ddos: { title: "DDoS attacks", phrase: "DDoS attacks" },
  malware: { title: "Malware attacks", phrase: "malware attacks" },
  business_email_compromise: { title: "Business email compromise attacks", phrase: "business email compromise attacks" },
  supply_chain: { title: "Supply chain attacks", phrase: "supply chain attacks" },
  insider_threat: { title: "Insider threat incidents", phrase: "insider threat incidents" },
  cloud_compromise: { title: "Cloud compromise incidents", phrase: "cloud compromise incidents" },
  espionage: { title: "Cyber espionage incidents", phrase: "cyber espionage incidents" },
  other: { title: "Other cyberattacks", phrase: "other cyberattacks" },
};

/** "data breaches and ransomware attacks", from the two most common attack types. */
export function topCategoriesPhrase(entries: IndexEntry[]): string | null {
  const top = tally(entries, (e) => (e.category === "other" ? null : e.category)).slice(0, 2);
  if (!top.length) return null;
  return top.map((t) => CATEGORY_TITLE[t.key].phrase).join(" and ");
}

/** An industry name for use in a sentence: "financial services and insurance". */
export function industryInSentence(name: string): string {
  return name.replace(/ & /g, " and ").replace(/^[A-Z][a-z]/, (c) => c.toLowerCase());
}
