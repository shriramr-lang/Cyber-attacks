// FICTIONAL DEMONSTRATION DATA. Used only when NEXT_PUBLIC_DEMO_MODE=1.
//
// Every organisation, threat actor, figure, advisory and source below is
// invented to show how the site works. Organisation names are built from
// well-known sample-company names ("Contoso", "Fabrikam", ...) or obviously
// placeholder words; links point at example.com/.org/.net, which are reserved
// for documentation. CVE-style identifiers use the impossible year 0000.
// Never enable demo mode on the real site.
//
// The data is generated deterministically, one calendar day at a time, so a
// record keeps its ID and content from one day to the next and new records
// appear after each simulated daily refresh (05:17 UTC).
import { countryByCode } from "../countries";
import { formatDate, formatNumber, formatUsd } from "../format";
import type { RawIndex } from "../index-data";
import { CATEGORY_LABEL, SEVERITY_RANK, industryName } from "../taxonomy";
import type {
  Advisory,
  AttackCategory,
  AttributionBasis,
  Briefing,
  BriefingItem,
  Incident,
  IncidentStatus,
  OrganisationType,
  PublicSource,
  Revision,
  Severity,
  SiteStatus,
  SourceLink,
  VerificationStatus,
} from "../types";

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------
type Rng = () => number;

function rngFor(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const pick = <T,>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
function weighted<T>(r: Rng, pairs: readonly (readonly [T, number])[]): T {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of pairs) if ((x -= w) <= 0) return v;
  return pairs[0][0];
}

// ---------------------------------------------------------------------------
// Fictional vocabulary
// ---------------------------------------------------------------------------
const PREFIXES = [
  "Contoso", "Fabrikam", "Northwind", "Tailspin", "Woodgrove", "Litware", "Adatum", "Proseware", "Wingtip", "Relecloud",
  "Humongous", "VanArsdel", "Lamna", "Munson", "Bellows", "Trey", "Wide World", "Lucerne", "Fourth Coffee", "Margie's",
  "Adventure Works", "Consolidated", "Example", "Sample", "Placeholder", "Fixture", "Fictive", "Testbed",
];
const QUALIFIERS = ["", "", "", "Regional", "National", "United", "Coastal", "Metro", "Valley", "Northern", "Central", "Pacific"];
const SUFFIXES: { word: string; industry: string; type: OrganisationType }[] = [
  { word: "Health", industry: "healthcare", type: "company" },
  { word: "Hospital Group", industry: "healthcare", type: "company" },
  { word: "Clinics", industry: "healthcare", type: "company" },
  { word: "Bank", industry: "financial-services", type: "company" },
  { word: "Credit Union", industry: "financial-services", type: "company" },
  { word: "Insurance", industry: "financial-services", type: "company" },
  { word: "Logistics", industry: "transportation", type: "company" },
  { word: "Airlines", industry: "transportation", type: "company" },
  { word: "Energy", industry: "energy", type: "company" },
  { word: "Water Utility", industry: "energy", type: "public_institution" },
  { word: "University", industry: "education", type: "public_institution" },
  { word: "School District", industry: "education", type: "public_institution" },
  { word: "City Council", industry: "government", type: "government" },
  { word: "County Services", industry: "government", type: "government" },
  { word: "Retail", industry: "retail", type: "company" },
  { word: "Marketplace", industry: "retail", type: "company" },
  { word: "Telecom", industry: "telecommunications", type: "company" },
  { word: "Manufacturing", industry: "manufacturing", type: "company" },
  { word: "Industries", industry: "manufacturing", type: "company" },
  { word: "Software", industry: "technology", type: "company" },
  { word: "Cloud Services", industry: "technology", type: "company" },
  { word: "Media", industry: "media", type: "company" },
  { word: "Games", industry: "media", type: "company" },
  { word: "Hotels", industry: "hospitality", type: "company" },
  { word: "Travel", industry: "hospitality", type: "company" },
  { word: "Pharma", industry: "pharmaceuticals", type: "company" },
  { word: "Motors", industry: "automotive", type: "company" },
  { word: "Foods", industry: "food-agriculture", type: "company" },
  { word: "Legal", industry: "professional-services", type: "company" },
  { word: "Exchange", industry: "crypto", type: "company" },
  { word: "Property", industry: "construction-real-estate", type: "company" },
  { word: "Aerospace", industry: "defence", type: "company" },
  { word: "Foundation", industry: "non-profit", type: "non_profit" },
];
const COUNTRIES: readonly (readonly [string | null, number])[] = [
  ["US", 30], ["GB", 10], ["DE", 7], ["FR", 6], ["IN", 6], ["AU", 5], ["CA", 5], ["JP", 4], ["BR", 4], ["IT", 3], ["ES", 3],
  ["NL", 3], ["KR", 2], ["SG", 2], ["ZA", 2], ["MX", 2], ["SE", 2], ["CH", 2], ["IL", 2], ["AE", 2], ["NZ", 1], ["PL", 1],
  ["TR", 1], ["NG", 1], ["ID", 1], ["TW", 1], ["BE", 1], ["NO", 1], ["FI", 1], ["IE", 1], ["AR", 1], ["CL", 1], ["KE", 1],
  ["DK", 1], ["AT", 1], ["PT", 1], ["CZ", 1], ["MY", 1], ["TH", 1], ["PH", 1], ["SA", 1], ["EG", 1], [null, 5],
];
const CATEGORY_WEIGHTS: readonly (readonly [AttackCategory, number])[] = [
  ["ransomware", 30], ["data_breach", 32], ["phishing", 6], ["ddos", 6], ["malware", 5], ["business_email_compromise", 3],
  ["supply_chain", 5], ["insider_threat", 2], ["cloud_compromise", 5], ["espionage", 3], ["other", 3],
];
const RANSOM_ACTORS = ["DemoGroup", "TestLocker", "SampleSpider", "Fixture Crew", "Lorem Locker"];
const STATE_ACTORS = ["Placeholder Panda", "Mock Bear", "Null Kitten"];
const DDOS_ACTORS = ["QA Collective", "Dummy Hacktivists"];
const DATA_TYPES = [
  "names", "email addresses", "phone numbers", "postal addresses", "dates of birth", "medical records", "payment card data",
  "national ID numbers", "employee records", "passport numbers", "bank account details", "login credentials",
];
const SYSTEMS = [
  "a customer database", "an employee email account", "a file-transfer server", "its billing platform", "a third-party support portal",
  "an internal file share", "its online account system",
];

// Fictional publications and feeds. Hosts are reserved documentation domains.
interface Pub {
  slug: string;
  name: string;
  host: string;
  type: string;
  method: "rss" | "json_api";
  kind: "incidents" | "advisories" | "mixed";
  reliability: "high" | "medium" | "low";
}
const PUBS = {
  ledger: { slug: "example-ledger", name: "The Example Ledger", host: "https://example.com/ledger", type: "publication", method: "rss", kind: "incidents", reliability: "high" },
  desk: { slug: "sample-security-desk", name: "Sample Security Desk", host: "https://example.org/security-desk", type: "publication", method: "rss", kind: "incidents", reliability: "high" },
  wire: { slug: "demo-cyber-wire", name: "Demo Cyber Wire", host: "https://example.net/cyber-wire", type: "publication", method: "rss", kind: "mixed", reliability: "medium" },
  cert: { slug: "fictional-cert", name: "Fictional CERT Bulletin", host: "https://example.org/cert", type: "government", method: "rss", kind: "mixed", reliability: "high" },
  research: { slug: "placeholder-research", name: "Placeholder Threat Research", host: "https://example.com/research", type: "research", method: "rss", kind: "incidents", reliability: "medium" },
  leaks: { slug: "demo-leak-monitor", name: "Demo Leak-Site Monitor", host: "https://example.net/leak-monitor", type: "threat_intel", method: "json_api", kind: "incidents", reliability: "low" },
  filings: { slug: "demo-filings", name: "Demo Regulatory Filings", host: "https://example.org/filings", type: "company_disclosure", method: "json_api", kind: "incidents", reliability: "high" },
  vulns: { slug: "demo-vulnerability-feed", name: "Demo Vulnerability Feed", host: "https://example.com/vulnerabilities", type: "database", method: "json_api", kind: "advisories", reliability: "high" },
} satisfies Record<string, Pub>;
const NEWS: Pub[] = [PUBS.ledger, PUBS.desk, PUBS.wire, PUBS.research];

// ---------------------------------------------------------------------------
// Calendar helpers
// ---------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const EPOCH_DAY = Math.floor(Date.UTC(2025, 6, 1) / DAY_MS); // first simulated day: 2025-07-01
const RUN_MINUTE = 5 * 60 + 17; // the daily refresh starts at 05:17 UTC ...
const RUN_DURATION_MIN = 4; // ... and takes about four minutes

const dayIso = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const at = (day: number, minutes: number) => new Date(day * DAY_MS + minutes * 60_000).toISOString();
const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const uuid = (prefix: number, n: number) =>
  `00000000-0000-4000-8${prefix.toString(16).padStart(3, "0")}-${n.toString(16).padStart(12, "0")}`;

function joinList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Organisations: a fixed pool, so some organisations are hit more than once
// ---------------------------------------------------------------------------
interface Org {
  id: string;
  name: string;
  industry: string;
  type: OrganisationType;
  country: string | null;
}
const ORG_POOL: Org[] = (() => {
  const out: Org[] = [];
  const seen = new Set<string>();
  const r = rngFor(7);
  let n = 0;
  for (const prefix of PREFIXES) {
    for (const suffix of SUFFIXES) {
      for (let k = 0; k < 4; k++) {
        const qualifier = pick(r, QUALIFIERS);
        const name = [prefix, qualifier, suffix.word].filter(Boolean).join(" ");
        if (seen.has(name)) continue;
        seen.add(name);
        out.push({ id: uuid(1, ++n), name, industry: suffix.industry, type: suffix.type, country: weighted(r, COUNTRIES) });
      }
    }
  }
  // Shuffle so neighbouring picks are not from the same prefix.
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
})();

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------
interface Pending {
  at: string;
  kind: "source_added" | "fields_updated" | "verified";
  source?: SourceLink;
  affected?: number;
}

interface Draft {
  incident: Incident;
  sources: SourceLink[]; // primary first
  events: Pending[];
  searchText: string;
}

function headline(i: Pick<Incident, "organisation_name" | "category" | "verification_status" | "threat_actor_name">): string {
  const org = i.organisation_name;
  if (i.verification_status === "alleged" && i.threat_actor_name) return `${i.threat_actor_name} claims an attack on ${org}`;
  switch (i.category) {
    case "ransomware": return `${org} hit by ransomware`;
    case "data_breach": return `${org} discloses a data breach`;
    case "phishing": return `Phishing attack on ${org}`;
    case "ddos": return `${org} knocked offline by a DDoS attack`;
    case "malware": return `Malware found on ${org} systems`;
    case "business_email_compromise": return `${org} loses funds to email fraud`;
    case "supply_chain": return `${org} caught up in a supplier breach`;
    case "insider_threat": return `Insider data theft at ${org}`;
    case "cloud_compromise": return `Attackers access ${org} cloud storage`;
    case "espionage": return `Long-running intrusion found at ${org}`;
    default: return `${org} reports a cyber incident`;
  }
}

function makeIncident(r: Rng, seq: number, day: number, indexInDay: number): Draft {
  // Pick an organisation; earlier picks are favoured slightly so repeat victims occur.
  const org = ORG_POOL[Math.floor(Math.pow(r(), 1.15) * ORG_POOL.length)];
  const category = weighted(r, CATEGORY_WEIGHTS);
  const publicId = `CA-${String(seq).padStart(6, "0")}`;
  const id = uuid(2, seq);
  const reported = dayIso(day);
  const createdAt = at(day, RUN_MINUTE + 1 + Math.floor(indexInDay / 3));

  // Verification and attribution
  let verification: VerificationStatus = weighted(r, [["confirmed", 50], ["reported", 36], ["alleged", 14]] as const);
  let actor: string | null = null;
  let attribution: AttributionBasis | null = null;
  if (category === "ransomware" && r() < 0.65) actor = pick(r, RANSOM_ACTORS);
  else if (category === "espionage" && r() < 0.7) actor = pick(r, STATE_ACTORS);
  else if (category === "ddos" && r() < 0.6) actor = pick(r, DDOS_ACTORS);
  else if (category === "data_breach" && r() < 0.12) actor = pick(r, RANSOM_ACTORS);
  if (verification === "alleged" && !actor) verification = "reported";
  if (actor) {
    attribution =
      verification === "alleged" ? "claimed_by_actor"
        : category === "espionage" ? weighted(r, [["attributed_by_researchers", 3], ["attributed_by_authorities", 2]] as const)
          : category === "ddos" ? "claimed_by_actor"
            : weighted(r, [["reported", 3], ["attributed_by_victim", 1], ["claimed_by_actor", 1]] as const);
  }

  // Dates
  const hasAttackDate = r() < 0.5;
  const attackDay = day - Math.floor(Math.pow(r(), 1.5) * 45) - 1;
  const precision = r() < 0.8 ? "day" : "month";
  const attackDate = hasAttackDate
    ? precision === "day" ? dayIso(attackDay) : `${dayIso(attackDay).slice(0, 7)}-01`
    : null;

  // Impact
  const countsPeople = ["data_breach", "ransomware", "cloud_compromise", "supply_chain", "insider_threat", "phishing"].includes(category);
  const affectedKnown = countsPeople && r() < 0.5;
  const scale = category === "phishing" || category === "insider_threat" ? 5 : 10.5; // these rarely reach millions
  const affected = affectedKnown ? Math.round(Math.exp(5.5 + Math.pow(r(), 1.3) * scale) / 10) * 10 : null;
  const financial =
    category === "business_email_compromise" ? Math.round(Math.exp(11 + r() * 4) / 1000) * 1000
      : r() < 0.07 ? Math.round(Math.exp(13 + r() * 5) / 100000) * 100000 : null;
  const data = ["data_breach", "ransomware", "cloud_compromise", "supply_chain", "insider_threat"].includes(category)
    ? DATA_TYPES.filter(() => r() < 0.22).slice(0, 5)
    : [];
  if (category === "data_breach" && data.length === 0) data.push("names", "email addresses");

  // Severity follows the facts that are known
  let severity: Severity;
  if (affected !== null && affected >= 1_000_000) severity = r() < 0.6 ? "critical" : "high";
  else if (affected !== null && affected >= 50_000) severity = r() < 0.7 ? "high" : "medium";
  else if (category === "ransomware") severity = weighted(r, [["high", 4], ["medium", 3], ["critical", 1], ["unknown", 2]] as const);
  else if (category === "phishing" || category === "ddos") severity = weighted(r, [["low", 4], ["medium", 4], ["unknown", 2]] as const);
  else severity = weighted(r, [["medium", 5], ["high", 2], ["low", 1], ["unknown", 3]] as const);

  const status: IncidentStatus = weighted(r, [
    ["under_investigation", 38], ["contained", 18], ["resolved", 12], ["ongoing", 8], ["unknown", 24],
  ] as const);

  const country = org.country;
  const countryInfo = countryByCode(country);
  const orgName = org.name;

  // Description: neutral, attributed, and only as specific as the "sources".
  const when = attackDate ? (precision === "day" ? ` on ${formatDate(attackDate)}` : ` in ${formatDate(attackDate, "month")}`) : "";
  const dataText = joinList(data);
  const affectedText = affected !== null
    ? `It said about ${formatNumber(affected)} people were affected.`
    : "It has not said how many people were affected.";
  const actorText = actor
    ? verification === "alleged"
      ? `The ${actor} group listed ${orgName} on its leak site and claimed to have stolen data. The claim has not been independently verified.`
      : attribution === "attributed_by_researchers" ? `Security researchers attributed the activity to a group they track as ${actor}.`
        : attribution === "attributed_by_authorities" ? `Authorities attributed the intrusion to ${actor}.`
          : `Reporting attributed the attack to the ${actor} group.`
    : "";
  let description: string;
  const variant = Math.floor(r() * 3);
  switch (category) {
    case "ransomware":
      description = [
        `${orgName} said a ransomware attack disrupted parts of its IT network${when}. It took affected systems offline and brought in outside incident-response specialists.`,
        `A ransomware attack forced ${orgName} to switch to manual processes at several sites${when}. The organisation said it was restoring systems from backups and had informed law enforcement.`,
        `${orgName} confirmed that files on some of its servers were encrypted in a ransomware attack${when}. It has not said whether a ransom was demanded or paid.`,
      ][variant];
      if (actorText) description += ` ${actorText}`;
      else description += " No group has publicly claimed the attack.";
      if (data.length) description += ` Data taken may include ${dataText}.`;
      break;
    case "data_breach":
      description = [
        `${orgName} disclosed that an unauthorised party accessed ${pick(r, SYSTEMS)}${when} and copied files containing ${dataText}. ${affectedText}`,
        `${orgName} began notifying ${org.type === "company" ? "customers" : "the people affected"} after finding suspicious activity in ${pick(r, SYSTEMS)}${when}. Exposed information may include ${dataText}. ${affectedText}`,
        `A misconfigured storage bucket left ${orgName} records, including ${dataText}, publicly accessible. The organisation said it secured the data after being alerted and is investigating whether it was accessed.`,
      ][variant];
      if (actorText) description += ` ${actorText}`;
      break;
    case "phishing":
      description = variant === 2
        ? `Customers of ${orgName} received convincing fake messages after attackers impersonated the organisation. ${orgName} said its own systems were not breached.`
        : `${orgName} said a phishing campaign aimed at its staff led to the compromise of several employee email accounts${when}. It reset the affected credentials and is reviewing the mailboxes for sensitive information.`;
      break;
    case "ddos":
      description = variant === 0
        ? `A denial-of-service attack slowed ${orgName}'s customer portal and mobile app${when}. The organisation said no data was affected.`
        : `${orgName}'s websites and online services were unavailable for several hours${when} after a distributed denial-of-service attack. Services were restored the same day.`;
      if (actor) description += ` The ${actor} group claimed responsibility on its messaging channel.`;
      break;
    case "malware":
      description = variant === 0
        ? `Information-stealing malware on an employee's device gave attackers access to ${orgName}'s internal systems, the organisation said.`
        : `${orgName} found malware on a number of workstations and servers${when}. It isolated the affected machines and said its investigation was continuing.`;
      break;
    case "business_email_compromise":
      description = `${orgName} said fraudsters used a compromised supplier email account to redirect a payment of about ${formatUsd(financial)}. It has reported the matter to police and to its bank.`;
      break;
    case "supply_chain":
      description = variant === 0
        ? `A compromised update for a third-party tool used by ${orgName} gave attackers a foothold in its network, the organisation said.`
        : `${orgName} said it was affected by a breach at one of its software suppliers, which exposed ${dataText || "some customer information"} held on the supplier's platform. ${orgName}'s own network was not accessed.`;
      break;
    case "insider_threat":
      description = `${orgName} said a former employee downloaded internal files, including ${dataText || "commercially sensitive documents"}, before leaving the organisation. It has informed the authorities.`;
      break;
    case "cloud_compromise":
      description = `Attackers used stolen credentials to access ${orgName}'s cloud storage environment${when} and copy data, the organisation said. ${affectedText}`;
      break;
    case "espionage":
      description = `${orgName} said it detected a long-running intrusion into its network that appeared aimed at gathering information. ${actorText || "It did not say who it believed was responsible."}`;
      break;
    default:
      description = `${orgName} reported a cybersecurity incident affecting some of its systems${when} but has not described its nature.`;
  }

  const secondary: AttackCategory[] | null =
    category === "ransomware" && data.length ? ["data_breach"] : category === "phishing" && r() < 0.3 ? ["business_email_compromise"] : null;

  const incident: Incident = {
    id,
    public_id: publicId,
    slug: `${publicId.toLowerCase()}-${slugify(orgName).slice(0, 60)}`,
    organisation_id: org.id,
    organisation_name: orgName,
    organisation_type: org.type,
    industry_slug: org.industry,
    industry_name: industryName(org.industry),
    country_code: country,
    country_name: countryInfo?.name ?? null,
    region: countryInfo?.region ?? null,
    city: null,
    attack_date: attackDate,
    attack_date_precision: attackDate ? precision : null,
    reported_date: reported,
    created_at: createdAt,
    updated_at: createdAt,
    category,
    secondary_categories: secondary,
    description,
    threat_actor_id: actor ? `actor-${slugify(actor)}` : null,
    threat_actor_name: actor,
    attribution_basis: attribution,
    affected_count: affected,
    affected_count_note: affected !== null && r() < 0.3 ? "Figure from the organisation's notice; it may be revised." : null,
    financial_impact_usd: financial,
    financial_impact_note: financial !== null ? "Amount disclosed by the organisation." : null,
    data_compromised: data.length ? data : null,
    severity,
    severity_rank: SEVERITY_RANK[severity],
    verification_status: verification,
    incident_status: status,
    primary_source_url: null,
    primary_source_title: null,
    primary_source_name: null,
    source_count: 1,
  };

  // Sources: the primary report plus, sometimes, follow-ups on later days.
  const title = headline(incident);
  const primaryPub = verification === "alleged" ? PUBS.leaks : r() < 0.12 ? PUBS.filings : r() < 0.1 ? PUBS.cert : pick(r, NEWS);
  const link = (pub: Pub, n: number, t: string, published: string): SourceLink => ({
    incident_id: id,
    source_item_id: uuid(3, seq * 10 + n),
    role: n === 0 ? "primary" : "additional",
    added_at: published,
    url: `${pub.host}/${published.slice(0, 10).replace(/-/g, "/")}/${slugify(t).slice(0, 70)}`,
    title: t,
    published_at: published,
    publication: pub.name,
    source_slug: pub.slug,
    source_type: pub.type,
  });
  // Published earlier the same day, before the refresh picked it up.
  const primary = link(primaryPub, 0, title, at(day, RUN_MINUTE - 15 - Math.floor(r() * 290)));
  primary.added_at = createdAt;
  incident.primary_source_url = primary.url;
  incident.primary_source_title = primary.title;
  incident.primary_source_name = primary.publication;

  const events: Pending[] = [];
  const followUps = r() < 0.32 ? (r() < 0.3 ? 2 : 1) : 0;
  for (let n = 1; n <= followUps; n++) {
    const laterDay = day + n * (1 + Math.floor(r() * 6));
    const pub = pick(r, NEWS.filter((p) => p !== primaryPub));
    const t = n === 1 && affected === null && countsPeople
      ? `${orgName} begins notifying people affected by the incident`
      : n === 1 ? `${orgName} gives an update on the cyberattack` : `${orgName} incident: what we know so far`;
    const s = link(pub, n, t, at(laterDay, RUN_MINUTE - 240));
    s.added_at = at(laterDay, RUN_MINUTE + 2);
    events.push({ at: s.added_at, kind: "source_added", source: s });
  }
  // A later report adds the number of people affected.
  if (countsPeople && affected === null && events.length && r() < 0.6) {
    const first = events[0];
    events.push({
      at: first.at,
      kind: "fields_updated",
      source: first.source,
      affected: Math.round(Math.exp(6 + r() * (scale - 1.5)) / 10) * 10,
    });
  }
  if (r() < 0.22) events.push({ at: at(day + 1 + Math.floor(r() * 3), 9 * 60 + Math.floor(r() * 480)), kind: "verified" });
  events.sort((a, b) => a.at.localeCompare(b.at));

  const searchText = [
    publicId, orgName, description, actor, countryInfo?.name, industryName(org.industry), CATEGORY_LABEL[category],
  ].filter(Boolean).join(" ").toLowerCase();

  return { incident, sources: [primary], events, searchText };
}

/** Applies follow-up events that have happened by `asOf`. */
function settle(draft: Draft, asOf: string) {
  const i = { ...draft.incident };
  const sources = [...draft.sources];
  const revisions: Revision[] = [
    { id: `${i.id}-c`, incident_id: i.id, kind: "created", changes: null, created_at: i.created_at, source_url: sources[0].url, source_title: sources[0].title },
    { id: `${i.id}-p`, incident_id: i.id, kind: "published", changes: null, created_at: i.created_at, source_url: null, source_title: null },
  ];
  for (const [n, e] of draft.events.entries()) {
    if (e.at > asOf) continue;
    if (e.kind === "source_added" && e.source) sources.push(e.source);
    if (e.kind === "fields_updated" && e.affected) {
      revisions.push({
        id: `${i.id}-e${n}`, incident_id: i.id, kind: "fields_updated", created_at: e.at,
        changes: { affected_count: { from: i.affected_count, to: e.affected } },
        source_url: e.source?.url ?? null, source_title: e.source?.title ?? null,
      });
      i.affected_count = e.affected;
      if (i.severity === "unknown") {
        i.severity = e.affected >= 100_000 ? "high" : "medium";
        i.severity_rank = SEVERITY_RANK[i.severity];
      }
    } else {
      revisions.push({
        id: `${i.id}-e${n}`, incident_id: i.id, kind: e.kind, changes: null, created_at: e.at,
        source_url: e.source?.url ?? null, source_title: e.source?.title ?? null,
      });
    }
    i.updated_at = e.at;
  }
  i.source_count = sources.length;
  revisions.sort((a, b) => b.created_at.localeCompare(a.created_at) || String(b.id).localeCompare(String(a.id)));
  return { incident: i, sources, revisions };
}

// ---------------------------------------------------------------------------
// Advisories
// ---------------------------------------------------------------------------
const VENDORS = ["ExampleSoft", "Contoso", "Fabrikam", "Litware", "Proseware", "Adatum"];
const PRODUCTS = ["FileBridge", "Edge Gateway", "VPN Concentrator", "Mail Server", "Content Manager", "Remote Desktop Broker", "Backup Appliance", "Identity Portal"];
const FLAWS: { name: string; impact: string }[] = [
  { name: "authentication bypass", impact: "let a remote attacker sign in without valid credentials" },
  { name: "remote code execution vulnerability", impact: "let a remote attacker run code on the device" },
  { name: "SQL injection vulnerability", impact: "let an attacker read or change data in the application database" },
  { name: "path traversal vulnerability", impact: "let an attacker read files outside the intended directory" },
  { name: "privilege escalation vulnerability", impact: "let a signed-in user gain administrator rights" },
  { name: "server-side request forgery", impact: "let an attacker make the server send requests to internal systems" },
];
const GUIDANCE = [
  "securing remote-access gateways", "ransomware preparedness for hospitals", "phishing campaigns impersonating tax offices",
  "patching internet-facing edge devices", "protecting cloud administrator accounts", "defending against denial-of-service attacks",
];

function makeAdvisory(r: Rng, seq: number, day: number): Advisory {
  const published = dayIso(day);
  if (r() < 0.3) {
    const topic = pick(r, GUIDANCE);
    const title = `Guidance on ${topic}`;
    return {
      id: uuid(4, seq), external_id: `DEMO-ADV-${String(seq).padStart(4, "0")}`, kind: "advisory", title,
      summary: `The Fictional CERT published recommendations on ${topic}, including steps organisations can take now.`,
      url: `${PUBS.cert.host}/${published.replace(/-/g, "/")}/${slugify(title)}`, published_date: published,
      cve_ids: null, vendor: null, product: null, cvss_score: null, severity: "unknown", exploited_in_wild: null,
      ransomware_use: null, remediation_due: null, source_name: PUBS.cert.name, source_slug: PUBS.cert.slug,
    };
  }
  const vendor = pick(r, VENDORS);
  const product = pick(r, PRODUCTS);
  const flaw = pick(r, FLAWS);
  const cvss = Math.round((4 + Math.pow(r(), 0.6) * 5.8) * 10) / 10;
  const severity: Severity = cvss >= 9 ? "critical" : cvss >= 7 ? "high" : "medium";
  const exploited = cvss >= 7 && r() < 0.3;
  const cve = `CVE-0000-${1000 + seq}`;
  const title = `${vendor} ${product} ${flaw.name}`;
  return {
    id: uuid(4, seq), external_id: cve, kind: "vulnerability", title,
    summary: `A ${flaw.name} in ${vendor} ${product} could ${flaw.impact}. The vendor has released a fix.${exploited ? " The flaw is being exploited." : ""}`,
    url: `${PUBS.vulns.host}/${cve.toLowerCase()}`, published_date: published, cve_ids: [cve], vendor, product,
    cvss_score: cvss, severity, exploited_in_wild: exploited, ransomware_use: exploited ? r() < 0.3 : null,
    remediation_due: exploited ? dayIso(day + 21) : null,
    source_name: exploited && r() < 0.5 ? PUBS.cert.name : PUBS.vulns.name,
    source_slug: exploited ? PUBS.cert.slug : PUBS.vulns.slug,
  };
}

// ---------------------------------------------------------------------------
// The dataset
// ---------------------------------------------------------------------------
export interface DemoDataset {
  /** Newest first, like the public feed. */
  incidents: Incident[];
  byPublicId: Map<string, Incident>;
  sources: Map<string, SourceLink[]>;
  revisions: Map<string, Revision[]>;
  searchText: Map<string, string>;
  briefings: Briefing[];
  advisories: Advisory[];
  registry: PublicSource[];
  status: SiteStatus;
  index: RawIndex;
}

/** The most recent simulated daily refresh at or before `now`. */
function lastRun(now: Date) {
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const today = Math.floor(now.getTime() / DAY_MS);
  return minutes >= RUN_MINUTE + RUN_DURATION_MIN ? today : today - 1;
}

let cached: { day: number; data: DemoDataset } | null = null;

export function demoDataset(now = new Date()): DemoDataset {
  const runDay = lastRun(now);
  if (cached?.day === runDay) return cached.data;
  cached = { day: runDay, data: build(runDay) };
  return cached.data;
}

function build(runDay: number): DemoDataset {
  const asOf = at(runDay, RUN_MINUTE + RUN_DURATION_MIN);
  const drafts: Draft[] = [];
  const advisories: Advisory[] = [];
  let seq = 0;
  let advSeq = 0;
  for (let day = EPOCH_DAY; day <= runDay; day++) {
    const r = rngFor(hash(`day:${day}`));
    const weekday = new Date(day * DAY_MS).getUTCDay();
    const growth = Math.min(1, (day - EPOCH_DAY) / 520);
    const rate = (2.1 + 1.6 * growth) * (weekday === 0 || weekday === 6 ? 0.45 : 1.12);
    const count = Math.max(0, Math.round(rate * (0.45 + r() * 1.1)));
    for (let k = 0; k < count; k++) drafts.push(makeIncident(r, ++seq, day, k));
    if (r() < 0.4) advisories.push(makeAdvisory(r, ++advSeq, day));
  }

  const incidents: Incident[] = [];
  const sources = new Map<string, SourceLink[]>();
  const revisions = new Map<string, Revision[]>();
  const searchText = new Map<string, string>();
  for (const d of drafts) {
    const s = settle(d, asOf);
    incidents.push(s.incident);
    sources.set(s.incident.id, s.sources);
    revisions.set(s.incident.id, s.revisions);
    searchText.set(s.incident.id, d.searchText);
  }
  incidents.reverse(); // newest first (reported date, then public ID, both descending)
  advisories.reverse();
  const byPublicId = new Map(incidents.map((i) => [i.public_id, i]));

  // Daily Briefing: the most notable records published by each refresh.
  const byDay = new Map<string, Incident[]>();
  for (const i of incidents) {
    const d = i.created_at.slice(0, 10);
    byDay.set(d, [...(byDay.get(d) ?? []), i]);
  }
  const briefings: Briefing[] = [];
  for (let day = runDay; day > runDay - 45 && day >= EPOCH_DAY; day--) {
    const date = dayIso(day);
    const pool = (byDay.get(date) ?? []).slice().sort(
      (a, b) => b.severity_rank - a.severity_rank || (b.affected_count ?? -1) - (a.affected_count ?? -1) || a.public_id.localeCompare(b.public_id),
    );
    if (pool.length < 2) continue;
    const top = pool.slice(0, 5);
    const windowStart = dayIso(day - 29);
    const items: BriefingItem[] = top.map((i) => {
      const sameIndustry = incidents.filter((x) => x.industry_slug === i.industry_slug && x.reported_date >= windowStart && x.reported_date <= date).length;
      const src = sources.get(i.id)?.[0];
      return {
        incident_id: i.id,
        public_id: i.public_id,
        slug: i.slug,
        organisation: i.organisation_name,
        headline: headline(i),
        what_happened: i.description,
        impact: i.affected_count !== null
          ? `About ${formatNumber(i.affected_count)} people affected, according to the organisation.`
          : i.financial_impact_usd !== null ? `Losses of about ${formatUsd(i.financial_impact_usd)} disclosed.` : "Impact not disclosed.",
        why_noteworthy: i.verification_status === "alleged"
          ? "Based on a claim by the group. The organisation has not confirmed it."
          : `One of ${sameIndustry} incidents recorded in ${(i.industry_name ?? "this sector").toLowerCase()} over the past 30 days.`,
        sources: src ? [{ title: src.title, url: src.url, publication: src.publication }] : [],
      };
    });
    const counts = new Map<string, number>();
    for (const i of pool) counts.set(CATEGORY_LABEL[i.category].toLowerCase(), (counts.get(CATEGORY_LABEL[i.category].toLowerCase()) ?? 0) + 1);
    const mix = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, n]) => `${n} ${label}`);
    briefings.push({
      id: uuid(5, day),
      edition_date: date,
      title: `${headline(top[0])}${pool.length > 1 ? `, and ${pool.length - 1} more` : ""}`,
      summary: `${pool.length} records were published in this refresh (${joinList(mix)}). The ${top.length} below are the most significant by severity and scale.`,
      items,
      status: "published",
      generator: "template",
      model: null,
      generated_at: at(day, RUN_MINUTE + RUN_DURATION_MIN + 1),
      published_at: at(day, RUN_MINUTE + RUN_DURATION_MIN + 2),
    });
  }

  const lastFetch = at(runDay, RUN_MINUTE + 1);
  const registry: PublicSource[] = Object.values(PUBS).map((p, n) => ({
    id: uuid(6, n + 1),
    slug: p.slug,
    name: p.name,
    homepage_url: p.host,
    feed_url: `${p.host}/feed`,
    source_type: p.type,
    integration_method: p.method,
    content_kind: p.kind,
    reliability: p.reliability,
    enabled: true,
    last_fetch_at: lastFetch,
    last_success_at: lastFetch,
    last_status: "ok",
  }));

  const monthStart = `${dayIso(runDay).slice(0, 7)}-01`;
  const status: SiteStatus = {
    last_refreshed_at: asOf,
    last_refresh_status: "succeeded",
    last_run_started_at: at(runDay, RUN_MINUTE),
    last_run_status: "succeeded",
    total_incidents: incidents.length,
    incidents_this_month: incidents.filter((i) => i.reported_date >= monthStart).length,
    countries_affected: new Set(incidents.map((i) => i.country_code).filter(Boolean)).size,
    organisations: new Set(incidents.map((i) => i.organisation_id)).size,
    advisories: advisories.length,
    active_sources: registry.length,
    latest_briefing_date: briefings[0]?.edition_date ?? null,
    first_reported_date: incidents[incidents.length - 1]?.reported_date ?? null,
  };

  const index: RawIndex = {
    generated_at: asOf,
    columns: ["public_id", "slug", "organisation", "organisation_id", "country", "industry", "category", "reported", "attack", "severity", "verification", "affected", "financial", "actor", "added"],
    rows: incidents.map((i) => [
      i.public_id, i.slug, i.organisation_name, i.organisation_id, i.country_code, i.industry_slug, i.category, i.reported_date,
      i.attack_date, i.severity, i.verification_status, i.affected_count, i.financial_impact_usd, i.threat_actor_name, i.created_at.slice(0, 10),
    ]),
  };

  return { incidents, byPublicId, sources, revisions, searchText, briefings, advisories, registry, status, index };
}
