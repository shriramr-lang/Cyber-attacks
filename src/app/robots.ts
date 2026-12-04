import type { MetadataRoute } from "next";
import { DEMO_MODE, SITE_URL } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  // The demo shows fictional records: keep it out of search engines entirely.
  if (DEMO_MODE) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
