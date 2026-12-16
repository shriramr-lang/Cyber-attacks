import type { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { pageFacts, toRss, type PageFacts } from "@/lib/reading-list";

// A private reading list, served as RSS so the Sheet's feed reader can queue
// articles that none of the subscribed feeds carry. The links are a JSON array in
// the READING_LIST_URLS environment variable. The access token is derived from the
// private SHEET_API_URL, so whoever can reach the Sheet can compute it and nobody
// else can. Without the list, or with a wrong token, this is a 404.
export const maxDuration = 120;

const USER_AGENT = "Mozilla/5.0 (compatible; CyberattacksFYI/1.0; +https://cyberattacks-fyi.vercel.app/methodology)";
const CONCURRENCY = 8;
const TIMEOUT_MS = 12000;

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

function tokenMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function listFromEnv(): string[] {
  try {
    const raw: unknown = JSON.parse(process.env.READING_LIST_URLS ?? "[]");
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((u): u is string => typeof u === "string" && /^https:\/\/[^\s]+$/.test(u)))].slice(0, 200);
  } catch {
    return [];
  }
}

type Fetched = PageFacts & { status: number | null; error: string };

async function fetchPage(url: string): Promise<Fetched> {
  const empty = { url, title: "", published: null, site: "", description: "", text: "" };
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
      cache: "no-store",
    });
    if (!res.ok) return { ...empty, status: res.status, error: `HTTP ${res.status}` };
    return { ...pageFacts(url, await res.text()), status: res.status, error: "" };
  } catch (err) {
    return { ...empty, status: null, error: String((err as Error)?.message ?? err).slice(0, 200) };
  }
}

async function fetchAll(urls: string[]): Promise<Fetched[]> {
  const out: Fetched[] = new Array(urls.length);
  let next = 0;
  async function worker() {
    while (next < urls.length) {
      const i = next++;
      out[i] = await fetchPage(urls[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return out;
}

/** sha256 of "reading-list:" + SHEET_API_URL, first 40 hex characters. */
function expectedToken(): string {
  const sheet = process.env.SHEET_API_URL ?? "";
  return sheet ? createHash("sha256").update(`reading-list:${sheet}`).digest("hex").slice(0, 40) : "";
}

export async function GET(request: NextRequest) {
  const expected = expectedToken();
  const given = request.nextUrl.searchParams.get("t") ?? "";
  if (!expected || !tokenMatches(given, expected)) return notFound();
  const urls = listFromEnv();
  if (!urls.length) return notFound();

  const pages = await fetchAll(urls);
  // ?format=json is for checking the list before the Sheet reads it.
  if (request.nextUrl.searchParams.get("format") === "json") {
    return Response.json({ fetched_at: new Date().toISOString(), pages }, { headers: { "Cache-Control": "no-store" } });
  }
  return new Response(toRss(pages, request.nextUrl.origin), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
