// Duplicate detection: decides whether a newly extracted incident describes an
// incident that is already in the database.
//
// Rules (see /methodology):
//  * Candidates must be the SAME organisation (exact or near-exact name match)
//    and reported within +/- 60 days of each other.
//  * Same organisation alone is never enough: dates, category, threat actor and
//    description overlap are scored. Strong evidence merges automatically,
//    ambiguous cases are adjudicated by the LLM (when configured) or flagged
//    for an administrator as "possible duplicate".
import { type AttackCategory, COMPATIBLE_CATEGORIES } from "./taxonomy.ts";
import { contentTokens, jaccard } from "./text.ts";

export interface DedupeRecord {
  category: AttackCategory;
  secondaryCategories: AttackCategory[];
  reportedDate: string; // YYYY-MM-DD
  attackDate: string | null;
  threatActor: string | null; // normalised name
  description: string;
}

export interface DedupeScore {
  score: number;
  reasons: string[];
}

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / DAY;

export const MERGE_THRESHOLD = 0.62;
export const AMBIGUOUS_THRESHOLD = 0.35;
export const CANDIDATE_WINDOW_DAYS = 60;

export function scoreDuplicate(existing: DedupeRecord, candidate: DedupeRecord): DedupeScore {
  let score = 0;
  const reasons: string[] = [];

  // Timing. Prefer attack dates when both are known.
  if (existing.attackDate && candidate.attackDate) {
    const d = daysBetween(existing.attackDate, candidate.attackDate);
    if (d <= 3) { score += 0.35; reasons.push("same attack date"); }
    else if (d <= 14) { score += 0.2; reasons.push("attack dates within 2 weeks"); }
    else if (d > 45) { score -= 0.6; reasons.push("attack dates far apart"); }
  }
  const rd = daysBetween(existing.reportedDate, candidate.reportedDate);
  if (rd <= 7) { score += 0.3; reasons.push("reported within a week"); }
  else if (rd <= 21) { score += 0.18; reasons.push("reported within 3 weeks"); }
  else if (rd <= CANDIDATE_WINDOW_DAYS) { score += 0.05; reasons.push("reported within 60 days"); }
  else { score -= 0.4; reasons.push("reported more than 60 days apart"); }

  // Category agreement.
  const existingCats = new Set([existing.category, ...existing.secondaryCategories]);
  const candidateCats = new Set([candidate.category, ...candidate.secondaryCategories]);
  if (existing.category === candidate.category) { score += 0.22; reasons.push("same category"); }
  else if ([...candidateCats].some((c) => existingCats.has(c)) || COMPATIBLE_CATEGORIES[existing.category].includes(candidate.category)) {
    score += 0.12; reasons.push("compatible categories");
  } else { score -= 0.15; reasons.push("different categories"); }

  // Threat actor.
  if (existing.threatActor && candidate.threatActor) {
    if (existing.threatActor === candidate.threatActor) { score += 0.2; reasons.push("same threat actor"); }
    else { score -= 0.45; reasons.push("different threat actors"); }
  }

  // Description overlap.
  const overlap = jaccard(contentTokens(existing.description), contentTokens(candidate.description));
  score += Math.min(0.3, overlap * 0.6);
  if (overlap > 0.15) reasons.push(`description overlap ${(overlap * 100).toFixed(0)}%`);

  return { score: Math.round(score * 1000) / 1000, reasons };
}

export type DedupeDecision =
  | { action: "merge"; targetId: string; score: number; reasons: string[] }
  | { action: "ambiguous"; targetId: string; score: number; reasons: string[] }
  | { action: "new" };

export function decide(candidates: { id: string; record: DedupeRecord }[], incoming: DedupeRecord): DedupeDecision {
  let best: { id: string; s: DedupeScore } | null = null;
  for (const c of candidates) {
    const s = scoreDuplicate(c.record, incoming);
    if (!best || s.score > best.s.score) best = { id: c.id, s };
  }
  if (!best) return { action: "new" };
  if (best.s.score >= MERGE_THRESHOLD) return { action: "merge", targetId: best.id, score: best.s.score, reasons: best.s.reasons };
  if (best.s.score >= AMBIGUOUS_THRESHOLD) return { action: "ambiguous", targetId: best.id, score: best.s.score, reasons: best.s.reasons };
  return { action: "new" };
}
