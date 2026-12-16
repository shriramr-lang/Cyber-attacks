import type { Metadata } from "next";
import { SITE_NAME } from "./config";

/** The site's share image (src/app/opengraph-image.tsx). */
export const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Cyberattacks.fyi: a public record of cyberattacks happening around the world",
};

type OpenGraph = NonNullable<Metadata["openGraph"]>;

/**
 * Share tags for a page. A page that sets openGraph replaces the layout's tags entirely,
 * so every page sets its own title, URL and image here. Pass image: false where the
 * route has its own opengraph-image file, which then supplies the image.
 */
export function social(
  title: string,
  description: string,
  path: string,
  opts: { type?: "website" | "article"; image?: boolean; extra?: Record<string, string | undefined> } = {},
): Pick<Metadata, "openGraph" | "twitter"> {
  const image = opts.image !== false;
  return {
    openGraph: {
      type: opts.type ?? "website",
      siteName: SITE_NAME,
      locale: "en_GB",
      title,
      description,
      url: path,
      ...(image ? { images: [OG_IMAGE] } : {}),
      ...opts.extra,
    } as OpenGraph,
    twitter: { card: "summary_large_image", title, description, ...(image ? { images: [OG_IMAGE.url] } : {}) },
  };
}

/** Title, description, canonical URL and share tags for a page with a fixed address. */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return { title, description, alternates: { canonical: path }, ...social(title, description, path) };
}
