// Background execution helper. On Supabase Edge Runtime, EdgeRuntime.waitUntil
// keeps the worker alive after the response is sent; elsewhere (local Deno) the
// promise simply keeps running.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export function runInBackground(task: Promise<unknown>) {
  const guarded = task.catch((err) => console.error("background task failed", err));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(guarded);
}
