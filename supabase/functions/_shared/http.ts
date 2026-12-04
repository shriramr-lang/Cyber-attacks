export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export class FetchError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class ConfigError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch with timeout and retries (network errors, 429 and 5xx).
 * Backoff: 1s, 3s, 9s ...
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number } = {},
): Promise<Response> {
  const { timeoutMs = 20_000, retries = 2, ...rest } = init;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...rest, signal: controller.signal, redirect: "follow" });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        lastError = new FetchError(`HTTP ${res.status} from ${new URL(url).host}`, res.status);
        await res.body?.cancel();
      } else {
        await res.body?.cancel();
        throw new FetchError(`HTTP ${res.status} from ${new URL(url).host}`, res.status);
      }
    } catch (err) {
      if (err instanceof FetchError && err.status && err.status < 500 && err.status !== 429) throw err;
      if (err instanceof DOMException && err.name === "AbortError") {
        lastError = new FetchError(`Timed out after ${timeoutMs}ms fetching ${new URL(url).host}`);
      } else if (err instanceof TypeError) {
        // Network-level failure (DNS, TLS, connection refused, blocked egress).
        const cause = (err as { cause?: unknown }).cause;
        const detail = cause instanceof Error ? cause.message : err.message;
        lastError = new FetchError(`Could not connect to ${new URL(url).host} (${detail})`);
      } else {
        lastError = err;
      }
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) await sleep(1000 * 3 ** attempt);
  }
  throw lastError instanceof Error ? lastError : new FetchError(String(lastError));
}
