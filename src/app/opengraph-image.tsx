import { ImageResponse } from "next/og";
import { SITE_NAME } from "@/lib/config";

export const alt = "Cyberattacks.fyi: a public record of cyberattacks happening around the world";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TAGS = [
  { text: "Ransomware", bg: "#FDEBEC", fg: "#9F2F2D" },
  { text: "Data breach", bg: "#FBECDD", fg: "#8A4A12" },
  { text: "Phishing", bg: "#FBF3DB", fg: "#6F5200" },
  { text: "Supply chain", bg: "#E7F3F8", fg: "#1F5A80" },
  { text: "DDoS", bg: "#F4F0F8", fg: "#5E3F86" },
];

// The renderer over-measures some words ("Cyberattacks") and leaves a wide gap after them.
// Joining words with no-break spaces avoids it, so each line is set by hand.
const nb = (text: string) => text.replace(/ /g, "\u00A0");

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: 72, color: "#37352f" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 600 }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, background: "#37352f", display: "flex", alignItems: "flex-end", justifyContent: "flex-end", padding: 8 }}>
            <div style={{ width: 13, height: 13, borderRadius: 2, background: "#e03e3e" }} />
          </div>
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5 }}>
            <div style={{ display: "flex" }}>{nb("Cyberattacks are happening")}</div>
            <div style={{ display: "flex" }}>{nb("everywhere.")}</div>
          </div>
          <div style={{ display: "flex", fontSize: 34, color: "#5f5e5b" }}>{nb("A public record of cyberattacks happening around the world.")}</div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {TAGS.map((t) => (
            <div key={t.text} style={{ display: "flex", background: t.bg, color: t.fg, fontSize: 26, padding: "4px 14px", borderRadius: 6 }}>
              {t.text}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
