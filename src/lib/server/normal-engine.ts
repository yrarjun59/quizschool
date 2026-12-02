import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { passAwardFor, attemptSecondsFor, readRuleset, type RuleValues } from "@/lib/server/ruleset"

// -----------------------------------------------------------------------
// Normal Quiz engine (Batch 02 B): server-authoritative turn state machine.
// TURN_PREP -> SELECTION_OPEN -> SELECTED -> PUBLISHED/ANSWERING ->
// ADJUDICATION -> (PASS_PENDING -> ANSWERING ... ) -> CLOSED -> REVEALED.
// The server owns deadlines, verdicts, passing and scoring; the host only
// issues commands that the engine validates.
// -----------------------------------------------------------------------

export const TURN_STATES = [
  "TURN_PREP", "SELECTION_OPEN", "SELECTED", "PUBLISHED", "ANSWERING",
  "ADJUDICATION", "PASS_PENDING", "CLOSED", "REVEALED",
] as const
export type TurnState = (typeof TURN_STATES)[number]

function allowed(from: TurnState, to: TurnState): boolean {
  const M: Record<TurnState, TurnState[]> = {
    TURN_PREP: ["SELECTION_OPEN", "SELECTED", "PUBLISHED", "CLOSED"],
    SELECTION_OPEN: ["SELECTED", "PUBLISHED", "CLOSED"],
    SELECTED: ["PUBLISHED", "CLOSED"],
    PUBLISHED: ["ANSWERING", "ADJUDICATION", "PASS_PENDING", "CLOSED"],
    ANSWERING: ["ADJUDICATION", "PASS_PENDING", "CLOSED"],
    ADJUDICATION: ["PASS_PENDING", "CLOSED", "ANSWERING"],
    PASS_PENDING: ["ANSWERING", "CLOSED"],
    CLOSED: ["REVEALED"],
    REVEALED: [],
  }
  return (M[from] ?? []).includes(to)
}

async function mustGetModule(competitionId: string) {
  const mod = await db.moduleRun.findUnique({
    where: { competitionId_type: { competitionId, type: "NORMAL" } },
  })
  if (!mod) throw new DomainError("NO_MODULE", "Normal module missing.", 404)
  return mod
}

async function mustGetActiveTurn(competitionId: string) {
  const mod = await mustGetModule(competitionId)
  const turn = await db.normalTurn.findFirst({
    where: { moduleId: mod.id, state: { notIn: ["CLOSED", "REVEALED"] } },
    orderBy: { turnIndex: "desc" },
    include: { attempts: true },
  })
  if (!turn) throw new DomainError("NO_ACTIVE_TURN", "No active turn; open one first.", 409)
  return { mod, turn }
}

// ---------------------------------------------------------------- round flow

export interface RoundView {
  id: string
  title: string
  titleNp: string | null
  desc: string | null
  ord: number
  enabled: boolean
  assigned: number // published questions linked to this round
  asked: number // questions already asked in this round
  target: number // how many questions this round plays
  complete: boolean
}

export interface RoundFlow {
  rounds: RoundView[]
  enabledCount: number
  current: RoundView | null
  currentRoundId: string | null
  currentRoundIndex: number // 1-based among enabled rounds; 0 = none
  roundsComplete: boolean
  playMode: "rounds" | "allinone"
}

/**
 * ROUND FLOW (Batch 15 — the operator's round-based system): the Normal
 * Quiz plays round by round. Round 1 finishes before Round 2 starts, and
 * when every round is complete the host is offered the next quiz section
 * (Rapid Quiz). Each round has its own question list and its own target
 * number of questions (config.questionCount; unset = every assigned
 * question). A round with no questions of its own falls back to the shared
 * pool (unassigned questions) so a fresh event still runs. Rounds can be
 * added while the quiz runs — a new round simply extends the flow.
 */
/** The Normal quiz's PLAY MODE (2026-12-02): "rounds" (default) plays the
 *  classic round-by-round flow; "allinone" plays the whole published bank
 *  as ONE straight set — no round cards, no round gates, the host just
 *  keeps asking. Stored on the NORMAL module's config JSON. */
export function normalPlayMode(mod: { config: string }): "rounds" | "allinone" {
  const cfg = safeJson(mod.config) as { playMode?: string | null }
  return cfg.playMode === "allinone" ? "allinone" : "rounds"
}

export async function roundFlow(competitionId: string, mod: { id: string; config: string }): Promise<RoundFlow> {
  const playMode = normalPlayMode(mod)
  // ALL-IN-ONE: no round structure at all — the flow is one flat bank and
  // the cockpit drives turns straight off the published pool.
  if (playMode === "allinone") {
    return {
      rounds: [],
      enabledCount: 0,
      current: null,
      currentRoundId: null,
      currentRoundIndex: 0,
      roundsComplete: false,
      playMode,
    }
  }
  const rounds = await db.roundConfig.findMany({
    where: { moduleId: mod.id },
    orderBy: { ord: "asc" },
  })
  const askedRows = await db.normalTurn.groupBy({
    by: ["roundId"],
    where: { moduleId: mod.id, questionId: { not: null } },
    _count: { _all: true },
  })
  const askedByRound = new Map(askedRows.map((r) => [r.roundId, r._count._all]))
  const qRows = await db.question.findMany({
    where: { moduleId: mod.id, status: "published" },
    select: { id: true, roundId: true },
  })
  const assignedByRound = new Map<string, number>()
  let poolCount = 0
  for (const q of qRows) {
    if (q.roundId) assignedByRound.set(q.roundId, (assignedByRound.get(q.roundId) ?? 0) + 1)
    else poolCount++
  }
  const usedTurns = await db.normalTurn.findMany({
    where: { moduleId: mod.id, questionId: { not: null } },
    select: { questionId: true },
  })
  const usedIds = new Set(usedTurns.map((t) => t.questionId as string))

  const views: RoundView[] = rounds.map((r) => {
    const rcfg = safeJson(r.config) as { questionCount?: number | null; desc?: string | null }
    const assigned = assignedByRound.get(r.id) ?? 0
    const asked = askedByRound.get(r.id) ?? 0
    const configured = Number(rcfg.questionCount)
    const target =
      assigned > 0
        ? Number.isFinite(configured) && configured >= 1
          ? Math.floor(configured)
          : assigned
        : Math.max(1, poolCount)
    // remaining unused questions in this round's scope (pool fallback when
    // the round has no list of its own)
    const scope = assigned > 0
      ? qRows.filter((q) => q.roundId === r.id && !usedIds.has(q.id)).length
      : qRows.filter((q) => !q.roundId && !usedIds.has(q.id)).length
    const complete = !r.enabled || asked >= target || scope === 0
    return {
      id: r.id,
      title: r.title,
      titleNp: r.titleNp,
      desc: typeof rcfg.desc === "string" && rcfg.desc.trim() ? rcfg.desc.trim() : null,
      ord: r.ord,
      enabled: r.enabled,
      assigned,
      asked,
      target,
      complete,
    }
  })

  const cfg = safeJson(mod.config) as { currentRoundId?: string | null }
  const saved = typeof cfg.currentRoundId === "string" ? cfg.currentRoundId : null
  // the host's explicit round pointer (set by normal.startRound). NO
  // AUTO-ADVANCE (Batch 16): when the started round completes, the pointer
  // clears and the host explicitly starts the next round from the cards —
  // any unfinished round may be picked, but a STARTED round must be
  // finished first (enforced in startRound). Rounds are NEVER marked
  // complete merely because the pointer moved past them: an unplayed
  // round stays ready however often the host jumps around (Q5).
  const savedViewIdx = saved ? views.findIndex((v) => v.id === saved) : -1
  const enabled = views.filter((v) => v.enabled)
  // current round: ONLY the pointer while it is still runnable. When the
  // pointer's round is complete (or no pointer exists yet) nothing is
  // current — the cockpit shows the round cards and waits for Start round.
  let current: RoundView | null = null
  if (savedViewIdx >= 0 && !views[savedViewIdx].complete) current = views[savedViewIdx]
  const roundsComplete = enabled.length > 0 && enabled.every((v) => v.complete)
  const currentRoundIndex = current ? enabled.findIndex((v) => v.id === current!.id) + 1 : 0
  return {
    rounds: views,
    enabledCount: enabled.length,
    current,
    currentRoundId: current?.id ?? null,
    currentRoundIndex,
    roundsComplete,
    playMode,
  }
}

/** Host starts a round ("Start round · play now"). Rounds may be picked
 *  in ANY order, but a STARTED round must be finished first — the engine
 *  refuses to move the pointer while the current round is still open.
 *  Without a target the first unfinished enabled round starts. */
/** BUG-14 (owner direction 2026-11-29): an ENABLED round must carry its own
 *  question list — silently drawing from the shared pool hid half-prepared
 *  events. Returns the titles of enabled rounds with no published question
 *  assigned (empty array = fine). Events with ZERO rounds are unaffected:
 *  the plain bank still plays without any round structure. */
export async function roundsWithoutQuestions(
  competitionId: string,
  mod: { id: string }
): Promise<string[]> {
  const rounds = await db.roundConfig.findMany({
    where: { moduleId: mod.id, enabled: true },
    select: { id: true, title: true },
    orderBy: { ord: "asc" },
  })
  if (rounds.length === 0) return []
  const counts = await db.question.groupBy({
    by: ["roundId"],
    where: { moduleId: mod.id, status: "published", roundId: { not: null } },
    _count: { _all: true },
  })
  const assigned = new Map(counts.map((c) => [c.roundId as string, c._count._all]))
  return rounds.filter((r) => (assigned.get(r.id) ?? 0) === 0).map((r) => r.title)
}

export async function nextRound(competitionId: string, targetRoundId?: string | null) {
  const mod = await mustGetModule(competitionId)
  if (mod.state !== "active" && mod.state !== "paused") {
    throw new DomainError("MODULE_NOT_ACTIVE", "Start the Normal module first.", 409)
  }
  // ALL-IN-ONE has no rounds to start — the cockpit never calls this there
  if (normalPlayMode(mod) === "allinone") {
    throw new DomainError("NO_ROUNDS", "All-in-one mode has no rounds — just ask the next question.", 409)
  }
  // every enabled round must carry its own list — no pool fallback (BUG-14)
  const emptyRounds = await roundsWithoutQuestions(competitionId, mod)
  if (emptyRounds.length > 0) {
    throw new DomainError(
      "ROUNDS_WITHOUT_QUESTIONS",
      `Load questions into each round first (Question Bank → Rounds). Empty rounds: ${emptyRounds.join(", ")}`,
      409
    )
  }
  const flow = await roundFlow(competitionId, mod)
  // a started round must FINISH before another may start (Batch 16 rule)
  if (flow.current && !flow.current.complete) {
    throw new DomainError(
      "ROUND_ACTIVE",
      `Finish the started round (${flow.current.title}) first — its questions are still in play.`,
      409
    )
  }
  if (flow.roundsComplete) {
    throw new DomainError("ROUNDS_COMPLETE", "All rounds are already complete.", 409)
  }
  const enabled = flow.rounds.filter((v) => v.enabled)
  let next = targetRoundId ? enabled.find((v) => v.id === targetRoundId) : undefined
  if (targetRoundId && !next) {
    throw new DomainError("NOT_FOUND", "That round does not exist in this event.", 404)
  }
  if (next?.complete) {
    throw new DomainError("ROUND_COMPLETE", `${next.title} has already been played.`, 409)
  }
  if (!next) next = enabled.find((v) => !v.complete)
  if (!next) {
    throw new DomainError("ROUNDS_COMPLETE", "All rounds are already complete.", 409)
  }
  const cfg = safeJson(mod.config) as Record<string, unknown>
  cfg.currentRoundId = next.id
  await db.moduleRun.update({
    where: { id: mod.id },
    data: { config: JSON.stringify(cfg), revision: { increment: 1 } },
  })
  return { currentRoundId: next.id, round: { id: next.id, title: next.title } }
}

// ---------------------------------------------------------------- host: open turn

/**
 * Random unused published question for the module (round-scoped when a
 * round is given). Asked questions are tracked by NormalTurn.questionId —
 * they never repeat while questionRepeatAllowed is false. A round with no
 * questions of its own falls back to the shared pool (unassigned).
 */
async function pickRandomQuestion(params: {
  competitionId: string
  moduleId: string
  roundId?: string | null
  repeatAllowed: boolean
}): Promise<string> {
  const used = await db.normalTurn.findMany({
    where: { moduleId: params.moduleId, questionId: { not: null } },
    select: { questionId: true },
  })
  const usedIds = new Set(used.map((t) => t.questionId))

  // round scoping: questions assigned to the round; a round with linked
  // categories only draws from those categories. A round with NO list of
  // its own draws from the shared pool. No round -> whole bank.
  let candidates: { id: string; categoryId: string | null }[]
  if (params.roundId) {
    candidates = await db.question.findMany({
      where: {
        competitionId: params.competitionId,
        moduleId: params.moduleId,
        status: "published",
        roundId: params.roundId,
      },
      select: { id: true, categoryId: true },
    })
    if (candidates.length === 0) {
      candidates = await db.question.findMany({
        where: {
          competitionId: params.competitionId,
          moduleId: params.moduleId,
          status: "published",
          roundId: null,
        },
        select: { id: true, categoryId: true },
      })
    } else {
      const roundCats = await db.roundCategory.findMany({ where: { roundId: params.roundId } })
      if (roundCats.length > 0) {
        const catIds = new Set(roundCats.map((rc) => rc.categoryId))
        const scoped = candidates.filter((q) => q.categoryId && catIds.has(q.categoryId))
        if (scoped.length > 0) candidates = scoped // fall back to all round questions when the categories are empty
      }
    }
  } else {
    candidates = await db.question.findMany({
      where: {
        competitionId: params.competitionId,
        moduleId: params.moduleId,
        status: "published",
      },
      select: { id: true, categoryId: true },
    })
  }

  const remaining = candidates.filter((q) => params.repeatAllowed || !usedIds.has(q.id))
  if (remaining.length === 0) {
    if (candidates.length === 0) {
      throw new DomainError(
        "NO_QUESTIONS",
        "No published questions available for this round. Add questions in the Question Bank.",
        409
      )
    }
    throw new DomainError(
      "NO_QUESTIONS",
      "All questions in this round have been asked. Add more or allow repeats in the rules.",
      409
    )
  }
  return remaining[Math.floor(Math.random() * remaining.length)].id
}

export async function openTurn(params: {
  competitionId: string
  ownerSchoolId?: string | null
  roundId?: string | null
  turnIndex?: number
  /** 2026-12-02 auto-advance: publish the question in the SAME command —
   *  the host never presses "Ask" separately (the ask/swap options are
   *  gone). The cockpit always sends true; the API default (false) keeps
   *  the low-level SELECTED step available for tests and scripts. */
  autoPublish?: boolean
}) {
  const { competitionId } = params
  const mod = await mustGetModule(competitionId)
  if (mod.state !== "active") {
    throw new DomainError("MODULE_NOT_ACTIVE", "Start the Normal module first.", 409)
  }
  const existing = await db.normalTurn.findFirst({
    where: { moduleId: mod.id, state: { notIn: ["CLOSED", "REVEALED"] } },
  })
  if (existing) {
    throw new DomainError("TURN_OPEN", "A turn is already open; close it first.", 409)
  }

  const schools = await db.school.findMany({
    where: { competitionId, eligible: true },
    orderBy: { code: "asc" },
  })
  if (schools.length === 0) {
    throw new DomainError("NO_SCHOOLS", "No eligible schools to ask.", 409)
  }

  // question limit gate (module config questionLimit; null = unlimited)
  const cfg = safeJson(mod.config) as { questionLimit?: number | null }
  const limit = typeof cfg.questionLimit === "number" ? cfg.questionLimit : null
  const askedCount = await db.normalTurn.count({
    where: { moduleId: mod.id, questionId: { not: null } },
  })
  if (limit !== null && askedCount >= limit) {
    throw new DomainError(
      "QUESTION_LIMIT_REACHED",
      `Question limit reached (${askedCount}/${limit}). Raise the limit or finish the round.`,
      409
    )
  }

  const last = await db.normalTurn.findFirst({
    where: { moduleId: mod.id },
    orderBy: { turnIndex: "desc" },
  })
  const turnIndex = params.turnIndex ?? (last?.turnIndex ?? 0) + 1

  // Owner: explicit, or the NEXT school in rotation — after a correct answer
  // the turn moves on automatically and the host just clicks Next.
  let ownerSchoolId = params.ownerSchoolId ?? null
  if (!ownerSchoolId) {
    if (last?.ownerSchoolId) {
      const idx = schools.findIndex((s) => s.id === last.ownerSchoolId)
      ownerSchoolId = schools[(idx + 1) % schools.length].id
    } else {
      ownerSchoolId = schools[0].id
    }
  }
  const school = schools.find((s) => s.id === ownerSchoolId)
  if (!school) throw new DomainError("NOT_FOUND", "School not in this event (or not eligible).", 404)

  // ROUND FLOW: without an explicit round the turn belongs to the CURRENT
  // round of the flow — the quiz plays round by round and a round finishes
  // before the next one starts. When every round is complete the host is
  // offered the next quiz section instead. ALL-IN-ONE mode (2026-12-02)
  // plays the whole bank as one straight set — no round gates at all.
  const playMode = normalPlayMode(mod)
  const flow = await roundFlow(competitionId, mod)
  let roundId = params.roundId ?? null
  if (!roundId && playMode !== "allinone") {
    if (flow.roundsComplete) {
      throw new DomainError(
        "ROUNDS_COMPLETE",
        "All rounds are complete. Proceed to the next quiz section (Rapid Quiz) — or add another round.",
        409
      )
    }
    if (!flow.currentRoundId) {
      throw new DomainError(
        "ROUND_NOT_STARTED",
        "No round is running — press ‘Start round’ on one of the round cards first.",
        409
      )
    }
    roundId = flow.currentRoundId
  }

  const rules = await readRuleset(competitionId)
  const round = roundId
    ? await db.roundConfig.findFirst({ where: { id: roundId, competitionId } })
    : null

  // The question comes out RANDOMLY from the unused bank — never sequential,
  // never repeated.
  const questionId = await pickRandomQuestion({
    competitionId,
    moduleId: mod.id,
    roundId: round?.id ?? null,
    repeatAllowed: !!rules.effective.questionRepeatAllowed,
  })

  const turn = await db.normalTurn.create({
    data: {
      competitionId,
      moduleId: mod.id,
      roundId: round?.id ?? null,
      state: "SELECTED",
      ownerSchoolId,
      activeSchoolId: ownerSchoolId,
      questionId,
      turnIndex,
    },
  })

  // auto-advance: ask the question in the same stroke — the host only
  // steers; the ask/swap step is gone. On a publish failure the turn
  // stays SELECTED and the response says so (the cockpit shows its
  // fallback ask button in that rare case).
  if (params.autoPublish) {
    try {
      const pub = await publishTurn(competitionId, turn)
      return { ...turn, state: pub.state, published: true, answerDeadline: pub.deadline }
    } catch {
      return { ...turn, published: false }
    }
  }
  return turn
}

/** Host sets the module's question limit (null = unlimited). */
export async function setQuestionLimit(competitionId: string, limit: number | null) {
  const mod = await mustGetModule(competitionId)
  if (limit !== null && (!Number.isFinite(limit) || limit < 1 || limit > 500)) {
    throw new DomainError("VALIDATION", "Limit must be 1–500 or null (unlimited).", 400)
  }
  const cfg = safeJson(mod.config) as Record<string, unknown>
  cfg.questionLimit = limit
  await db.moduleRun.update({
    where: { id: mod.id },
    data: { config: JSON.stringify(cfg), revision: { increment: 1 } },
  })
  return { questionLimit: limit }
}

// ---------------------------------------------------------------- selection

/** Participant (active school only) selects a tile number or category. */
export async function participantSelect(params: {
  competitionId: string
  schoolId: string
  tileNumber?: number
  categoryId?: string
  questionId?: string
}) {
  const { competitionId, schoolId } = params
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "SELECTION_OPEN") {
    throw new DomainError("NOT_SELECTING", "Selection is not open on this turn.", 409)
  }
  if (turn.activeSchoolId !== schoolId) {
    throw new DomainError("NOT_YOUR_TURN", "Your school is not the active selector.", 403)
  }
  const rules = await readRuleset(competitionId)

  let questionId = params.questionId ?? null
  let tileNumber: number | null = null

  if (params.tileNumber !== undefined) {
    // concealed numbered tile: atomic claim, no repeats under rule
    tileNumber = params.tileNumber
    const used = await db.normalTurn.findMany({
      where: { moduleId: turn.moduleId, tileNumber: { not: null } },
      select: { tileNumber: true },
    })
    const usedTiles = new Set(used.map((t) => t.tileNumber))
    if (!rules.effective.questionRepeatAllowed && usedTiles.has(tileNumber)) {
      throw new DomainError("TILE_TAKEN", "That tile was already used.", 409)
    }
    // map tile -> question by order within the round/pool
    const round = turn.roundId
      ? await db.roundConfig.findUnique({ where: { id: turn.roundId } })
      : null
    const qs = await db.question.findMany({
      where: {
        competitionId,
        moduleId: turn.moduleId,
        status: "published",
        ...(round ? { roundId: round.id } : {}),
      },
      orderBy: { order: "asc" },
    })
    const remaining = qs.filter((q) => !usedTiles.has(q.order))
    const pick = remaining.find((q) => q.order === tileNumber) ?? remaining[(tileNumber - 1) % Math.max(1, remaining.length)]
    if (!pick) throw new DomainError("NO_QUESTIONS", "No published questions remain.", 409)
    questionId = pick.id
  } else if (params.categoryId) {
    const qs = await db.question.findMany({
      where: {
        competitionId,
        moduleId: turn.moduleId,
        status: "published",
        categoryId: params.categoryId,
      },
      orderBy: { order: "asc" },
    })
    const usedQ = await db.normalTurn.findMany({
      where: { moduleId: turn.moduleId, questionId: { not: null } },
      select: { questionId: true },
    })
    const usedIds = new Set(usedQ.map((t) => t.questionId))
    const pick = qs.find((q) => !usedIds.has(q.id) && (rules.effective.questionRepeatAllowed || true))
      ?? qs.find((q) => rules.effective.questionRepeatAllowed)
    if (!pick) throw new DomainError("NO_QUESTIONS", "No unused published questions in that category.", 409)
    questionId = pick.id
  } else if (params.questionId) {
    const q = await db.question.findFirst({
      where: { id: params.questionId, competitionId, moduleId: turn.moduleId, status: "published" },
    })
    if (!q) throw new DomainError("NOT_FOUND", "Question not available.", 404)
  } else {
    throw new DomainError("VALIDATION", "tileNumber, categoryId or questionId is required.", 400)
  }

  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "SELECTED", questionId, tileNumber, selectionDeadline: null },
  })
  return { turnId: turn.id, questionId }
}

/** Host assigns the question directly (host_assigned rounds / fallback). */
export async function hostAssignQuestion(competitionId: string, questionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (!["TURN_PREP", "SELECTION_OPEN", "SELECTED"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "The question can no longer be changed.", 409)
  }
  const q = await db.question.findFirst({
    where: { id: questionId, competitionId, moduleId: turn.moduleId, status: "published" },
  })
  if (!q) throw new DomainError("NOT_FOUND", "Question not available.", 404)
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "SELECTED", questionId },
  })
  return { turnId: turn.id }
}

// ---------------------------------------------------------------- publish

/** Shared publish core (2026-12-02): used by the host's explicit publish
 *  command AND by openTurn's autoPublish — identical law either way. */
async function publishTurn(
  competitionId: string,
  turn: { id: string; state: string; questionId: string | null; ownerSchoolId: string | null }
) {
  if (!["SELECTED", "TURN_PREP", "SELECTION_OPEN"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "This turn is past selection.", 409)
  }
  if (!turn.questionId) {
    throw new DomainError("NO_QUESTION", "Select a question before publishing.", 409)
  }
  const rules = await readRuleset(competitionId)
  const q = await db.question.findUnique({ where: { id: turn.questionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question vanished.", 404)

  const direct = attemptSecondsFor(rules.effective as RuleValues, 0)
  const timerStart = rules.effective.timerStart ?? "on_publish"
  const deadline = timerStart === "on_publish" ? new Date(Date.now() + direct * 1000) : null

  // first attempt (ordinal 0) for the owner school
  await db.normalAttempt.create({
    data: {
      turnId: turn.id,
      questionId: q.id,
      ordinal: 0,
      schoolId: turn.ownerSchoolId!,
      outcome: "answering",
      secondsGiven: direct,
      deadline,
    },
  })
  await db.normalTurn.update({
    where: { id: turn.id },
    data: {
      state: deadline ? "ANSWERING" : "PUBLISHED",
      answerDeadline: deadline,
      startedAt: new Date(),
      activeSchoolId: turn.ownerSchoolId,
      answerTriggeredAt: null,
    },
  })
  return { turnId: turn.id, deadline, state: deadline ? "ANSWERING" : "PUBLISHED" }
}

export async function publishQuestion(competitionId: string) {
  const { mod, turn } = await mustGetActiveTurn(competitionId)
  void mod
  const r = await publishTurn(competitionId, turn)
  return { turnId: r.turnId, deadline: r.deadline }
}

/** For after_media / host_manual timers: start the clock now. */
export async function startTimer(competitionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "PUBLISHED") {
    throw new DomainError("INVALID_STATE", "Timer starts right after publish.", 409)
  }
  const rules = await readRuleset(competitionId)
  // media gate (Session 2): for media questions the host must confirm the
  // media has been shown before the clock can start — protects playback time
  const q = turn.questionId ? await db.question.findUnique({ where: { id: turn.questionId } }) : null
  const hasMedia = q?.format === "image" || q?.format === "audio" || q?.format === "video" || q?.format === "mixed"
  const timerStart = rules.effective.timerStart ?? "on_publish"
  if (hasMedia && !turn.mediaReady && (timerStart === "after_media" || timerStart === "host_manual")) {
    throw new DomainError(
      "MEDIA_NOT_READY",
      "Mark the media as shown first; then start the timer.",
      409
    )
  }
  const direct = attemptSecondsFor(rules.effective as RuleValues, 0)
  const deadline = new Date(Date.now() + direct * 1000)
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "ANSWERING", answerDeadline: deadline, pausedRemainingMs: null, pausedAt: null, helpRequestedAt: null, helpRequestedSchoolId: null },
  })
  await db.normalAttempt.update({
    where: { turnId_ordinal: { turnId: turn.id, ordinal: 0 } },
    data: { deadline },
  })
  return { deadline }
}

// ------------------------------------------------ Session 2: timer controls

/** Host confirms the media has been shown (gates timer start for media). */
export async function markMediaReady(competitionId: string, ready = true) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (!["PUBLISHED", "TURN_PREP", "SELECTED", "SELECTION_OPEN", "ANSWERING"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "Media readiness applies while the turn is open.", 409)
  }
  await db.normalTurn.update({ where: { id: turn.id }, data: { mediaReady: ready } })
  return { mediaReady: ready }
}

/** Pause the running timer: freeze remaining time. */
export async function pauseTimer(competitionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "ANSWERING" || !turn.answerDeadline) {
    throw new DomainError("INVALID_STATE", "No running timer to pause.", 409)
  }
  if (turn.pausedAt) {
    throw new DomainError("ALREADY_PAUSED", "The timer is already paused.", 409)
  }
  const remainingMs = Math.max(0, turn.answerDeadline.getTime() - Date.now())
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { pausedRemainingMs: remainingMs, pausedAt: new Date() },
  })
  return { pausedAt: new Date().toISOString(), remainingMs }
}

/** Resume the paused timer: re-arm the deadline from the frozen remainder. */
export async function resumeTimer(competitionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "ANSWERING") {
    throw new DomainError("INVALID_STATE", "No answering turn to resume.", 409)
  }
  if (!turn.pausedAt || turn.pausedRemainingMs === null) {
    throw new DomainError("NOT_PAUSED", "The timer is not paused.", 409)
  }
  const deadline = new Date(Date.now() + turn.pausedRemainingMs)
  await db.normalTurn.update({
    where: { id: turn.id },
    data: {
      answerDeadline: deadline,
      pausedRemainingMs: null,
      pausedAt: null,
      helpRequestedAt: null,
      helpRequestedSchoolId: null,
    },
  })
  await db.normalAttempt.update({
    where: { turnId_ordinal: { turnId: turn.id, ordinal: turn.passOrdinal } },
    data: { deadline },
  })
  return { deadline }
}

/** Participant asks for help; pause their own active answer timer atomically. */
export async function requestHelp(competitionId: string, schoolId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "ANSWERING" || turn.activeSchoolId !== schoolId || !turn.answerDeadline) {
    throw new DomainError("NOT_ACTIVE_ANSWER", "Help is available only while your school is answering.", 409)
  }
  if (turn.pausedAt) {
    throw new DomainError("TIMER_PAUSED", "The timer is already paused. Ask the host to resume it.", 409)
  }

  const now = new Date()
  const remainingMs = Math.max(0, turn.answerDeadline.getTime() - now.getTime())
  const updated = await db.normalTurn.updateMany({
    where: {
      id: turn.id,
      state: "ANSWERING",
      activeSchoolId: schoolId,
      pausedAt: null,
      answerDeadline: { gt: now },
    },
    data: {
      pausedAt: now,
      pausedRemainingMs: remainingMs,
      helpRequestedAt: now,
      helpRequestedSchoolId: schoolId,
    },
  })
  if (updated.count !== 1) {
    throw new DomainError("HELP_UNAVAILABLE", "The answer timer ended before the request arrived.", 409)
  }
  return { pausedAt: now.toISOString(), remainingMs }
}

/** Reset the timer to the full configured duration (fresh countdown). */
export async function resetTimer(competitionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "ANSWERING" && turn.state !== "PUBLISHED") {
    throw new DomainError("INVALID_STATE", "No timer to reset.", 409)
  }
  const rules = await readRuleset(competitionId)
  // pass attempts keep their (reduced) awarded seconds; direct = FULL timer
  const direct = attemptSecondsFor(rules.effective as RuleValues, 0)
  const attempt = await db.normalAttempt.findUnique({
    where: { turnId_ordinal: { turnId: turn.id, ordinal: turn.passOrdinal } },
  })
  const seconds = turn.passOrdinal > 0 ? attempt?.secondsGiven ?? direct : direct
  const deadline = new Date(Date.now() + seconds * 1000)
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "ANSWERING", answerDeadline: deadline, pausedRemainingMs: null, pausedAt: null, helpRequestedAt: null, helpRequestedSchoolId: null },
  })
  await db.normalAttempt.updateMany({
    where: { turnId: turn.id, outcome: "answering" },
    data: { deadline },
  })
  return { deadline, seconds }
}

// ---------------------------------------------------------------- verdicts

export type Verdict = "correct" | "incorrect" | "timeout" | "void" | "pass"

export async function recordVerdict(params: {
  competitionId: string
  verdict: Verdict
  note?: string
  judgeRecommendation?: string
  voidReason?: string
}) {
  const { competitionId, verdict } = params
  const rules = await readRuleset(competitionId)
  const { turn } = await mustGetActiveTurn(competitionId)
  if (!["ANSWERING", "ADJUDICATION", "PUBLISHED", "PASS_PENDING"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "No attempt awaits a verdict.", 409)
  }
  if (params.judgeRecommendation !== undefined) {
    // judge recommendations never control flow; store on the current attempt
    await db.normalAttempt.update({
      where: { turnId_ordinal: { turnId: turn.id, ordinal: turn.passOrdinal } },
      data: { judgeRecommendation: params.judgeRecommendation },
    })
    return { recorded: "recommendation" }
  }

  const attempt = await db.normalAttempt.findUnique({
    where: { turnId_ordinal: { turnId: turn.id, ordinal: turn.passOrdinal } },
  })
  if (!attempt) throw new DomainError("NO_ATTEMPT", "Attempt missing.", 409)

  if (verdict === "void") {
    await db.normalAttempt.update({
      where: { id: attempt.id },
      data: { outcome: "void", decidedAt: new Date(), hostNote: params.note ?? params.voidReason ?? null },
    })
    await closeTurn(competitionId, turn.id, params.voidReason ?? "void")
    return { closed: true }
  }

  if (verdict === "correct") {
    // R1 F-03: a pass attempt's award is stored EXPLICITLY on the attempt
    // (pointsDelta, possibly 0 — e.g. floor(1/2) with normalCorrect 1, or the
    // "zero" model). 0 is a decided value, not a missing one — awarding
    // basePoints via a falsy-|| fallback here gave pass recipients FULL
    // points (reproduced in R0: recipient +1 instead of +0). Direct attempts
    // (ordinal 0) carry no stored award and score the rulebook's base.
    const points = attempt.ordinal === 0 ? await basePoints(competitionId) : (attempt.pointsDelta ?? 0)
    await db.normalAttempt.update({
      where: { id: attempt.id },
      data: { outcome: "correct", pointsDelta: points, decidedAt: new Date(), hostNote: params.note ?? null },
    })
    await appendFact(competitionId, attempt.schoolId, attempt.id, "award", points, "correct answer")
    await closeTurn(competitionId, turn.id)
    return { closed: true }
  }

  // incorrect / timeout / host pass -> pass or close per policy
  const triggers = rules.effective.passTriggers ?? ["host_pass"]
  const passTriggered =
    verdict === "pass"
      ? triggers.includes("host_pass")
      : verdict === "incorrect"
        ? triggers.includes("incorrect")
        : triggers.includes("timeout")

  if (verdict === "incorrect" || verdict === "timeout") {
    // Penalty MAGNITUDE: the rule field is "points to subtract on a wrong
    // answer". Math.abs guards against a stray negative entry (-1) which
    // would otherwise ADD points on a wrong answer. The ledger fact is
    // stored NEGATIVE so every scoreboard sum subtracts it (QA 2025-11-28:
    // storing +2 made a wrong answer GAIN 2 points).
    const rawPenalty =
      verdict === "incorrect"
        ? rules.effective.incorrectPenalty
        : rules.effective.timeoutPenalty
    const penalty = Math.abs(Math.floor(Number(rawPenalty ?? 0) || 0))
    if (penalty !== 0) {
      await appendFact(competitionId, attempt.schoolId, attempt.id, "penalty", -penalty, verdict)
    }
  }
  const subPenalty = (key: "incorrectPenalty" | "timeoutPenalty") =>
    -Math.abs(Math.floor(Number(rules.effective[key] ?? 0) || 0))
  await db.normalAttempt.update({
    where: { id: attempt.id },
    data: {
      outcome: verdict === "pass" ? "passed" : verdict,
      pointsDelta:
        verdict === "pass" ? 0 : verdict === "incorrect" ? subPenalty("incorrectPenalty") : subPenalty("timeoutPenalty"),
      decidedAt: new Date(),
      hostNote: params.note ?? null,
    },
  })

  if (passTriggered) {
    // A timeout AUTO-PASSES to the next school in rotation; a host pass or a
    // wrong answer hands the recipient choice to the host (host steers).
    return advancePass(competitionId, turn.id, verdict === "timeout")
  }
  await closeTurn(competitionId, turn.id, verdict === "timeout" ? "timeout" : undefined)
  return { closed: true }
}

async function basePoints(competitionId: string): Promise<number> {
  // Batch 16: points live ONLY in the rulebook — per-question overrides
  // are gone. Every question scores the rulebook's correct-answer points.
  const rules = await readRuleset(competitionId)
  return rules.effective.normalCorrect ?? 10
}

/** Passing: timeout auto-advances to the next eligible school; host passes
 *  and wrong answers wait for the host's recipient choice (per rules). */
async function advancePass(competitionId: string, turnId: string, forceAuto = false) {
  const turn = await db.normalTurn.findUnique({
    where: { id: turnId },
    include: { attempts: true },
  })
  if (!turn) throw new DomainError("NOT_FOUND", "Turn missing.", 404)
  const rules = await readRuleset(competitionId)
  const maxPasses = rules.effective.maxPasses ?? 0
  const nextOrdinal = turn.passOrdinal + 1
  if (nextOrdinal > maxPasses) {
    await closeTurn(competitionId, turnId, "passes exhausted")
    return { closed: true }
  }

  // next eligible school per configured order, excluding teams already tried
  const schools = await db.school.findMany({
    where: { competitionId, eligible: true },
    orderBy: { code: "asc" },
  })
  const tried = new Set(turn.attempts.map((a) => a.schoolId))
  const order = forceAuto ? "eligible_order" : (rules.effective.passEligibleOrder ?? "eligible_order")
  let candidate: string | null = null
  if (order === "eligible_order") {
    // round-robin from the owner's position
    const ownerIdx = schools.findIndex((s) => s.id === turn.ownerSchoolId)
    for (let i = 1; i <= schools.length; i++) {
      const s = schools[(ownerIdx + i) % schools.length]
      if (!tried.has(s.id)) { candidate = s.id; break }
    }
  } else if (order === "random") {
    const pool = schools.filter((s) => !tried.has(s.id))
    if (pool.length) candidate = pool[Math.floor(Math.random() * pool.length)].id
  }
  // "host_choice" leaves the candidate to an explicit host command; until
  // then the turn waits in PASS_PENDING
  if (!candidate) {
    if (order === "host_choice") {
      await db.normalTurn.update({ where: { id: turnId }, data: { state: "PASS_PENDING" } })
      return { pendingHostChoice: true }
    }
    await closeTurn(competitionId, turnId, "no eligible school")
    return { closed: true }
  }

  const base = await basePoints(competitionId)
  const award = passAwardFor(rules.effective as RuleValues, base, nextOrdinal)
  const deadline = new Date(Date.now() + award.seconds * 1000)
  await db.normalAttempt.create({
    data: {
      turnId,
      questionId: turn.questionId,
      ordinal: nextOrdinal,
      schoolId: candidate,
      outcome: "answering",
      // the reduced pass award — applied when the verdict lands (fixed: the
      // pass attempt used to fall back to the FULL base points on correct)
      pointsDelta: award.points,
      secondsGiven: award.seconds,
      deadline,
    },
  })
  await db.normalTurn.update({
    where: { id: turnId },
    data: {
      state: "ANSWERING", passOrdinal: nextOrdinal, activeSchoolId: candidate,
      answerDeadline: deadline, answerTriggeredAt: null,
      pausedAt: null, pausedRemainingMs: null, helpRequestedAt: null, helpRequestedSchoolId: null,
    },
  })
  return { passed: true, toSchoolId: candidate, points: award.points, seconds: award.seconds }
}

/** The active school "takes the mic" (2026-12-02): the desk's Start-answering
 *  trigger. The host's verdict buttons stay locked until this lands — the
 *  host can never judge an answer before the participant has signalled they
 *  are speaking. Reset on every pass (each new school triggers again). */
export async function triggerAnswer(competitionId: string, schoolId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (!["PUBLISHED", "ANSWERING", "ADJUDICATION"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "No question is open for answering.", 409)
  }
  if (turn.activeSchoolId !== schoolId) {
    throw new DomainError("NOT_YOUR_TURN", "It is not this school's turn.", 403)
  }
  // idempotent: re-clicking keeps the first trigger moment
  if (!turn.answerTriggeredAt) {
    await db.normalTurn.update({
      where: { id: turn.id },
      data: { answerTriggeredAt: new Date() },
    })
  }
  return { triggered: true, at: turn.answerTriggeredAt?.toISOString() ?? new Date().toISOString() }
}

/** Host explicitly picks the pass recipient (host_choice order). */
export async function hostChoosePassRecipient(competitionId: string, schoolId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "PASS_PENDING") {
    throw new DomainError("INVALID_STATE", "No pending pass choice.", 409)
  }
  const tried = new Set(turn.attempts.map((a) => a.schoolId))
  if (tried.has(schoolId)) {
    throw new DomainError("ALREADY_TRIED", "That school already attempted this question.", 409)
  }
  const rules = await readRuleset(competitionId)
  const nextOrdinal = turn.passOrdinal + 1
  const base = await basePoints(competitionId)
  const award = passAwardFor(rules.effective as RuleValues, base, nextOrdinal)
  const deadline = new Date(Date.now() + award.seconds * 1000)
  await db.normalAttempt.create({
    data: {
      turnId: turn.id,
      questionId: turn.questionId,
      ordinal: nextOrdinal,
      schoolId,
      outcome: "answering",
      // the reduced pass award — applied when the verdict lands
      pointsDelta: award.points,
      secondsGiven: award.seconds,
      deadline,
    },
  })
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "ANSWERING", passOrdinal: nextOrdinal, activeSchoolId: schoolId, answerDeadline: deadline, answerTriggeredAt: null },
  })
  return { passed: true, points: award.points, seconds: award.seconds }
}

async function closeTurn(competitionId: string, turnId: string, reason?: string) {
  await db.normalTurn.update({
    where: { id: turnId },
    data: {
      state: "CLOSED", closedAt: new Date(), answerDeadline: null, voidReason: reason ?? null,
      pausedAt: null, pausedRemainingMs: null, helpRequestedAt: null, helpRequestedSchoolId: null,
    },
  })
}

/** Host ends the pass chain without another attempt: close + reveal
 * (Session 3, copied from the reference app's "End passing & reveal").
 * Voids any in-flight answering attempt and jumps straight to REVEALED. */
export async function endPassingAndReveal(competitionId: string) {
  const { turn } = await mustGetActiveTurn(competitionId)
  if (!["ANSWERING", "PASS_PENDING", "ADJUDICATION", "PUBLISHED"].includes(turn.state)) {
    throw new DomainError("INVALID_STATE", "No open question to end.", 409)
  }
  // mark any in-flight attempt as void (no points, history preserved)
  const active = turn.attempts.find((a) => a.outcome === "answering")
  if (active) {
    await db.normalAttempt.update({
      where: { id: active.id },
      data: { outcome: "void", deadline: null },
    })
  }
  await db.normalTurn.update({
    where: { id: turn.id },
    data: {
      state: "REVEALED",
      closedAt: new Date(),
      revealedAt: new Date(),
      answerDeadline: null,
      pausedRemainingMs: null,
      pausedAt: null,
      helpRequestedAt: null,
      helpRequestedSchoolId: null,
      voidReason: "passing ended by host",
    },
  })
  return { revealed: true, turnId: turn.id }
}

/** Reveal after closure; never before all passing opportunities end. */
export async function revealAnswer(competitionId: string) {
  const mod = await mustGetModule(competitionId)
  const turn = await db.normalTurn.findFirst({
    where: { moduleId: mod.id, state: "CLOSED" },
    orderBy: { turnIndex: "desc" },
  })
  if (!turn) throw new DomainError("NOT_FOUND", "No closed turn to reveal.", 404)
  await db.normalTurn.update({
    where: { id: turn.id },
    data: { state: "REVEALED", revealedAt: new Date() },
  })
  return { turnId: turn.id }
}

/** Host timer adjustment only when rules allow in-flight adjustment. */
export async function adjustTimer(competitionId: string, deltaSeconds: number) {
  const rules = await readRuleset(competitionId)
  if (!rules.effective.inFlightTimerAdjustment) {
    throw new DomainError("NOT_ALLOWED", "In-flight timer adjustment is not enabled by the rules.", 403)
  }
  const { turn } = await mustGetActiveTurn(competitionId)
  if (turn.state !== "ANSWERING" || !turn.answerDeadline) {
    throw new DomainError("INVALID_STATE", "No running timer.", 409)
  }
  const min = (rules.effective.minimumTimerSeconds ?? 5) * 1000
  const next = new Date(Math.max(Date.now() + min, turn.answerDeadline.getTime() + deltaSeconds * 1000))
  await db.normalTurn.update({ where: { id: turn.id }, data: { answerDeadline: next } })
  await db.normalAttempt.update({
    where: { turnId_ordinal: { turnId: turn.id, ordinal: turn.passOrdinal } },
    data: { deadline: next },
  })
  return { deadline: next }
}

/** Timeout sweep: called by the host cockpit poll; closes expired attempts.
 * Only while the NORMAL module is the live one — a paused/finished module
 * (e.g. Rapid Fire is the active round) must never be swept mid-flight. */
export async function sweepTimeouts(competitionId: string) {
  const mod = await mustGetModule(competitionId)
  if (mod.state !== "active") return { swept: 0 }
  const now = new Date()
  const expired = await db.normalTurn.findMany({
    where: {
      moduleId: mod.id,
      state: "ANSWERING",
      answerDeadline: { lt: now },
      pausedAt: null, // Session 2: a paused timer is frozen, never swept
    },
  })
  const results: string[] = []
  for (const t of expired) {
    await recordVerdict({ competitionId, verdict: "timeout" })
    results.push(t.id)
  }
  return { swept: results.length }
}

async function appendFact(
  competitionId: string,
  schoolId: string,
  attemptId: string,
  kind: "award" | "penalty" | "pass_transfer" | "correction_reversal" | "correction_replacement",
  points: number,
  reason: string
) {
  await db.scoreFact.create({
    data: { competitionId, schoolId, attemptId, kind, points, reason },
  })
}

// ---------------------------------------------------------------- snapshot

export interface NormalSnapshot {
  moduleId: string
  moduleState: string
  turn: null | {
    id: string
    state: TurnState
    turnIndex: number
    roundId: string | null
    ownerSchoolId: string | null
    activeSchoolId: string | null
    questionId: string | null
    tileNumber: number | null
    passOrdinal: number
    answerDeadline: string | null
    selectionDeadline: string | null
    // Session 2: timer pause state + media gate for cockpit controls
    pausedAt: string | null
    pausedRemainingMs: number | null
    helpRequest: null | { requestedAt: string; schoolId?: string; schoolName?: string }
    mediaReady: boolean
    // 2026-12-02: the active school's mic trigger — the host's verdict
    // buttons unlock only once this is set
    answerTriggeredAt: string | null
    attempts: {
      ordinal: number
      schoolId: string
      outcome: string
      pointsDelta: number
      secondsGiven: number
      judgeRecommendation: string | null
    }[]
  }
  questionPublic: null | {
    // NEVER includes the answer; the answer rides only in revealedAnswer
    key: string | null // stable question identity for projector framing (P2)
    prompt: string
    promptNp: string | null
    format: string
    points: number
    category: string | null
    media: { url: string; kind: string; caption: string | null }[]
  }
  // Demo-faithful reveal (2026-12-01): the moment the turn is REVEALED the
  // answer publishes to the PUBLIC snapshot so the whole hall reads it from
  // the big screen (gold answer + optional explanation), exactly like the
  // original /demo/classic scene 10. Gated HARD on the REVEALED state —
  // before reveal this stays null and questionPublic still never carries it.
  revealedAnswer: null | { answer: string; answerNp: string | null; explanation: string | null }
  questionPrivate: null | { answer: string; answerNp: string | null; explanation: string | null; alternatives: string[] }
  // current round info for the public display (question type host selected)
  round: null | { id: string; title: string; titleNp: string | null; type: string }
  // ROUND FLOW (Batch 15): the round-by-round progression view — every
  // round with its own asked/target progress, the current round and the
  // all-rounds-complete flag that hands the flow to the next section.
  // Batch 16 adds `desc` so the cockpit's round cards carry the short
  // description set in the Question Bank bookshelf.
  rounds: {
    id: string; title: string; titleNp: string | null; desc: string | null
    ord: number; enabled: boolean
    assigned: number; asked: number; target: number; complete: boolean
  }[]
  currentRoundId: string | null
  currentRoundIndex: number // 1-based among enabled rounds; 0 = none
  totalRounds: number
  roundsComplete: boolean
  // 2026-12-02: "rounds" (round-by-round flow) or "allinone" (one straight
  // set over the whole bank) — the bank tab sets it, the cockpit obeys it
  playMode: "rounds" | "allinone"
  // bank arithmetic: published NORMAL questions and how many remain unused
  bankRemaining: number
  bankPublished: number
  // staff-only: every question already asked (ids) — pickers render them faded
  usedQuestionIds: string[]
  askedCount: number
  questionLimit: number | null
  // the school that would own the NEXT turn (rotation) — host just clicks
  nextSchoolId: string | null
  scoreboard: { schoolId: string; code: string; name: string; total: number }[]
  serverNow: string
  rulesDemo: boolean
}

export async function normalSnapshot(
  competitionId: string,
  viewer: { isStaffView: boolean; schoolId: string | null }
): Promise<NormalSnapshot> {
  const mod = await mustGetModule(competitionId)
  const rules = await readRuleset(competitionId)
  // Mode isolation: surface a live turn/question only while the NORMAL
  // module is actually engaged. An OPEN turn (not yet REVEALED) shows while
  // the module is active OR paused (paused = the host suspended the event
  // mid-question — the in-flight question must stay visible). The fallback
  // to the latest REVEALED turn ("answer stays on screen after reveal")
  // applies ONLY while the module is the ACTIVE one — a module parked as
  // "paused" because the Rapid round took over must show NOTHING (this was
  // the "previous round's question still shows" leak).
  const moduleEngaged = mod.state === "active" || mod.state === "paused"
  const turn = moduleEngaged
    ? await db.normalTurn.findFirst({
        where: { moduleId: mod.id, state: { notIn: ["REVEALED"] } },
        orderBy: { turnIndex: "desc" },
        include: { attempts: true },
      })
    : null
  const latest =
    (turn ??
      (mod.state === "active"
        ? await db.normalTurn.findFirst({
            where: { moduleId: mod.id },
            orderBy: { turnIndex: "desc" },
            include: { attempts: true },
          })
        : null)) ?? null

  let questionPublic: NormalSnapshot["questionPublic"] = null
  let questionPrivate: NormalSnapshot["questionPrivate"] = null
  let revealedAnswer: NormalSnapshot["revealedAnswer"] = null
  if (latest?.questionId && ["PUBLISHED", "ANSWERING", "ADJUDICATION", "PASS_PENDING", "CLOSED", "REVEALED"].includes(latest.state)) {
    const q = await db.question.findUnique({
      where: { id: latest.questionId },
      include: { media: { include: { media: true } }, categoryRef: true },
    })
    if (q) {
      questionPublic = {
        prompt: q.prompt,
        promptNp: q.promptNp,
        format: q.format,
        points: q.points,
        category: q.categoryRef?.name ?? q.category ?? null,
        media: q.media.map((m) => ({
          url: `/api/media/${m.mediaId}`,
          kind: m.media.kind,
          caption: m.caption,
        })),
        // stable identity for projector transition framing (P2); opaque id
        key: latest.questionId,
      }
      // private answer only for staff, and only through this field
      if (viewer.isStaffView) {
        const meta = safeJson(q.meta) as { alternatives?: string[] }
        questionPrivate = {
          answer: q.answer,
          answerNp: q.answerNp,
          explanation: q.explanation,
          alternatives: meta.alternatives ?? [],
        }
      }
      // public reveal: the answer publishes ONLY once the turn is REVEALED
      if (latest.state === "REVEALED") {
        revealedAnswer = {
          answer: q.answer,
          answerNp: q.answerNp,
          explanation: q.explanation,
        }
      }
    }
  }

  // scoreboard from the append-only ledger
  const schools = await db.school.findMany({
    where: { competitionId },
    orderBy: { code: "asc" },
  })
  const facts = await db.scoreFact.findMany({ where: { competitionId } })
  const totals = new Map<string, number>()
  for (const f of facts) {
    totals.set(f.schoolId, (totals.get(f.schoolId) ?? 0) + f.points)
  }

  // round info for the current turn (public display shows the type)
  const roundRow = latest?.roundId
    ? await db.roundConfig.findUnique({ where: { id: latest.roundId } })
    : null

  // the round-by-round flow view (Batch 15)
  const flow = await roundFlow(competitionId, mod)

  // asked-question tracking (ids stored on turns — never repeat)
  const usedTurns = await db.normalTurn.findMany({
    where: { moduleId: mod.id, questionId: { not: null } },
    select: { questionId: true, ownerSchoolId: true },
  })
  const usedQuestionIds = usedTurns.map((t) => t.questionId as string)
  // bank arithmetic (2026-12-02): how many published NORMAL questions exist
  // and how many are still unused — drives the all-in-one completion state
  // and the "bank exhausted" handover to the Rapid section.
  const bankPublished = await db.question.count({
    where: { moduleId: mod.id, status: "published" },
  })
  const uniqueUsed = new Set(usedQuestionIds)
  const bankRemaining = Math.max(0, bankPublished - uniqueUsed.size)
  const cfg = safeJson(mod.config) as { questionLimit?: number | null }
  const questionLimit = typeof cfg.questionLimit === "number" ? cfg.questionLimit : null

  // next school in rotation (eligible only)
  const eligible = schools.filter((s) => s.eligible)
  let nextSchoolId: string | null = eligible[0]?.id ?? null
  if (latest?.ownerSchoolId && eligible.length > 0) {
    const idx = eligible.findIndex((s) => s.id === latest.ownerSchoolId)
    if (idx >= 0) nextSchoolId = eligible[(idx + 1) % eligible.length].id
  }

  return {
    moduleId: mod.id,
    moduleState: mod.state,
    turn: latest
      ? {
          id: latest.id,
          state: latest.state as TurnState,
          turnIndex: latest.turnIndex,
          roundId: latest.roundId,
          ownerSchoolId: latest.ownerSchoolId,
          activeSchoolId: latest.activeSchoolId,
          questionId: latest.questionId,
          tileNumber: latest.tileNumber,
          passOrdinal: latest.passOrdinal,
          answerDeadline: latest.answerDeadline?.toISOString() ?? null,
          selectionDeadline: latest.selectionDeadline?.toISOString() ?? null,
          pausedAt: latest.pausedAt?.toISOString() ?? null,
          pausedRemainingMs: latest.pausedRemainingMs,
          helpRequest: latest.helpRequestedAt && latest.state === "ANSWERING"
            ? viewer.isStaffView
              ? {
                  requestedAt: latest.helpRequestedAt.toISOString(),
                  schoolId: latest.helpRequestedSchoolId ?? undefined,
                  schoolName: schools.find((s) => s.id === latest.helpRequestedSchoolId)?.name,
                }
              : viewer.schoolId && viewer.schoolId === latest.helpRequestedSchoolId
                ? { requestedAt: latest.helpRequestedAt.toISOString() }
                : null
            : null,
          mediaReady: latest.mediaReady,
          answerTriggeredAt: latest.answerTriggeredAt?.toISOString() ?? null,
          attempts: latest.attempts.map((a) => ({
            ordinal: a.ordinal,
            schoolId: a.schoolId,
            outcome: a.outcome,
            pointsDelta: a.pointsDelta,
            secondsGiven: a.secondsGiven,
            judgeRecommendation: a.judgeRecommendation,
          })),
        }
      : null,
    questionPublic,
    questionPrivate,
    revealedAnswer,
    round: roundRow
      ? { id: roundRow.id, title: roundRow.title, titleNp: roundRow.titleNp, type: roundRow.type }
      : null,
    rounds: flow.rounds.map((v) => ({
      id: v.id,
      title: v.title,
      titleNp: v.titleNp,
      desc: v.desc,
      ord: v.ord,
      enabled: v.enabled,
      assigned: v.assigned,
      asked: v.asked,
      target: v.target,
      complete: v.complete,
    })),
    currentRoundId: flow.currentRoundId,
    currentRoundIndex: flow.currentRoundIndex,
    totalRounds: flow.enabledCount,
    roundsComplete: flow.roundsComplete,
    playMode: flow.playMode,
    bankRemaining,
    bankPublished,
    usedQuestionIds: viewer.isStaffView ? usedQuestionIds : [],
    askedCount: usedQuestionIds.length,
    questionLimit,
    nextSchoolId,
    scoreboard: schools.map((s) => ({
      schoolId: s.id,
      code: s.code,
      name: s.name,
      total: totals.get(s.id) ?? 0,
    })),
    serverNow: new Date().toISOString(),
    rulesDemo: rules.isDemoPolicy,
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
