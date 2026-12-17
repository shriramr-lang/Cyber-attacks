import { isConfigured } from "@/lib/config";
import { getIndexRaw } from "@/lib/data";

// Compact, column-oriented index of every published incident. Feeds the home
// page chart, map and trends on the client. Cached at the edge and in Next's data cache.
export const revalidate = 300;

export async function GET() {
  if (!isConfigured) {
    return Response.json({ configured: false, generated_at: null, columns: [], rows: [] });
  }
  const raw = await getIndexRaw();
  return Response.json(raw, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
  });
}
