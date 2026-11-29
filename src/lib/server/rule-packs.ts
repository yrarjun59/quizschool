import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { RULE_FIELD_KEYS, type RuleValues } from "@/lib/server/ruleset"

// -----------------------------------------------------------------------
// Rule packs (Batch 07): named, reusable rule presets for how a quiz
// competition runs. Packs fill the SAME RuleValues fields the organizer
// approves today — a pack is just a starting point the owner can still
// adjust before approving. Adding a new competition format later means
// appending one object to RULE_PACKS; nothing else changes.
//
// Each pack declares:
//   id            stable slug, referenced by competitions
//   name          display label (EN/NE)
//   description   what the pack means in practice
//   module        which engine it configures ("NORMAL" | "QUICK" | "BOTH")
//   values        partial RuleValues — merged over the pack's base
// -----------------------------------------------------------------------

export interface RulePack {
  id: string
  name: string
  nameNp?: string
  description: string
  module: "NORMAL" | "QUICK" | "BOTH"
  /** values merged over `extends` (if any) then over empty defaults */
  values: Partial<RuleValues>
  /** optional base pack to inherit from */
  extends?: string
}

// Standard inter-school quiz competition rules — how Nepali school quiz
// competitions traditionally run: host reads the question, team answers
// verbally, host confirms the verdict; wrong answers pass to other teams
// for reduced points; time limits per question.
const STANDARD_NORMAL: RulePack = {
  id: "standard-normal",
  name: "Standard Quiz (host-adjudicated)",
  nameNp: "सामान्य क्विज (सञ्चालक निर्णय)",
  description:
    "Classic inter-school quiz: round-based, host-steered turns, verbal answers. " +
    "The first participant of a turn gets the FULL timer; each subsequent participant gets half the previous " +
    "one's time, floored at the minimum (30 → 15 → 10). Correct = full points, wrong = penalty, passes award half. " +
    "Rapid Fire scoring: 10 per correct, 0 otherwise, strict cutoff.",
  module: "BOTH",
  values: {
    // the simple rulebook (Batch 13)
    directSeconds: 30,
    minimumTimerSeconds: 10,
    passSeconds: 15,
    normalCorrect: 10,
    incorrectPenalty: 0,
    passAwardModel: "fixed_half",
    // advanced policy (defaults, not shown in the simple editor)
    passScoringMode: "per_pass_award",
    rounding: "integer_floor",
    passEligibleOrder: "host_choice", // host steers; timeouts auto-pass in rotation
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
    // Rapid Fire scoring (read by the quick engine; not part of the gate)
    quickGraceMs: 0,
    quickCorrect: 10,
    quickWrong: 0,
    quickPass: 0,
  },
}

// Quick Fire round — rapid MCQ on participant devices; scoring per answer
// as approved by the organizer (quickCorrect/quickWrong/quickPass).
const QUICKFIRE: RulePack = {
  id: "quickfire",
  name: "Quick Fire Round",
  nameNp: "छिटो प्रश्न राउन्ड",
  description:
    "Fast multiple-choice round on participant devices. ONE shared total timer — answer as many " +
    "questions as you can; points per correct, penalty per wrong, no per-question timer.",
  module: "QUICK",
  values: {
    directSeconds: 15,
    minimumTimerSeconds: 5,
    passSeconds: 8,
    normalCorrect: 10,
    incorrectPenalty: 0,
    passAwardModel: "fixed_half",
    timerStart: "on_publish",
    inFlightTimerAdjustment: false,
    timeoutPenalty: 0,
    voidPoints: 0,
  },
}

// Extensible registry — append new packs here. Order = display order.
export const RULE_PACKS: RulePack[] = [STANDARD_NORMAL, QUICKFIRE]

export function getRulePack(id: string): RulePack | undefined {
  return RULE_PACKS.find((p) => p.id === id)
}

/** Resolve a pack's effective values (following `extends` chains). */
export function resolvePackValues(pack: RulePack): Partial<RuleValues> {
  const chain: RulePack[] = []
  let cur: RulePack | undefined = pack
  while (cur && !chain.includes(cur)) {
    chain.unshift(cur)
    cur = cur.extends ? getRulePack(cur.extends) : undefined
  }
  const merged: Partial<RuleValues> = {}
  for (const p of chain) Object.assign(merged, p.values)
  return merged
}

/** Pack catalogue for the rules editor UI (values + completeness). */
export function packCatalogue() {
  return RULE_PACKS.map((p) => {
    const values = resolvePackValues(p)
    const filled = RULE_FIELD_KEYS.filter((k) => values[k] !== undefined && values[k] !== null)
    return {
      id: p.id,
      name: p.name,
      nameNp: p.nameNp ?? null,
      description: p.description,
      module: p.module,
      completeness: Math.round((filled.length / RULE_FIELD_KEYS.length) * 100),
      values,
    }
  })
}

// ------------------------------------------------------------- persistence
// The selected pack id is stored in the Ruleset row's `packId` column
// (schema Batch 07). Applying a pack writes its values into the ruleset
// draft; the organizer still approves/locks as before.

export async function applyRulePack(competitionId: string, packId: string, actorIsOwner: boolean) {
  const pack = getRulePack(packId)
  if (!pack) throw new DomainError("PACK_UNKNOWN", `No rule pack named '${packId}'.`, 404)
  const { getOrCreateRuleset } = await import("@/lib/server/ruleset")
  const rs = await getOrCreateRuleset(competitionId)
  if (rs.status === "locked") {
    throw new DomainError("RULESET_LOCKED", "This ruleset is locked; it can no longer be edited.", 409)
  }
  const values = resolvePackValues(pack)
  await db.ruleset.update({
    where: { id: rs.id },
    data: { packId: pack.id, values: JSON.stringify(values), status: "draft" },
  })
  return { applied: pack.id, values }
}

export async function getSelectedPack(competitionId: string) {
  const rs = await db.ruleset.findUnique({ where: { competitionId }, select: { packId: true } })
  return rs?.packId ? getRulePack(rs.packId) ?? null : null
}
