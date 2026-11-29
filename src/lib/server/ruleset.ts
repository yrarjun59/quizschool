import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// Ruleset domain: rule decisions with explicit pending/unknown values.
// The organizer's source notes are retained verbatim; the app never edits
// them. Values stay null until the organizer decides; the start gate names
// the missing fields. While values are undecided the engine runs on the
// sensible STANDARD_POLICY below so a fresh event works out of the box.
// -----------------------------------------------------------------------

export const TEAM_SOURCE_NOTES: string[] = [
  "Students selects the question from different section at thier turn",
  "Pass to eligible school ans its point gets deducted and time continuously decreases upon passing ",
  "These should be changed by admin/ It should be dynamic",
  "Time reducted and resets ",
]

// The decision fields the organizer must resolve before an OFFICIAL start.
// null = not decided. Types describe how each value must be interpreted.
export interface RuleValues {
  // ---- the SIMPLE rulebook (Batch 13) — the settings the organizer sees
  // and must decide; these are the approval-gate fields ----
  // question timer: the FULL time the FIRST participant of a turn receives
  directSeconds?: number | null
  // minimum timer: attempts never fall below this
  minimumTimerSeconds?: number | null
  // time reduction between participants: each subsequent participant gets
  // half the previous one's time (floored at the minimum). passSeconds is
  // kept for compatibility but the halving chain is the effective rule.
  passSeconds?: number | null
  // base points for a correct answer (questions may override per-question)
  normalCorrect?: number | null
  // penalty applied on an incorrect answer (0 = none; negative totals ok)
  incorrectPenalty?: number | null
  // pass scoring: how a pass recipient's award relates to the base points
  // "fixed_half" = half · "progressive_halving" = halve per pass ordinal
  // "zero" = passes score nothing
  passAwardModel?: "fixed_half" | "progressive_halving" | "zero" | null

  // ---- advanced fields (kept in the data model with sensible defaults;
  // NOT part of the simple editor or the approval gate anymore) ----
  passScoringMode?: "per_pass_award" | "penalty_to_prior" | null
  rounding?: "integer_floor" | "integer_round" | "fixed_point" | null
  passEligibleOrder?: "eligible_order" | "host_choice" | "random" | null
  maxPasses?: number | null
  passTriggers?: ("host_pass" | "incorrect" | "timeout")[] | null
  passTimerMode?: "reduced_reset" | "remaining_reduction" | null
  timerStart?: "on_publish" | "after_media" | "host_manual" | null
  inFlightTimerAdjustment?: boolean | null
  timeoutPenalty?: number | null
  voidPoints?: number | null
  questionRepeatAllowed?: boolean | null
  selectionTimeoutSeconds?: number | null
  selectionFallback?: "host_choice" | "random" | "skip" | null
  disputePolicy?: string | null
  // ---- RAPID QUIZ rulebook (Batch 16): its OWN four settings, decided
  // in the Rules tab and approved like the Normal rulebook. Nothing is
  // copied from the Normal quiz — different game, different rules.
  // the ONE shared total timer (seconds) — no per-question timer exists
  quickTotalSec?: number | null
  // how many questions the run serves
  quickQuestions?: number | null
  // points per correct answer
  quickCorrect?: number | null
  // penalty per incorrect answer (0 = none)
  quickWrong?: number | null
  quickGraceMs?: number | null
  quickPass?: number | null
}

// Every field the rulebook approval gate inspects (Batch 13 + Batch 16):
// the six Normal settings AND the four Rapid settings — both rulebooks
// must be fully decided before the owner can approve. Rounds are
// configured in the Question Bank bookshelf, not here.
export const RULE_FIELD_KEYS: (keyof RuleValues)[] = [
  "directSeconds",
  "minimumTimerSeconds",
  "passSeconds",
  "normalCorrect",
  "incorrectPenalty",
  "passAwardModel",
  "quickTotalSec",
  "quickQuestions",
  "quickCorrect",
  "quickWrong",
]

// The NORMAL rulebook's own keys — its Confirm button checks exactly these.
export const NORMAL_RULE_KEYS: (keyof RuleValues)[] = [
  "directSeconds",
  "minimumTimerSeconds",
  "passSeconds",
  "normalCorrect",
  "incorrectPenalty",
  "passAwardModel",
]
// The RAPID rulebook's own keys are QUICK_RULE_KEYS (declared below with
// the other Rapid constants) — its Confirm button checks exactly those four.

// The standard competition policy — the real defaults the engine runs on
// while the organizer has not decided custom values. First participant gets
// the FULL timer; each subsequent participant gets HALF the previous one's
// time, never below the minimum (30 → 15 → 10 min). Host steers every pass
// (no random selection); timeouts auto-advance in rotation.
export const STANDARD_POLICY: RuleValues = {
  directSeconds: 30,
  minimumTimerSeconds: 10,
  passSeconds: 15,
  normalCorrect: 10,
  incorrectPenalty: 0,
  passAwardModel: "fixed_half",
  passScoringMode: "per_pass_award",
  rounding: "integer_floor",
  passEligibleOrder: "host_choice",
  maxPasses: 2,
  passTriggers: ["host_pass", "incorrect", "timeout"],
  passTimerMode: "reduced_reset",
  timerStart: "on_publish",
  inFlightTimerAdjustment: true,
  timeoutPenalty: 0,
  voidPoints: 0,
  questionRepeatAllowed: false,
  selectionTimeoutSeconds: 30,
  selectionFallback: "host_choice",
  disputePolicy: "host decides; judge recommends",
  // Rapid Quiz standard policy (the engine's fallback until decided)
  quickTotalSec: 120,
  quickQuestions: 20,
  quickCorrect: 10,
  quickWrong: 0,
}

/** The four Rapid rulebook keys, in editor order. */
export const QUICK_RULE_KEYS = [
  "quickTotalSec",
  "quickQuestions",
  "quickCorrect",
  "quickWrong",
] as const

export async function getOrCreateRuleset(competitionId: string) {
  const existing = await db.ruleset.findUnique({ where: { competitionId } })
  if (existing) return existing
  try {
    return await db.ruleset.create({
      data: {
        competitionId,
        status: "draft",
        // UX 2026-11-29: seed the STANDARD_POLICY as the visible draft — the
        // engine already runs on these exact defaults while nothing is decided
        // (readRuleset merges them as `effective`), so this changes NO engine
        // behavior; it simply gives the host a complete, editable draft to
        // tweak and Confirm. (Replaces the removed rule-pack presets card.)
        values: JSON.stringify(STANDARD_POLICY),
        sourceNotes: JSON.stringify(TEAM_SOURCE_NOTES),
      },
    })
  } catch (e) {
    // BUG-10 (2026-11-29): a tab polling a JUST-DELETED event resolved the
    // competition, then the cascade landed before this insert — the FK
    // violation (P2003) surfaced as a raw 500. Map it to a clean 404.
    if ((e as { code?: string })?.code === "P2003") {
      throw new DomainError("NOT_FOUND", "Event not found.", 404)
    }
    throw e
  }
}

export async function readRuleset(competitionId: string) {
  const rs = await getOrCreateRuleset(competitionId)
  const values = safeParse(rs.values) as RuleValues
  const notes = safeParse(rs.sourceNotes) as string[]
  // Decided values win PER FIELD; fields the organizer has not decided
  // (including the advanced ones outside the simple editor) always keep
  // the standard-policy defaults — the engine never runs on undefined.
  const effective: RuleValues = { ...STANDARD_POLICY, ...stripNulls(values) }
  // aggregate status: approved/locked comes from `status`; the per-book
  // confirm states live beside it (2026-12-02 separate Confirm buttons)
  const normalStatus = rs.normalStatus === "confirmed" ? "confirmed" : "draft"
  const quickStatus = rs.quickStatus === "confirmed" ? "confirmed" : "draft"
  return {
    id: rs.id,
    status: rs.status,
    normalStatus,
    quickStatus,
    values, // raw organizer decisions (may contain nulls)
    effective, // what the engine actually runs on
    isDemoPolicy: false, // kept for API compatibility — always real now
    sourceNotes: notes,
    approvedAt: rs.approvedAt?.toISOString() ?? null,
  }
}

function stripNulls(v: RuleValues): Partial<RuleValues> {
  const out: Record<string, unknown> = {}
  for (const [k, val] of Object.entries(v)) {
    if (val !== undefined && val !== null) out[k] = val
  }
  return out as Partial<RuleValues>
}

export async function writeRuleValues(
  competitionId: string,
  actorIsOwner: boolean,
  patch: Partial<RuleValues>
) {
  const rs = await getOrCreateRuleset(competitionId)
  if (rs.status === "locked") {
    throw new DomainError("RULESET_LOCKED", "This ruleset is locked; it can no longer be edited.", 409)
  }
  // only the owner (organizer) may approve; hosts may draft
  const current = safeParse(rs.values) as RuleValues
  const next = { ...current, ...patch }
  // per-book drafting (2026-12-02): touching a Normal key un-confirms the
  // NORMAL book; touching a Rapid key un-confirms the RAPID book. Both
  // un-confirming flips the aggregate start gate back to draft.
  const touchesNormal = Object.keys(patch).some((k) =>
    (NORMAL_RULE_KEYS as string[]).includes(k)
  )
  const touchesQuick = Object.keys(patch).some((k) =>
    (QUICK_RULE_KEYS as readonly string[]).includes(k)
  )
  const normalStatus = touchesNormal ? "draft" : rs.normalStatus
  const quickStatus = touchesQuick ? "draft" : rs.quickStatus
  const bothConfirmed = normalStatus === "confirmed" && quickStatus === "confirmed"
  await db.ruleset.update({
    where: { id: rs.id },
    data: {
      values: JSON.stringify(next),
      status: bothConfirmed ? "approved" : "draft",
      normalStatus,
      quickStatus,
      approvedAt: bothConfirmed ? rs.approvedAt : null,
    },
  })
  return readRuleset(competitionId)
}

export async function transitionRuleset(
  competitionId: string,
  to: "validated" | "approved" | "locked",
  actorIsOwner: boolean
) {
  const rs = await getOrCreateRuleset(competitionId)
  if (rs.status === "locked") {
    throw new DomainError("RULESET_LOCKED", "This ruleset is locked.", 409)
  }
  if ((to === "approved" || to === "locked") && !actorIsOwner) {
    throw new DomainError("FORBIDDEN_ROLE", "Only the organizer (owner) can approve or lock rules.", 403)
  }
  if (to === "approved" || to === "locked") {
    const missing = missingRuleFields(competitionId)
    const m = await missing
    if (m.length > 0) {
      throw new DomainError(
        "RULES_INCOMPLETE",
        `Cannot approve: undecided values (${m.join(", ")}).`,
        409
      )
    }
  }
  // approving/locking confirms BOTH books (legacy single-confirm path)
  await db.ruleset.update({
    where: { id: rs.id },
    data: {
      status: to,
      normalStatus: to === "approved" || to === "locked" ? "confirmed" : rs.normalStatus,
      quickStatus: to === "approved" || to === "locked" ? "confirmed" : rs.quickStatus,
      approvedAt: to === "approved" ? new Date() : rs.approvedAt,
    },
  })
  return readRuleset(competitionId)
}

/**
 * Per-book Confirm (2026-12-02, user request): the Normal rulebook and the
 * Rapid rulebook EACH carry their own Confirm button. Confirming one book
 * freezes ITS decisions; the aggregate status flips to approved only when
 * BOTH books are confirmed (the event start gate keeps reading the
 * aggregate). Confirm requires that book's values to be fully decided and
 * the actor to be the owner (organizer seat).
 */
export async function confirmRulebook(
  competitionId: string,
  which: "normal" | "quick",
  actorIsOwner: boolean
) {
  const rs = await getOrCreateRuleset(competitionId)
  if (rs.status === "locked") {
    throw new DomainError("RULESET_LOCKED", "This ruleset is locked.", 409)
  }
  if (!actorIsOwner) {
    throw new DomainError("FORBIDDEN_ROLE", "Only the organizer (owner) can confirm rules.", 403)
  }
  const values = safeParse(rs.values) as RuleValues
  const keys = which === "normal" ? NORMAL_RULE_KEYS : QUICK_RULE_KEYS
  const missing = keys.filter((k) => values[k] === undefined || values[k] === null)
  if (missing.length > 0) {
    throw new DomainError(
      "RULES_INCOMPLETE",
      `Cannot confirm: undecided values (${missing.join(", ")}).`,
      409
    )
  }
  const normalStatus = which === "normal" ? "confirmed" : rs.normalStatus
  const quickStatus = which === "quick" ? "confirmed" : rs.quickStatus
  const bothConfirmed = normalStatus === "confirmed" && quickStatus === "confirmed"
  await db.ruleset.update({
    where: { id: rs.id },
    data: {
      normalStatus,
      quickStatus,
      status: bothConfirmed ? "approved" : "draft",
      approvedAt: bothConfirmed ? new Date() : rs.approvedAt,
    },
  })
  return readRuleset(competitionId)
}

export async function missingRuleFields(competitionId: string): Promise<string[]> {
  const rs = await getOrCreateRuleset(competitionId)
  const values = safeParse(rs.values) as RuleValues
  return RULE_FIELD_KEYS.filter((k) => values[k] === undefined || values[k] === null).map(String)
}

/** Per-book missing values — each Confirm button names only its own gaps. */
export async function missingRuleFieldsFor(
  competitionId: string,
  which: "normal" | "quick"
): Promise<string[]> {
  const rs = await getOrCreateRuleset(competitionId)
  const values = safeParse(rs.values) as RuleValues
  const keys = which === "normal" ? NORMAL_RULE_KEYS : QUICK_RULE_KEYS
  return keys.filter((k) => values[k] === undefined || values[k] === null).map(String)
}

/** Compute the award for a pass ordinal under the effective rules. */
export function passAwardFor(
  rules: RuleValues,
  basePoints: number,
  passOrdinal: number
): { points: number; seconds: number } {
  if (passOrdinal <= 0) return { points: basePoints, seconds: rules.directSeconds ?? 30 }
  const model = rules.passAwardModel ?? "fixed_half"
  let points: number
  if (model === "zero") points = 0
  else if (model === "progressive_halving") points = Math.floor(basePoints / Math.pow(2, passOrdinal))
  else points = Math.floor(basePoints / 2)
  if (rules.rounding === "integer_round") points = Math.round(points)
  const seconds = attemptSecondsFor(rules, passOrdinal)
  return { points: Math.max(0, points), seconds }
}

/**
 * TIME DISTRIBUTION (Batch 13 core rule): the FIRST participant of a turn
 * receives the FULL question timer; each subsequent participant receives
 * HALF the previous one's time, never below the configured minimum.
 *   30s timer → 1st: 30 · 2nd: 15 · 3rd: 7→min(10) · later: minimum.
 * The same logic applies when a participant passes or times out — the turn
 * simply moves on and the next participant's time follows this chain.
 */
export function attemptSecondsFor(rules: RuleValues, attemptOrdinal: number): number {
  const full = rules.directSeconds ?? 30
  const min = Math.max(3, rules.minimumTimerSeconds ?? 5)
  if (attemptOrdinal <= 0) return Math.max(min, full)
  let seconds = full
  for (let i = 0; i < attemptOrdinal; i++) {
    seconds = Math.floor(seconds / 2)
    if (seconds <= min) return min
  }
  return Math.max(min, seconds)
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
