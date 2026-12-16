import Link from "next/link";
import { CATEGORY_LABEL, SEVERITY_LABEL, VERIFICATION_LABEL } from "@/lib/taxonomy";
import type { AttackCategory, Severity, VerificationStatus } from "@/lib/types";

type Tone = { bg: string; fg: string; dot?: string };

// Notion's tag colours. Every text and background pair passes WCAG AA (4.5:1 or better).
const RED: Tone = { bg: "#FDEBEC", fg: "#9F2F2D" };
const ORANGE: Tone = { bg: "#FBECDD", fg: "#8A4A12" };
const YELLOW: Tone = { bg: "#FBF3DB", fg: "#6F5200" };
const BLUE: Tone = { bg: "#E7F3F8", fg: "#1F5A80" };
const PINK: Tone = { bg: "#FBF2F5", fg: "#8C2F63" };
const PURPLE: Tone = { bg: "#F4F0F8", fg: "#5E3F86" };
const BROWN: Tone = { bg: "#F4EEEE", fg: "#6B4532" };
const GREEN: Tone = { bg: "#EDF3EC", fg: "#2F5E3F" };
const TEAL: Tone = { bg: "#E4F2F0", fg: "#205A54" };
const SLATE: Tone = { bg: "#E8ECF2", fg: "#36465F" };
const GREY: Tone = { bg: "#F1F1EF", fg: "#55534E" };

export const CATEGORY_TONE: Record<AttackCategory, Tone> = {
  ransomware: RED,
  data_breach: ORANGE,
  phishing: YELLOW,
  supply_chain: BLUE,
  malware: PINK,
  ddos: PURPLE,
  business_email_compromise: BROWN,
  insider_threat: GREEN,
  cloud_compromise: TEAL,
  espionage: SLATE,
  other: GREY,
};

export const VERIFICATION_TONE: Record<VerificationStatus, Tone> = {
  confirmed: { ...GREEN, dot: "#4F9768" },
  reported: { ...YELLOW, dot: "#CB9433" },
  alleged: { ...GREY, dot: "#A6A299" },
};

export const SEVERITY_TONE: Record<Severity, Tone> = {
  critical: RED,
  high: ORANGE,
  medium: YELLOW,
  low: GREY,
  unknown: GREY,
};

export function Tag({ tone, children, href, title }: { tone: Tone; children: React.ReactNode; href?: string; title?: string }) {
  const style = { background: tone.bg, color: tone.fg };
  const body = (
    <>
      {tone.dot && <span className="tag-dot" style={{ background: tone.dot }} aria-hidden="true" />}
      {children}
    </>
  );
  return href ? (
    <Link href={href} className="tag" style={style} title={title}>
      {body}
    </Link>
  ) : (
    <span className="tag" style={style} title={title}>
      {body}
    </span>
  );
}

export function CategoryTag({ category, href, short }: { category: AttackCategory; href?: string; short?: string }) {
  return (
    <Tag tone={CATEGORY_TONE[category]} href={href} title={short ? CATEGORY_LABEL[category] : undefined}>
      {short ?? CATEGORY_LABEL[category]}
    </Tag>
  );
}

export function StatusTag({ status, href }: { status: VerificationStatus; href?: string }) {
  return (
    <Tag tone={VERIFICATION_TONE[status]} href={href}>
      {VERIFICATION_LABEL[status]}
    </Tag>
  );
}

export function SeverityTag({ severity }: { severity: Severity }) {
  return <Tag tone={SEVERITY_TONE[severity]}>{SEVERITY_LABEL[severity]}</Tag>;
}
