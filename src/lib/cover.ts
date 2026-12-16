// Which parts of an Indian cyber insurance policy would respond to an incident like this one.
//
// The sections and exclusions below are taken word for word (names) and in summary (what they pay
// for) from the insurers' own public documents, linked in POLICIES. They are matched to an incident
// using only the facts in its record: the attack category, the data involved, the people affected
// and whether the victim is a business or a person. Nothing here says a claim would have been paid.
//
// ICICI Lombard: its policy documents could not be read yet (the site refuses automated downloads),
// so only Tata AIG is listed. Add its sections to POLICIES and SECTIONS when they have been read.
import type { AttackCategory, Incident } from "./types";

export interface Policy {
  insurer: string;
  product: string;
  segment: "business" | "individual";
  uin?: string;
  source: string;
}

export const POLICIES: Record<"tataCyberEdge" | "tataCyberShield", Policy> = {
  tataCyberEdge: {
    insurer: "Tata AIG",
    product: "CyberEdge",
    segment: "business",
    uin: "IRDAN108CPLB0011V01202425",
    source: "https://www.tataaig.com/s3/cyberedge_prospectus_1_d2f8209c31.pdf",
  },
  tataCyberShield: {
    insurer: "Tata AIG",
    product: "CyberShield",
    segment: "individual",
    source: "https://www.tataaig.com/s3/cybershield_9ac2584178.pdf",
  },
};

export type CoverKind = "liability" | "own_costs";

export interface CoverLine {
  policy: keyof typeof POLICIES;
  section: string;
  kind: CoverKind;
  /** Why it is relevant to this incident, in one plain sentence. */
  why: string;
}

export interface CoverNote {
  lines: CoverLine[];
  /** Exclusions in the same documents that could matter for this incident. */
  watch: string[];
}

const has = (i: Incident, c: AttackCategory) => i.category === c || (i.secondary_categories ?? []).includes(c);
const mentions = (i: Incident, re: RegExp) => re.test(`${i.description} ${i.technical?.how_it_happened ?? ""} ${i.financial_impact_note ?? ""}`);

/** The cover lines that match an incident's recorded facts, liability first. Empty when nothing matches. */
export function coverFor(i: Incident): CoverNote {
  if (i.organisation_type === "individual") return individualCover(i);

  const personalData = Boolean(i.data_compromised?.length) || i.affected_count !== null || has(i, "data_breach");
  const extortion = has(i, "ransomware") || mentions(i, /\b(ransom|extort)/i);
  const outage =
    has(i, "ransomware") || has(i, "ddos") || has(i, "malware") || mentions(i, /\b(outage|offline|shut down|shutdown|disrupt|unavailable|downtime)/i);
  const fraud = has(i, "business_email_compromise") || has(i, "phishing") || mentions(i, /\b(fraud|impersonat|wire transfer|funds)/i);
  const thirdParties = personalData || has(i, "supply_chain");

  const lines: CoverLine[] = [];
  const edge = (section: string, kind: CoverKind, why: string) => lines.push({ policy: "tataCyberEdge", section, kind, why });

  if (thirdParties) {
    edge(
      "Security and Privacy Liability: Cyber Liability",
      "liability",
      has(i, "supply_chain") && !personalData
        ? "Can pay for claims from customers or partners who say the organisation's security failure harmed them."
        : "Can pay for claims from people whose confidential information was exposed, or who say the organisation failed to tell them in time.",
    );
  }
  if (personalData) {
    edge(
      "Security and Privacy Liability: Data Protection Investigation and Data Protection Fines",
      "liability",
      "Can pay for a regulator's investigation into the breach of personal data, and fines where the law allows them to be insured.",
    );
  }
  edge(
    "Event Management",
    "own_costs",
    personalData
      ? "Can pay for lawyers, IT forensics, data recovery, reputation advisers, notifying the people affected and credit or ID monitoring for them."
      : "Can pay for lawyers, IT forensics, data recovery and reputation advisers after the attack.",
  );
  if (extortion) {
    edge("Cyber Extortion", "own_costs", "Can pay for loss from an extortion threat, such as a demand to pay for decryption or to keep stolen data private.");
  }
  if (outage) {
    edge("Network Interruption", "own_costs", "Can pay for income lost while systems are down, for up to 120 days, and costs of limiting the disruption.");
  }
  if (fraud) {
    edge("Cyber Crime", "own_costs", "Can pay for impersonation fraud, funds transfer fraud and computer fraud losses.");
  }

  const watch: string[] = [];
  if (i.industry_slug === "crypto" || mentions(i, /\b(crypto|bitcoin|ether|token|wallet)/i)) {
    watch.push("CyberEdge does not pay the value of stolen cash or cryptocurrency taken from the company's or customers' accounts (Monetary Value exclusion).");
  }
  if (has(i, "insider_threat")) {
    watch.push("CyberEdge does not cover dishonest or criminal acts by directors or responsible officers, or by employees acting with them (Conduct exclusion).");
  }
  if (has(i, "espionage")) {
    watch.push("The prospectus is a summary. Check the full wording for terms on attacks by state-linked groups.");
  }
  if (i.attack_date) {
    watch.push("Cover applies to events first occurring in the policy period. Anything known before the policy started is excluded (Prior Claims and Circumstances exclusion).");
  }
  lines.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "liability" ? -1 : 1));
  return { lines, watch };
}

function individualCover(i: Incident): CoverNote {
  const lines: CoverLine[] = [];
  const shield = (section: string, kind: CoverKind, why: string) => lines.push({ policy: "tataCyberShield", section, kind, why });
  if (has(i, "phishing") || has(i, "business_email_compromise") || mentions(i, /\b(fraud|bank|wallet|upi|card)/i)) {
    shield("Digital Theft of Funds", "own_costs", "Can pay for money stolen from a bank account, card or mobile wallet after a cyber incident, and legal costs to recover it from the bank.");
  }
  if (has(i, "ransomware") || mentions(i, /\b(ransom|extort|defam|bully)/i)) {
    shield("E-Reputation Loss & Extortion Threat", "own_costs", "Can pay for removing harmful material online, counselling, lost wages and loss from an extortion threat.");
  }
  if (has(i, "malware") || has(i, "ransomware")) {
    shield("Data Recovery", "own_costs", "Can pay an IT specialist to restore lost data and clean the affected device.");
  }
  if (i.data_compromised?.length) {
    shield("Identity Theft (optional extension)", "own_costs", "Can pay identity theft costs, credit and identity monitoring, counselling and lost wages.");
  }
  return { lines, watch: lines.length && mentions(i, /\b(crypto|bitcoin|token)/i) ? ["CyberShield does not pay losses in cryptocurrencies (Non-Fiat Currency exclusion)."] : [] };
}
