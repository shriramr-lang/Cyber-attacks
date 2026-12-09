import type { AttackCategory, AttributionBasis, IncidentStatus, InitialAccess, OrganisationType, Severity, VerificationStatus } from "./types";

export const CATEGORIES: { value: AttackCategory; label: string; short: string; description: string }[] = [
  { value: "ransomware", label: "Ransomware", short: "Ransomware", description: "Systems or data encrypted, stolen or held for ransom." },
  { value: "data_breach", label: "Data breach", short: "Data breach", description: "Data accessed or copied by someone without permission." },
  { value: "phishing", label: "Phishing", short: "Phishing", description: "Deceptive messages or calls used to gain access or money." },
  { value: "ddos", label: "DDoS", short: "DDoS", description: "Services knocked offline by flooding them with traffic." },
  { value: "malware", label: "Malware", short: "Malware", description: "Malicious software such as wipers, spyware or trojans." },
  { value: "business_email_compromise", label: "Business email compromise", short: "BEC", description: "Hijacked or spoofed business email used for fraud." },
  { value: "supply_chain", label: "Supply chain attack", short: "Supply chain", description: "Attacks that get in through a supplier, vendor or software dependency." },
  { value: "insider_threat", label: "Insider threat", short: "Insider", description: "Harm caused by a current or former employee or contractor." },
  { value: "cloud_compromise", label: "Cloud compromise", short: "Cloud", description: "Unauthorised access to cloud services, tenants or SaaS accounts." },
  { value: "espionage", label: "Espionage", short: "Espionage", description: "Intrusions attributed to state-linked or spying groups." },
  { value: "other", label: "Other", short: "Other", description: "Attacks that do not fit the other categories." },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])) as Record<AttackCategory, string>;
export const CATEGORY_SHORT = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.short])) as Record<AttackCategory, string>;

export const VERIFICATION: { value: VerificationStatus; label: string; description: string }[] = [
  { value: "confirmed", label: "Confirmed", description: "Confirmed by the affected organisation, a regulator or law enforcement." },
  { value: "reported", label: "Reported", description: "Reported by credible media or researchers, and not yet confirmed by the organisation." },
  { value: "alleged", label: "Alleged", description: "Claimed by the attackers or by a single unverified source. Treat it with caution." },
];
export const VERIFICATION_LABEL = Object.fromEntries(VERIFICATION.map((v) => [v.value, v.label])) as Record<VerificationStatus, string>;

export const SEVERITIES: { value: Severity; label: string }[] = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "unknown", label: "Not assessed" },
];
export const SEVERITY_LABEL = Object.fromEntries(SEVERITIES.map((s) => [s.value, s.label])) as Record<Severity, string>;
export const SEVERITY_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  ongoing: "Ongoing",
  under_investigation: "Under investigation",
  contained: "Contained",
  resolved: "Resolved",
  unknown: "Not disclosed",
};

export const INITIAL_ACCESS_LABEL: Record<InitialAccess, string> = {
  phishing: "Phishing",
  stolen_credentials: "Stolen or leaked credentials",
  exploited_vulnerability: "Exploited vulnerability",
  third_party: "Through a third party or supplier",
  misconfiguration: "Misconfiguration or exposed system",
  brute_force: "Password guessing (brute force)",
  social_engineering: "Social engineering",
  insider: "Insider",
  malicious_software: "Malicious software or update",
  other: "Other",
};

export const ATTRIBUTION_LABEL: Record<AttributionBasis, string> = {
  claimed_by_actor: "Claimed by the group itself",
  attributed_by_authorities: "Attributed by authorities",
  attributed_by_researchers: "Attributed by security researchers",
  attributed_by_victim: "Attributed by the affected organisation",
  reported: "Attribution reported by media",
};

export const ORGANISATION_TYPE_LABEL: Record<OrganisationType, string> = {
  company: "Company",
  government: "Government",
  public_institution: "Public institution",
  non_profit: "Non-profit",
  individual: "Individual",
  other: "Other",
  unknown: "Not disclosed",
};

// Mirrors the `industries` reference table (supabase/migrations/*_seed_reference.sql).
export const INDUSTRIES: { slug: string; name: string }[] = [
  { slug: "government", name: "Government & public sector" },
  { slug: "healthcare", name: "Healthcare" },
  { slug: "education", name: "Education & research" },
  { slug: "financial-services", name: "Financial services & insurance" },
  { slug: "technology", name: "Technology & software" },
  { slug: "telecommunications", name: "Telecommunications" },
  { slug: "retail", name: "Retail & e-commerce" },
  { slug: "manufacturing", name: "Manufacturing & industrial" },
  { slug: "energy", name: "Energy & utilities" },
  { slug: "transportation", name: "Transportation & logistics" },
  { slug: "media", name: "Media, entertainment & gaming" },
  { slug: "hospitality", name: "Hospitality & travel" },
  { slug: "professional-services", name: "Legal & professional services" },
  { slug: "construction-real-estate", name: "Construction & real estate" },
  { slug: "defence", name: "Defence & aerospace" },
  { slug: "non-profit", name: "Non-profit & NGOs" },
  { slug: "food-agriculture", name: "Food & agriculture" },
  { slug: "pharmaceuticals", name: "Pharmaceuticals & biotech" },
  { slug: "crypto", name: "Cryptocurrency & Web3" },
  { slug: "automotive", name: "Automotive" },
  { slug: "other", name: "Other" },
];
const INDUSTRY_NAME = new Map(INDUSTRIES.map((i) => [i.slug, i.name]));
export function industryName(slug: string | null | undefined): string | null {
  if (!slug) return null;
  return INDUSTRY_NAME.get(slug) ?? slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export const SOURCE_TYPE_LABEL: Record<string, string> = {
  government: "Government / CERT",
  publication: "Publication",
  research: "Research",
  threat_intel: "Threat intelligence",
  company_disclosure: "Company disclosure",
  database: "Database",
};
