// Controlled vocabularies shared by extraction, validation and storage.
// Keep in sync with the enums in supabase/migrations/*_schema.sql.

export const ATTACK_CATEGORIES = [
  "ransomware", "data_breach", "phishing", "ddos", "malware", "business_email_compromise",
  "supply_chain", "insider_threat", "cloud_compromise", "espionage", "other",
] as const;
export type AttackCategory = (typeof ATTACK_CATEGORIES)[number];

export const CLASSIFICATIONS = [
  "confirmed_attack", "reported_attack", "alleged_attack",
  "vulnerability", "advisory", "potential_threat", "non_malicious_incident", "not_relevant",
] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const ATTACK_CLASSIFICATIONS: readonly Classification[] = ["confirmed_attack", "reported_attack", "alleged_attack"];

export const VERIFICATION_BY_CLASSIFICATION = {
  confirmed_attack: "confirmed",
  reported_attack: "reported",
  alleged_attack: "alleged",
} as const;
export type VerificationStatus = "confirmed" | "reported" | "alleged";

export const SEVERITIES = ["critical", "high", "medium", "low", "unknown"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };

export const INCIDENT_STATUSES = ["ongoing", "under_investigation", "contained", "resolved", "unknown"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const ORGANISATION_TYPES = ["company", "government", "public_institution", "non_profit", "individual", "other", "unknown"] as const;
export type OrganisationType = (typeof ORGANISATION_TYPES)[number];

export const ATTRIBUTION_BASES = [
  "claimed_by_actor", "attributed_by_authorities", "attributed_by_researchers", "attributed_by_victim", "reported",
] as const;
export type AttributionBasis = (typeof ATTRIBUTION_BASES)[number];

export const ACTOR_TYPES = ["ransomware_group", "state_linked", "hacktivist", "cybercriminal", "insider", "unknown"] as const;

export const INDUSTRIES = [
  "government", "healthcare", "education", "financial-services", "technology", "telecommunications",
  "retail", "manufacturing", "energy", "transportation", "media", "hospitality", "professional-services",
  "construction-real-estate", "defence", "non-profit", "food-agriculture", "pharmaceuticals", "crypto",
  "automotive", "other",
] as const;
export type Industry = (typeof INDUSTRIES)[number];

/** Categories that commonly describe the same incident from different angles. */
export const COMPATIBLE_CATEGORIES: Record<AttackCategory, AttackCategory[]> = {
  ransomware: ["data_breach", "malware", "supply_chain"],
  data_breach: ["ransomware", "cloud_compromise", "insider_threat", "phishing", "malware", "supply_chain"],
  phishing: ["data_breach", "business_email_compromise", "malware"],
  ddos: [],
  malware: ["ransomware", "data_breach", "espionage", "supply_chain"],
  business_email_compromise: ["phishing", "data_breach"],
  supply_chain: ["ransomware", "data_breach", "malware", "cloud_compromise"],
  insider_threat: ["data_breach"],
  cloud_compromise: ["data_breach", "supply_chain"],
  espionage: ["malware", "data_breach"],
  other: [...ATTACK_CATEGORIES],
};
