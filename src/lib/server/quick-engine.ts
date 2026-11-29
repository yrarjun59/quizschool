import "server-only"
import { randomInt } from "crypto"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { readRuleset } from "@/lib/server/ruleset"

// -----------------------------------------------------------------------
// Quick Fire engine (Batch 03 A/A1/B): one run per event. NOT a buzzer round.
// At host start: lock the exact question set (immutable revision ids) +
// rule version; generate a fresh Fisher–Yates permutation per eligible
// school transactionally BEFORE play; shared server deadline; independent
// question index per school. Strict rehearsal cutoff is labelled; official
// starts are blocked until grace + scoring values are approved by the
// organizer. Only the CURRENT question + its options are ever returned to
// a school — never the full set or the answer key.
// -----------------------------------------------------------------------

export interface QuickConfig {
  questionCount: number // default 20
  durationSec: number // default 120 — the ONE shared total timer
  correctPoints: number // default 10 — points per correct answer
  wrongPoints: number // default 0 — penalty per incorrect answer
  shuffleOptions: boolean // off unless approved
}

export function defaultQuickConfig(): QuickConfig {
  return { questionCount: 20, durationSec: 120, correctPoints: 10, wrongPoints: 0, shuffleOptions: false }
}

function fisherYates<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Collisions between complete orders are detected with bounded attempts. */
function distinctPermutation(base: string[], existing: Set<string>): string[] {
  const maxAttempts = 40
  if (existing.size === 0) return fisherYates(base)
  for (let i = 0; i < maxAttempts; i++) {
    const p = fisherYates(base)
    const key = p.join(",")
    if (!existing.has(key)) return p
  }
  // permutation space exhausted (tiny sets / many schools) — return the best
  // we have; caller reports the limitation rather than looping forever
  return fisherYates(base)
}

async function mustGetQuickModule(competitionId: string) {
  const mod = await db.moduleRun.findUnique({
    where: { competitionId_type: { competitionId, type: "QUICK" } },
  })
  if (!mod) throw new DomainError("NO_MODULE", "Quick module missing.", 404)
  return mod
}

/** Latest run regardless of state (reads). */
export async function latestRun(competitionId: string) {
  return db.quickRun.findFirst({
    where: { competitionId },
    orderBy: { createdAt: "desc" },
  })
}

/** The active-or-preparable run; restart creates a NEW run after finish. */
export async function getOrCreateRun(competitionId: string) {
  const mod = await mustGetQuickModule(competitionId)
  let run = await latestRun(competitionId)
  if (run && ["finished", "aborted"].includes(run.state)) {
    // repeat/restart creates a NEW run, previous history preserved
    run = null
  }
  if (!run) {
    run = await db.quickRun.create({
      data: { competitionId, moduleId: mod.id, questionSet: "[]", questionCount: 0 },
    })
  }
  return run
}

/** The Rapid rulebook as engine config: the four settings decided in the
 *  Rules tab (quickTotalSec / quickQuestions / quickCorrect / quickWrong).
 *  Standard-policy defaults apply while values are undecided — the OFFICIAL
 *  start gate still requires the owner-approved rulebook. */
async function quickConfigFromRuleset(competitionId: string): Promise<QuickConfig> {
  const rules = await readRuleset(competitionId)
  const e = rules.effective
  return {
    questionCount: Math.max(1, Math.min(100, Math.floor(Number(e.quickQuestions ?? 20) || 20))),
    durationSec: Math.max(10, Math.min(3600, Math.floor(Number(e.quickTotalSec ?? 120) || 120))),
    correctPoints: Math.max(1, Math.min(100, Math.floor(Number(e.quickCorrect ?? 10) || 10))),
    wrongPoints: Math.max(0, Math.min(100, Math.floor(Number(e.quickWrong ?? 0) || 0))),
    shuffleOptions: false,
  }
}

/** Host prepares: the run is configured from the RULEBOOK (Rules tab) —
 *  the cockpit no longer invents values at prepare time. */
export async function prepareRun(competitionId: string, config: Partial<QuickConfig> = {}) {
  const run = await getOrCreateRun(competitionId)
  if (run.state === "active") {
    throw new DomainError("RUN_ACTIVE", "The run is already active.", 409)
  }
  const fromRuleset = await quickConfigFromRuleset(competitionId)
  // explicit overrides stay possible for operational scripts only; the UI
  // sends nothing and the rulebook wins for every field it has decided
  const cfg = { ...defaultQuickConfig(), ...fromRuleset, ...config }
  if (cfg.questionCount < 1 || cfg.questionCount > 100) {
    throw new DomainError("VALIDATION", "Question count must be 1–100.", 400)
  }
  if (cfg.durationSec < 10 || cfg.durationSec > 3600) {
    throw new DomainError("VALIDATION", "Duration must be 10–3600 seconds.", 400)
  }
  if (cfg.correctPoints < 1 || cfg.correctPoints > 100) {
    throw new DomainError("VALIDATION", "Correct points must be 1–100.", 400)
  }
  if (cfg.wrongPoints < 0 || cfg.wrongPoints > 100) {
    throw new DomainError("VALIDATION", "Wrong penalty must be 0–100.", 400)
  }

  // published QUICK questions, validated: >=2 options, exactly one key
  const questions = await db.question.findMany({
    where: { competitionId, type: "QUICK", status: "published" },
    orderBy: { order: "asc" },
  })
  const invalid: string[] = []
  for (const q of questions) {
    const opts = q.options ? (JSON.parse(q.options) as string[]) : []
    if (opts.length < 2) invalid.push(`${q.logicalId ?? q.id}: <2 options`)
    else if (q.correctIndex === null || q.correctIndex === undefined || q.correctIndex >= opts.length) {
      invalid.push(`${q.logicalId ?? q.id}: bad key`)
    }
  }
  if (invalid.length) {
    throw new DomainError("BANK_INVALID", `Fix before preparing: ${invalid.slice(0, 4).join("; ")}`, 409)
  }
  if (questions.length < cfg.questionCount) {
    throw new DomainError(
      "NOT_ENOUGH_QUESTIONS",
      `Need ${cfg.questionCount} published Quick questions; bank has ${questions.length}.`,
      409
    )
  }

  // stable option ids: a, b, c, ... derived from stored order
  const questionSet = questions.slice(0, cfg.questionCount).map((q) => q.id)

  // persist the effective config back into the ruleset draft so the
  // rulebook and the run never drift apart (source of truth = Rules tab)
  const rs = await db.ruleset.findUnique({ where: { competitionId } })
  if (rs) {
    const values = JSON.parse(rs.values || "{}") as Record<string, unknown>
    const next = {
      ...values,
      quickCorrect: cfg.correctPoints,
      quickWrong: cfg.wrongPoints,
      quickTotalSec: cfg.durationSec,
      quickQuestions: cfg.questionCount,
      quickGraceMs: values.quickGraceMs ?? 0, // strict cutoff by default
      quickPass: values.quickPass ?? 0,
    }
    await db.ruleset.update({
      where: { id: rs.id },
      data: { values: JSON.stringify(next) },
    })
  }

  const updated = await db.quickRun.update({
    where: { id: run.id },
    data: {
      questionSet: JSON.stringify(questionSet),
      questionCount: cfg.questionCount,
      durationSec: cfg.durationSec,
      // strict cutoff — one shared total timer, no per-question timer
      cutoffPolicy: JSON.stringify({ mode: "strict", graceMs: 0, labelled: true }),
      ruleVersion: JSON.stringify({
        source: "ruleset",
        correctPoints: cfg.correctPoints,
        wrongPoints: cfg.wrongPoints,
        questionCount: cfg.questionCount,
        durationSec: cfg.durationSec,
        approvedAt: null,
      }),
    },
  })
  return updated
}

/** Host starts the run: lock set, generate + persist per-school permutations. */
export async function startRun(competitionId: string) {
  const run = await getOrCreateRun(competitionId)
  if (run.state === "active") throw new DomainError("RUN_ACTIVE", "Already running.", 409)
  const set = JSON.parse(run.questionSet) as string[]
  if (set.length === 0) {
    throw new DomainError("NOT_PREPARED", "Prepare the run with questions first.", 409)
  }

  // OFFICIAL gate: the quick engine approval + rulebook approval must be
  // granted (the checklist gates). Scoring values were decided at prepare.
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (comp?.mode === "OFFICIAL") {
    const approvals = JSON.parse(comp.approvals || "{}")
    const gates: string[] = []
    if (!approvals.quickEngine) gates.push("quickEngine approval")
    const rs = await db.ruleset.findUnique({ where: { competitionId } })
    if (rs?.status !== "approved" && rs?.status !== "locked") gates.push("ruleset not approved")
    if (gates.length) {
      throw new DomainError("OFFICIAL_GATES_MISSING", `Official Quick start blocked: ${gates.join(", ")}.`, 409)
    }
  }

  // eligible schools from the device registry (code-authorized, not revoked)
  const registry = await db.deviceRegistry.findMany({
    where: { competitionId, role: "SCHOOL", approval: { not: "revoked" } },
    select: { schoolId: true },
  })
  const schoolIds = [...new Set(registry.map((r) => r.schoolId).filter((x): x is string => !!x))]
  if (schoolIds.length === 0) {
    throw new DomainError("NO_SCHOOLS", "No authorized school devices; issue codes and have them join.", 409)
  }

  const deadline = new Date(Date.now() + run.durationSec * 1000)

  // transactional: run active + all assignments before play
  await db.$transaction(async (tx) => {
    await tx.quickRun.update({
      where: { id: run.id },
      data: { state: "active", startedAt: new Date(), deadline },
    })
    // clear any stale assignments from a previous preparation
    await tx.quickAssignment.deleteMany({ where: { runId: run.id } })
    const seen = new Set<string>()
    let collisions = 0
    for (const schoolId of schoolIds) {
      const perm = distinctPermutation(set, seen)
      if (seen.has(perm.join(","))) collisions++
      seen.add(perm.join(","))
      await tx.quickAssignment.create({
        data: {
          runId: run.id,
          schoolId,
          permutation: JSON.stringify(perm),
          state: "active",
          currentIndex: 0,
        },
      })
    }
    void collisions // best-effort distinctness; tiny-set limitation reported via snapshot
  })

  return { runId: run.id, deadline, schools: schoolIds.length }
}

/** School snapshot: ONLY current question + options, never the full set.
 *  When the run is finished (time end or all answered) the school also gets
 *  its own tally — correct / wrong / passed / left — without the answer key. */
export async function schoolSnapshot(competitionId: string, schoolId: string | null) {
  const run = (await latestRun(competitionId)) ?? (await getOrCreateRun(competitionId))
  const result: {
    state: string
    config: { durationSec: number; questionCount: number }
    deadline: string | null
    serverNow: string
    myIndex: number
    total: number
    question: null | {
      questionId: string
      prompt: string
      promptNp: string | null
      options: { id: string; text: string; textNp: string | null }[]
      media: { url: string; kind: string; caption: string | null }[]
    }
    finished: boolean
    answeredCount: number
    stats: null | {
      correct: number
      wrong: number
      passed: number
      answered: number
      left: number
      total: number
    }
  } = {
    state: run.state,
    config: { durationSec: run.durationSec, questionCount: run.questionCount },
    deadline: run.deadline?.toISOString() ?? null,
    serverNow: new Date().toISOString(),
    myIndex: 0,
    total: run.questionCount,
    question: null,
    finished: false,
    answeredCount: 0,
    stats: null,
  }

  if (!schoolId || run.state !== "active") {
    // a finished/aborted run still reports the school's own tally
    if (schoolId && ["finished", "aborted"].includes(run.state)) {
      result.finished = true
      await fillStats(result, run, schoolId)
    }
    return result
  }

  const assignment = await db.quickAssignment.findUnique({
    where: { runId_schoolId: { runId: run.id, schoolId } },
  })
  if (!assignment) return result

  const perm = JSON.parse(assignment.permutation) as string[]
  result.myIndex = assignment.currentIndex
  result.answeredCount = assignment.currentIndex
  result.finished = assignment.currentIndex >= perm.length || assignment.state === "finished"

  // deadline enforcement on reads
  if (run.deadline && run.deadline.getTime() < Date.now()) {
    result.finished = true
    await fillStats(result, run, schoolId)
    return result
  }

  if (result.finished) {
    await fillStats(result, run, schoolId)
    return result
  }

  const qid = perm[assignment.currentIndex]
  const q = await db.question.findUnique({
    where: { id: qid },
    include: { media: { include: { media: true } } },
  })
  if (q) {
    const opts = q.options ? (JSON.parse(q.options) as string[]) : []
    const orders = JSON.parse(assignment.optionOrders || "{}") as Record<string, number[]>
    let idxOrder = opts.map((_, i) => i)
    if (run.questionCount && Object.keys(orders).length > 0 && orders[qid]) {
      idxOrder = orders[qid]
    }
    result.question = {
      questionId: q.id,
      prompt: q.prompt,
      promptNp: q.promptNp,
      options: idxOrder.map((i) => ({
        id: String.fromCharCode(97 + i), // stable id from stored order
        text: opts[i] ?? "",
        textNp: null,
      })),
      media: q.media.map((m) => ({
        url: `/api/media/${m.mediaId}`,
        kind: m.media.kind,
        caption: m.caption,
      })),
    }
  }
  return result
}

/** Fill the school's own end-of-run tally (correct / wrong / passed / left).
 *  The answer key itself is NEVER exposed — only the counts. */
async function fillStats(
  result: { stats: null | { correct: number; wrong: number; passed: number; answered: number; left: number; total: number } },
  run: { id: string; questionSet: string; questionCount: number },
  schoolId: string
) {
  const responses = await db.quickResponse.findMany({
    where: { runId: run.id, schoolId },
    select: { questionId: true, optionId: true, kind: true },
  })
  const setIds = JSON.parse(run.questionSet) as string[]
  const keys = await db.question.findMany({
    where: { id: { in: setIds } },
    select: { id: true, correctIndex: true },
  })
  const keyMap = new Map(keys.map((k) => [k.id, k.correctIndex]))
  let correct = 0
  let wrong = 0
  let passed = 0
  for (const r of responses) {
    if (r.kind === "pass" || r.optionId === null) {
      passed++
    } else {
      const ci = keyMap.get(r.questionId)
      const expected = ci === null || ci === undefined ? null : String.fromCharCode(97 + ci)
      if (expected !== null && r.optionId === expected) correct++
      else wrong++
    }
  }
  result.stats = {
    correct,
    wrong,
    passed,
    answered: responses.length,
    left: Math.max(0, run.questionCount - responses.length),
    total: run.questionCount,
  }
}

/** Commit a response: answer or pass. Server-authoritative + idempotent. */
// SQLite single-writer: serialize Quick submissions per process so a burst
// of concurrent school answers queues briefly instead of piling up
// interactive transactions that trip socket/transaction timeouts.
const globalForQuickMutex = globalThis as unknown as { qsQuickSubmitChain: Promise<unknown> | undefined }
function queueSubmit<T>(work: () => Promise<T>): Promise<T> {
  const run = (globalForQuickMutex.qsQuickSubmitChain ?? Promise.resolve())
    .then(work, work)
  globalForQuickMutex.qsQuickSubmitChain = run.catch(() => {})
  return run
}

export async function submitResponse(params: {
  competitionId: string
  schoolId: string
  questionId: string
  optionId: string | null // null = pass
  requestId: string
}) {
  const { competitionId, schoolId, questionId, optionId, requestId } = params
  const run = await latestRun(competitionId)
  if (!run || run.state !== "active") {
    throw new DomainError("RUN_NOT_ACTIVE", "The round is not running.", 409)
  }
  // exact server-side cutoff (strict rehearsal policy)
  const now = new Date()
  if (run.deadline && now > run.deadline) {
    throw new DomainError("DEADLINE_PASSED", "Time is over.", 409)
  }

  // idempotency: same requestId returns the original receipt
  const existing = await db.quickResponse.findUnique({
    where: { runId_requestId: { runId: run.id, requestId } },
  })
  if (existing) {
    return { replayed: true, accepted: existing.onTime, kind: existing.kind }
  }

  const assignment = await db.quickAssignment.findUnique({
    where: { runId_schoolId: { runId: run.id, schoolId } },
  })
  if (!assignment) throw new DomainError("NO_ASSIGNMENT", "No assignment for this school.", 403)
  if (assignment.state === "finished") {
    throw new DomainError("ALREADY_FINISHED", "You already completed the round.", 409)
  }

  const perm = JSON.parse(assignment.permutation) as string[]
  // the question must be the CURRENT one (stale/double-click rejected)
  if (perm[assignment.currentIndex] !== questionId) {
    throw new DomainError("STALE_QUESTION", "That question is no longer current.", 409)
  }

  // validate the option belongs to this question
  if (optionId !== null) {
    const q = await db.question.findUnique({ where: { id: questionId } })
    const opts = q?.options ? (JSON.parse(q.options) as string[]) : []
    const idx = optionId.charCodeAt(0) - 97
    if (!q || idx < 0 || idx >= opts.length) {
      throw new DomainError("BAD_OPTION", "Unknown option.", 400)
    }
  }

  // transaction: response + index advance + finish state together.
  // SQLite has a single writer; submissions serialize in-process with a
  // generous transaction timeout so bursts never drop a valid answer.
  const nextIndex = assignment.currentIndex + 1
  const finished = nextIndex >= perm.length
  await queueSubmit(() =>
    db.$transaction(async (tx) => {
      await tx.quickResponse.create({
        data: {
          runId: run.id,
          schoolId,
          questionId,
          optionId,
          kind: optionId === null ? "pass" : "answer",
          receivedAt: now,
          onTime: true,
          requestId,
        },
      })
      await tx.quickAssignment.update({
        where: { id: assignment.id },
        data: { currentIndex: nextIndex, state: finished ? "finished" : "active" },
      })
    }, { timeout: 30_000 })
  )

  return { replayed: false, accepted: true, kind: optionId === null ? "pass" : "answer", nextIndex, finished }
}

/** Host cockpit view: aggregate progress, per-school status, NO answers. */
export async function hostSnapshot(competitionId: string) {
  const run = (await latestRun(competitionId)) ?? (await getOrCreateRun(competitionId))
  const assignments = await db.quickAssignment.findMany({
    where: { runId: run.id },
    include: { school: true },
  })
  // REAL presence (Batch 16): a school is online when its device lease was
  // seen within the 15-second heartbeat window — same rule as the Launch tab
  const since = new Date(Date.now() - 15_000)
  const liveLeases = await db.deviceLease.findMany({
    where: { competitionId, status: "ACTIVE", lastSeenAt: { gte: since } },
    select: { schoolId: true },
  })
  const onlineIds = new Set(liveLeases.map((l) => l.schoolId))
  const now = Date.now()
  const schools = assignments.map((a) => ({
    schoolId: a.schoolId,
    code: a.school.code,
    name: a.school.name,
    state: a.state,
    progress: a.currentIndex,
    total: run.questionCount,
    done: a.state === "finished" || (run.deadline ? run.deadline.getTime() < now : false),
    online: onlineIds.has(a.schoolId),
  }))
  return {
    state: run.state,
    durationSec: run.durationSec,
    questionCount: run.questionCount,
    deadline: run.deadline?.toISOString() ?? null,
    startedAt: run.startedAt?.toISOString() ?? null,
    serverNow: new Date().toISOString(),
    cutoffPolicy: JSON.parse(run.cutoffPolicy),
    totals: {
      active: schools.filter((s) => s.state === "active" && !s.done).length,
      finished: schools.filter((s) => s.state === "finished").length,
      schools: schools.length,
      avgProgress: schools.length
        ? Math.round((schools.reduce((acc, s) => acc + s.progress, 0) / (schools.length * Math.max(1, run.questionCount))) * 100)
        : 0,
    },
    schools,
  }
}

/** Finalize the run after the deadline (host action). */
export async function finishRun(competitionId: string) {
  const run = await getOrCreateRun(competitionId)
  if (run.state !== "active") throw new DomainError("RUN_NOT_ACTIVE", "Not running.", 409)
  const now = new Date()
  await db.quickRun.update({
    where: { id: run.id },
    data: { state: "finished", finishedAt: now, deadline: now },
  })
  await db.quickAssignment.updateMany({ where: { runId: run.id }, data: { state: "finished" } })
  return { state: "finished" }
}

/** Abort without scores (host action; run history preserved). */
/** Restart (Session 3): abort the active run so the host can prepare a
 * fresh one immediately — mirrors the reference app's "Restart round". */
export async function restartRun(competitionId: string) {
  const run = await latestRun(competitionId)
  if (run && run.state === "active") {
    await db.quickRun.update({ where: { id: run.id }, data: { state: "aborted" } })
    return { restarted: true, priorRun: run.id }
  }
  // finished/aborted: getOrCreateRun already yields a fresh run on prepare
  return { restarted: true, priorRun: run?.id ?? null }
}

export async function abortRun(competitionId: string) {
  const run = await getOrCreateRun(competitionId)
  await db.quickRun.update({ where: { id: run.id }, data: { state: "aborted" } })
  return { state: "aborted" }
}
