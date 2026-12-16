import { ImageResponse } from "next/og";
import { CATEGORY_TONE, VERIFICATION_TONE } from "@/components/Tag";
import { isConfigured, SITE_NAME } from "@/lib/config";
import { getIncident, publicIdFromSlug } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABEL, VERIFICATION_LABEL } from "@/lib/taxonomy";

export const alt = "Summary of a cyberattack record on Cyberattacks.fyi";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

// The renderer over-measures some words and leaves a wide gap after them. No-break
// spaces avoid it, so they are used wherever the text fits on one line anyway.
const nb = (text: string) => text.replace(/ /g, "\u00A0");

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const id = publicIdFromSlug(slug);
  const i = isConfigured && id ? await getIncident(id).catch(() => null) : null;
  const name = i?.organisation_name ?? SITE_NAME;
  const cat = i ? CATEGORY_TONE[i.category] : null;
  const ver = i ? VERIFICATION_TONE[i.verification_status] : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: 72, color: "#37352f" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 600 }}>
          <div style={{ width: 40, height: 40, borderRadius: 8, background: "#37352f", display: "flex", alignItems: "flex-end", justifyContent: "flex-end", padding: 7 }}>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: "#e03e3e" }} />
          </div>
          {SITE_NAME}
          {i && <div style={{ display: "flex", marginLeft: "auto", fontSize: 26, color: "#73726e", fontWeight: 400 }}>{i.public_id}</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {i && cat && ver && (
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ display: "flex", background: cat.bg, color: cat.fg, fontSize: 28, padding: "4px 14px", borderRadius: 6 }}>{CATEGORY_LABEL[i.category]}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, background: ver.bg, color: ver.fg, fontSize: 28, padding: "4px 14px", borderRadius: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: 6, background: ver.dot }} />
                {VERIFICATION_LABEL[i.verification_status]}
              </div>
            </div>
          )}
          <div style={{ display: "flex", fontSize: name.length > 24 ? 60 : 78, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5 }}>
            {name.length > 24 ? name : nb(name)}
          </div>
        </div>
        <div style={{ display: "flex", gap: 40, fontSize: 28, color: "#5f5e5b" }}>
          {i && <div style={{ display: "flex" }}>{nb(i.country_name ?? "Country not disclosed")}</div>}
          {i && <div style={{ display: "flex" }}>{nb(`Reported ${formatDate(i.reported_date)}`)}</div>}
          {!i && <div style={{ display: "flex" }}>{nb("A public record of cyberattacks happening around the world.")}</div>}
        </div>
      </div>
    ),
    size,
  );
}
