// Database write path for incidents and advisories (service role).
import { decide, type DedupeDecision, type DedupeRecord, CANDIDATE_WINDOW_DAYS } from "./dedupe.ts";
import { env } from "./env.ts";
import { type Db, must } from "./supabase.ts";
import {
  type AttackCategory, type AttributionBasis, type IncidentStatus, type Industry, type OrganisationType,
  type Severity, SEVERITY_RANK, type VerificationStatus,
} from "./taxonomy.ts";
import { normalizeName } from "./text.ts";
import type { AdvisoryRecord, SourceRow } from "./types.ts";

export interface IncidentDraft {
  organisation_name: string;
  organisation_type: OrganisationType;
  industry: Industry | null;
  country_code: string | null;
  city: string | null;
  attack_date: string | null;
  attack_date_precision: "day" | "month" | "year" | null;
  reported_date: string;
  category: AttackCategory;
  secondary_categories: AttackCategory[];
  description: string;
  threat_actor: string | null;
  threat_actor_type: string | null;
  attribution_basis: AttributionBasis | null;
  affected_count: number | null;
  affected_count_note: string | null;
  financial_impact_usd: number | null;
  financial_impact_note: string | null;
  data_compromised: string[];
  severity: Severity;
  incident_status: IncidentStatus;
  verification: VerificationStatus;
  confidence: number;
}

export interface StoreContext {
  db: Db;
  runId: string | null;
  countryCodes: Set<string>;
  /** Optional LLM adjudicator for ambiguous duplicate matches. */
  adjudicate?: (
    existing: IncidentRow & { actorName: string | null; organisationName: string },
    draft: IncidentDraft,
  ) => Promise<{ same: boolean; confidence: number; reason: string }>;
}

export interface IncidentRow {
  id: string;
  public_id: string;
  organisation_id: string;
  industry_slug: string | null;
  country_code: string | null;
  city: string | null;
  attack_date: string | null;
  attack_date_precision: string | null;
  reported_date: string;
  category: AttackCategory;
  secondary_categories: AttackCategory[];
  description: string;
  threat_actor_id: string | null;
  attribution_basis: string | null;
  affected_count: number | null;
  affected_count_note: string | null;
  financial_impact_usd: number | null;
  financial_impact_note: string | null;
  data_compromised: string[] | null;
  severity: Severity;
  verification_status: VerificationStatus;
  incident_status: IncidentStatus;
  publication_status: "pending_review" | "published" | "rejected" | "merged";
  possible_duplicate_of: string | null;
}

const INCIDENT_COLUMNS =
  "id,public_id,organisation_id,industry_slug,country_code,city,attack_date,attack_date_precision,reported_date,category," +
  "secondary_categories,description,threat_actor_id,attribution_basis,affected_count,affected_count_note,financial_impact_usd," +
  "financial_impact_note,data_compromised,severity,verification_status,incident_status,publication_status,possible_duplicate_of";

export async function log(
  db: Db,
  entry: { runId: string | null; sourceId?: string | null; level?: "debug" | "info" | "warn" | "error"; stage: string; message: string; details?: unknown },
) {
  const { error } = await db.from("ingestion_logs").insert({
    run_id: entry.runId,
    source_id: entry.sourceId ?? null,
    level: entry.level ?? "info",
    stage: entry.stage,
    message: entry.message.slice(0, 2000),
    details: entry.details ?? null,
  });
  if (error) console.error("failed to write ingestion log", error.message, entry.message);
}

// ---------------------------------------------------------------------------
// Organisations and threat actors
// ---------------------------------------------------------------------------
interface OrgMatch {
  id: string;
  name: string;
  normalized_name: string;
  country_code: string | null;
  industry_slug: string | null;
  similarity: number;
}

export async function findOrganisations(db: Db, name: string): Promise<OrgMatch[]> {
  return must(await db.rpc("match_organisations", { p_name: name, p_limit: 10 }), "match_organisations") as OrgMatch[];
}

export async function resolveOrganisation(db: Db, draft: IncidentDraft, matches: OrgMatch[]): Promise<string> {
  const normalized = normalizeName(draft.organisation_name);
  const compatible = (m: OrgMatch) => !draft.country_code || !m.country_code || m.country_code === draft.country_code;
  const exact = matches.filter((m) => m.normalized_name === normalized && compatible(m));
  const chosen = exact.find((m) => m.country_code === draft.country_code) ?? exact[0]
    ?? matches.find((m) => m.similarity >= 0.85 && compatible(m));
  if (chosen) {
    // Fill gaps on the organisation record (never overwrite existing values).
    const patch: Record<string, unknown> = {};
    if (!chosen.country_code && draft.country_code) patch.country_code = draft.country_code;
    if (!chosen.industry_slug && draft.industry) patch.industry_slug = draft.industry;
    if (Object.keys(patch).length) await db.from("organisations").update(patch).eq("id", chosen.id);
    return chosen.id;
  }
  const inserted = await db.from("organisations").insert({
    name: draft.organisation_name.trim(),
    normalized_name: normalized || draft.organisation_name.trim().toLowerCase(),
    organisation_type: draft.organisation_type,
    industry_slug: draft.industry,
    country_code: draft.country_code,
  }).select("id").single();
  if (inserted.error) {
    // Lost a race with a concurrent insert: read it back.
    const again = await db.from("organisations").select("id").eq("normalized_name", normalized).limit(1);
    if (again.data?.length) return again.data[0].id;
    throw new Error(`insert organisation: ${inserted.error.message}`);
  }
  return inserted.data.id;
}

export async function resolveThreatActor(db: Db, name: string, actorType: string | null): Promise<string> {
  const normalized = normalizeName(name) || name.toLowerCase();
  const existing = await db.from("threat_actors").select("id").eq("normalized_name", normalized).limit(1);
  if (existing.data?.length) return existing.data[0].id;
  const inserted = await db.from("threat_actors")
    .insert({ name: name.trim(), normalized_name: normalized, actor_type: actorType ?? "unknown" })
    .select("id").single();
  if (inserted.error) {
    const again = await db.from("threat_actors").select("id").eq("normalized_name", normalized).limit(1);
    if (again.data?.length) return again.data[0].id;
    throw new Error(`insert threat actor: ${inserted.error.message}`);
  }
  return inserted.data.id;
}

// ---------------------------------------------------------------------------
// Publication policy
// ---------------------------------------------------------------------------
export function publicationDecision(source: SourceRow, draft: IncidentDraft): { publish: boolean; reason: string | null } {
  if (draft.verification === "alleged") return { publish: false, reason: "Alleged: claimed by a threat actor or unverified source." };
  if (!source.auto_publish) return { publish: false, reason: `Source "${source.name}" requires manual review.` };
  if (source.reliability !== "high") return { publish: false, reason: `Source reliability is ${source.reliability}.` };
  const min = env.autoPublishMinConfidence();
  if (draft.confidence < min) return { publish: false, reason: `Extraction confidence ${draft.confidence.toFixed(2)} is below ${min}.` };
  return { publish: true, reason: null };
}

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------
export type StoreOutcome =
  | { action: "created"; incidentId: string; published: boolean }
  | { action: "merged"; incidentId: string; published: boolean; changes: string[] }
  | { action: "skipped"; reason: string };

function shiftDate(iso: string, days: number) {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

const VERIFICATION_RANK: Record<VerificationStatus, number> = { alleged: 0, reported: 1, confirmed: 2 };

export async function storeIncident(
  ctx: StoreContext,
  source: SourceRow,
  item: { id: string; url: string },
  rawDraft: IncidentDraft,
): Promise<StoreOutcome> {
  const { db } = ctx;
  const draft: IncidentDraft = {
    ...rawDraft,
    country_code: rawDraft.country_code && ctx.countryCodes.has(rawDraft.country_code) ? rawDraft.country_code : null,
  };
  if (draft.attack_date && draft.attack_date > draft.reported_date) draft.attack_date = null;

  // Already linked? (re-processing the same report)
  const linked = await db.from("incident_sources").select("incident_id").eq("source_item_id", item.id).limit(1);
  if (linked.data?.length) return { action: "skipped", reason: "report already linked to an incident" };

  const matches = await findOrganisations(db, draft.organisation_name);
  const orgId = await resolveOrganisation(db, draft, matches);
  const candidateOrgIds = [...new Set([orgId, ...matches.filter((m) => m.similarity >= 0.6).map((m) => m.id)])];

  const candidatesRes = await db.from("incidents").select(INCIDENT_COLUMNS)
    .in("organisation_id", candidateOrgIds)
    .in("publication_status", ["pending_review", "published", "rejected"])
    .gte("reported_date", shiftDate(draft.reported_date, -CANDIDATE_WINDOW_DAYS))
    .lte("reported_date", shiftDate(draft.reported_date, CANDIDATE_WINDOW_DAYS));
  const candidates = must(candidatesRes, "load duplicate candidates") as unknown as IncidentRow[];

  const actorIds = [...new Set(candidates.map((c) => c.threat_actor_id).filter(Boolean))] as string[];
  const actorNames = new Map<string, string>();
  if (actorIds.length) {
    const actors = await db.from("threat_actors").select("id,name").in("id", actorIds);
    for (const a of actors.data ?? []) actorNames.set(a.id, a.name);
  }
  const toRecord = (c: IncidentRow): DedupeRecord => ({
    category: c.category,
    secondaryCategories: c.secondary_categories ?? [],
    reportedDate: c.reported_date,
    attackDate: c.attack_date,
    threatActor: c.threat_actor_id ? normalizeName(actorNames.get(c.threat_actor_id)) : null,
    description: c.description,
  });
  const incoming: DedupeRecord = {
    category: draft.category,
    secondaryCategories: draft.secondary_categories,
    reportedDate: draft.reported_date,
    attackDate: draft.attack_date,
    threatActor: draft.threat_actor ? normalizeName(draft.threat_actor) : null,
    description: draft.description,
  };
  let decision: DedupeDecision = decide(candidates.map((c) => ({ id: c.id, record: toRecord(c) })), incoming);
  let possibleDuplicateOf: string | null = null;

  if (decision.action === "ambiguous") {
    const ambiguousId = decision.targetId;
    const target = candidates.find((c) => c.id === ambiguousId)!;
    if (ctx.adjudicate) {
      try {
        const verdict = await ctx.adjudicate({
          ...target,
          actorName: target.threat_actor_id ? actorNames.get(target.threat_actor_id) ?? null : null,
          organisationName: matches.find((m) => m.id === target.organisation_id)?.name ?? draft.organisation_name,
        }, draft);
        await log(db, { runId: ctx.runId, sourceId: source.id, stage: "dedupe", level: "debug",
          message: `LLM duplicate check vs ${target.public_id}: ${verdict.same ? "same" : "different"} (${verdict.confidence.toFixed(2)})`,
          details: { score: decision.score, reasons: decision.reasons, verdict } });
        if (verdict.same && verdict.confidence >= 0.7) decision = { ...decision, action: "merge" };
        else if (!verdict.same && verdict.confidence >= 0.7) decision = { action: "new" };
        else possibleDuplicateOf = target.id;
      } catch (err) {
        possibleDuplicateOf = target.id;
        await log(db, { runId: ctx.runId, sourceId: source.id, stage: "dedupe", level: "warn",
          message: `Duplicate adjudication failed: ${(err as Error).message}` });
      }
    } else {
      possibleDuplicateOf = target.id;
    }
  }

  const threatActorId = draft.threat_actor && draft.attribution_basis
    ? await resolveThreatActor(db, draft.threat_actor, draft.threat_actor_type)
    : null;

  if (decision.action === "merge") {
    const targetId = decision.targetId;
    const target = candidates.find((c) => c.id === targetId)!;
    return await mergeIntoExisting(ctx, source, item, target, draft, threatActorId, decision.reasons);
  }

  // Create a new incident (always inserted as pending, linked, then published if allowed).
  const policy = publicationDecision(source, draft);
  const reviewReason = possibleDuplicateOf
    ? `Possible duplicate of an existing incident (${candidates.find((c) => c.id === possibleDuplicateOf)?.public_id}).`
    : policy.reason;
  const inserted = await db.from("incidents").insert({
    organisation_id: orgId,
    industry_slug: draft.industry,
    country_code: draft.country_code,
    city: draft.city,
    attack_date: draft.attack_date,
    attack_date_precision: draft.attack_date ? draft.attack_date_precision ?? "day" : null,
    reported_date: draft.reported_date,
    category: draft.category,
    secondary_categories: draft.secondary_categories,
    description: draft.description,
    threat_actor_id: threatActorId,
    attribution_basis: threatActorId ? draft.attribution_basis : null,
    affected_count: draft.affected_count,
    affected_count_note: draft.affected_count_note,
    financial_impact_usd: draft.financial_impact_usd,
    financial_impact_note: draft.financial_impact_note,
    data_compromised: draft.data_compromised.length ? draft.data_compromised : null,
    severity: draft.severity,
    verification_status: draft.verification,
    incident_status: draft.incident_status,
    publication_status: "pending_review",
    review_reason: reviewReason,
    possible_duplicate_of: possibleDuplicateOf,
    primary_source_item_id: item.id,
    extraction_confidence: draft.confidence,
  }).select("id,public_id").single();
  const created = must(inserted, "insert incident")!;

  must(await db.from("incident_sources").insert({ incident_id: created.id, source_item_id: item.id, role: "primary" }), "link source");
  await db.from("incident_revisions").insert({
    incident_id: created.id, source_item_id: item.id, kind: "created",
    changes: { source: source.name, verification: draft.verification },
  });

  let published = false;
  if (policy.publish && !possibleDuplicateOf) {
    must(await db.from("incidents").update({ publication_status: "published", review_reason: null }).eq("id", created.id), "publish incident");
    published = true;
  }
  return { action: "created", incidentId: created.id, published };
}

async function mergeIntoExisting(
  ctx: StoreContext,
  source: SourceRow,
  item: { id: string; url: string },
  target: IncidentRow,
  draft: IncidentDraft,
  threatActorId: string | null,
  reasons: string[],
): Promise<StoreOutcome> {
  const { db } = ctx;
  must(await db.from("incident_sources").upsert(
    { incident_id: target.id, source_item_id: item.id, role: "additional" },
    { onConflict: "incident_id,source_item_id", ignoreDuplicates: true },
  ), "link additional source");

  const patch: Record<string, unknown> = {};
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  const set = (field: keyof IncidentRow | string, from: unknown, to: unknown) => {
    patch[field] = to;
    changes[field] = { from, to };
  };

  if (!target.attack_date && draft.attack_date && draft.attack_date <= target.reported_date) {
    set("attack_date", null, draft.attack_date);
    patch.attack_date_precision = draft.attack_date_precision ?? "day";
  }
  if (!target.threat_actor_id && threatActorId) {
    set("threat_actor_id", null, threatActorId);
    patch.attribution_basis = draft.attribution_basis;
    changes.threat_actor = { from: null, to: draft.threat_actor };
    delete changes.threat_actor_id;
  }
  if (draft.affected_count !== null && (target.affected_count === null || draft.affected_count > target.affected_count)) {
    set("affected_count", target.affected_count, draft.affected_count);
    if (draft.affected_count_note) patch.affected_count_note = draft.affected_count_note;
  }
  if (target.financial_impact_usd === null && draft.financial_impact_usd !== null) {
    set("financial_impact_usd", null, draft.financial_impact_usd);
    if (draft.financial_impact_note) patch.financial_impact_note = draft.financial_impact_note;
  }
  const mergedData = [...new Set([...(target.data_compromised ?? []), ...draft.data_compromised])];
  if (mergedData.length > (target.data_compromised?.length ?? 0)) set("data_compromised", target.data_compromised, mergedData);
  if (SEVERITY_RANK[draft.severity] > SEVERITY_RANK[target.severity]) set("severity", target.severity, draft.severity);
  if (VERIFICATION_RANK[draft.verification] > VERIFICATION_RANK[target.verification_status]) {
    set("verification_status", target.verification_status, draft.verification);
  }
  if (draft.incident_status !== "unknown" && draft.incident_status !== target.incident_status) {
    set("incident_status", target.incident_status, draft.incident_status);
  }
  if (!target.country_code && draft.country_code) set("country_code", null, draft.country_code);
  if (!target.industry_slug && draft.industry) set("industry_slug", null, draft.industry);
  if (!target.city && draft.city) set("city", null, draft.city);
  const secondary = [...new Set([...(target.secondary_categories ?? []), ...draft.secondary_categories,
    ...(draft.category !== target.category ? [draft.category] : [])])].filter((c) => c !== target.category);
  if (secondary.length > (target.secondary_categories?.length ?? 0)) set("secondary_categories", target.secondary_categories, secondary);

  if (Object.keys(patch).length) {
    must(await db.from("incidents").update(patch).eq("id", target.id), "update merged incident");
  }
  await db.from("incident_revisions").insert({
    incident_id: target.id,
    source_item_id: item.id,
    kind: Object.keys(changes).length ? "fields_updated" : "source_added",
    changes: { source: source.name, matched_on: reasons, ...changes },
  });

  let published = target.publication_status === "published";
  if (target.publication_status === "pending_review" && !target.possible_duplicate_of) {
    const policy = publicationDecision(source, { ...draft, verification: (patch.verification_status as VerificationStatus) ?? target.verification_status });
    if (policy.publish) {
      must(await db.from("incidents").update({ publication_status: "published", review_reason: null }).eq("id", target.id), "publish merged incident");
      published = true;
    }
  }
  return { action: "merged", incidentId: target.id, published, changes: Object.keys(changes) };
}

// ---------------------------------------------------------------------------
// Advisories
// ---------------------------------------------------------------------------
export async function upsertAdvisory(db: Db, advisory: AdvisoryRecord, sourceId: string, sourceItemId: string | null) {
  must(await db.from("advisories").upsert({ ...advisory, source_id: sourceId, source_item_id: sourceItemId }, { onConflict: "external_id" }), "upsert advisory");
}
