import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// Participant statistics (Session 2): per-school and per-question numbers
// computed from the append-only ScoreFact ledger + attempts + quick
// responses. Read-only; every figure is derived, nothing is stored.
//
// Visible roles: staff (host/owner/judge) see every school; a SCHOOL sees
// its own rows plus the public aggregate (enforced by the route, not here).
// -----------------------------------------------------------------------

export interface SchoolStat {
  schoolId: string
  code: string
  name: string
  // normal module
  attempts: number
  correct: number
  incorrect: number
  passed: number
  timeouts: number
  accuracyPct: number | null // null = no decided attempts
  avgAnswerSeconds: number | null // mean secondsGiven of decided attempts
  // quick module
  quickAnswers: number
  quickCorrect: number
  quickAccuracyPct: number | null
  // combined
  total: number
  awards: number
  penalties: number
}

export interface StatsSnapshot {
  generatedAt: string
  competitionId: string
  totals: {
    schools: number
    questionsAsked: number // decided normal attempts
    questionsCorrect: number
    quickQuestions: number // quick responses
    quickCorrect: number
    avgAccuracyPct: number | null
  }
  schools: SchoolStat[]
  hardestQuestions: {
    questionId: string
    prompt: string
    category: string | null
    attempts: number
    correctRatePct: number
  }[]
  activityByHour: { hour: string; events: number }[]
}

export async function computeStats(competitionId: string): Promise<StatsSnapshot> {
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)

  const [schools, attempts, quickResponses, facts] = await Promise.all([
    db.school.findMany({ where: { competitionId }, orderBy: { code: "asc" } }),
    db.normalAttempt.findMany({
      where: { turn: { competitionId } },
      include: { turn: { select: { questionId: true } } },
    }),
    db.quickResponse.findMany({
      where: { run: { competitionId } },
      include: { question: { select: { correctIndex: true, options: true, prompt: true } } },
    }),
    db.scoreFact.findMany({ where: { competitionId } }),
  ])

  const schoolById = new Map(schools.map((s) => [s.id, s]))

  // ---- per-school stats
  const rows = new Map<string, SchoolStat>()
  for (const s of schools) {
    rows.set(s.id, {
      schoolId: s.id, code: s.code, name: s.name,
      attempts: 0, correct: 0, incorrect: 0, passed: 0, timeouts: 0,
      accuracyPct: null, avgAnswerSeconds: null,
      quickAnswers: 0, quickCorrect: 0, quickAccuracyPct: null,
      total: 0, awards: 0, penalties: 0,
    })
  }

  const decidedSeconds = new Map<string, number[]>()
  for (const a of attempts) {
    const row = rows.get(a.schoolId)
    if (!row) continue
    if (a.outcome === "answering") continue // in-flight
    row.attempts += 1
    if (a.outcome === "correct") row.correct += 1
    else if (a.outcome === "incorrect") row.incorrect += 1
    else if (a.outcome === "passed") row.passed += 1
    else if (a.outcome === "timeout") row.timeouts += 1
    if (a.outcome !== "void" && a.secondsGiven > 0) {
      const arr = decidedSeconds.get(a.schoolId) ?? []
      arr.push(a.secondsGiven)
      decidedSeconds.set(a.schoolId, arr)
    }
  }

  for (const r of quickResponses) {
    const row = rows.get(r.schoolId)
    if (!row) continue
    row.quickAnswers += 1
    if (r.kind === "answer" && r.question && r.optionId !== null) {
      // optionId is a stable letter (a, b, c …) derived from correctIndex —
      // compare against the key letter, never against the option TEXT
      const expected =
        r.question.correctIndex === null || r.question.correctIndex === undefined
          ? null
          : String.fromCharCode(97 + r.question.correctIndex)
      if (expected !== null && r.optionId === expected) {
        row.quickCorrect += 1
      }
    }
  }

  for (const f of facts) {
    const row = rows.get(f.schoolId)
    if (!row) continue
    row.total += f.points
    if (f.points > 0) row.awards += f.points
    else if (f.points < 0) row.penalties += f.points
  }

  for (const row of rows.values()) {
    const decided = row.correct + row.incorrect + row.timeouts
    row.accuracyPct = decided > 0 ? Math.round((row.correct / decided) * 100) : null
    const secs = decidedSeconds.get(row.schoolId)
    row.avgAnswerSeconds = secs && secs.length
      ? Math.round((secs.reduce((x, y) => x + y, 0) / secs.length) * 10) / 10
      : null
    row.quickAccuracyPct = row.quickAnswers > 0
      ? Math.round((row.quickCorrect / row.quickAnswers) * 100)
      : null
  }

  // ---- hardest questions (lowest correct rate, min 1 attempt)
  const qAgg = new Map<string, { prompt: string; category: string | null; attempts: number; correct: number }>()
  const questionIds = new Set(
    attempts.map((a) => a.turn.questionId).filter((x): x is string => !!x)
  )
  const questionRows = questionIds.size
    ? await db.question.findMany({
        where: { id: { in: [...questionIds] } },
        select: { id: true, prompt: true, category: true, categoryRef: { select: { name: true } } },
      })
    : []
  const qMeta = new Map(questionRows.map((q) => [q.id, q]))
  for (const a of attempts) {
    const qid = a.turn.questionId
    if (!qid) continue
    if (a.outcome === "answering" || a.outcome === "void") continue
    const meta = qMeta.get(qid)
    const cur = qAgg.get(qid) ?? {
      prompt: meta?.prompt ?? "(media question)",
      category: meta?.categoryRef?.name ?? meta?.category ?? null,
      attempts: 0,
      correct: 0,
    }
    cur.attempts += 1
    if (a.outcome === "correct") cur.correct += 1
    qAgg.set(qid, cur)
  }
  const hardestQuestions = [...qAgg.entries()]
    .map(([questionId, v]) => ({
      questionId,
      prompt: v.prompt.slice(0, 80) + (v.prompt.length > 80 ? "…" : ""),
      category: v.category,
      attempts: v.attempts,
      correctRatePct: Math.round((v.correct / v.attempts) * 100),
    }))
    .sort((a, b) => a.correctRatePct - b.correctRatePct || b.attempts - a.attempts)
    .slice(0, 10)

  // ---- activity by hour (audit events, last 24 entries)
  const recent = await db.auditLog.findMany({
    where: { competitionId },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { createdAt: true },
  })
  const byHour = new Map<string, number>()
  for (const r of recent) {
    const h = r.createdAt.toISOString().slice(0, 13) // yyyy-mm-ddThh
    byHour.set(h, (byHour.get(h) ?? 0) + 1)
  }
  const activityByHour = [...byHour.entries()]
    .map(([hour, events]) => ({ hour, events }))
    .sort((a, b) => a.hour.localeCompare(b.hour))
    .slice(-12)

  const allRows = [...rows.values()]
  const totalDecided = allRows.reduce((x, r) => x + r.correct + r.incorrect + r.timeouts, 0)
  const totalCorrect = allRows.reduce((x, r) => x + r.correct, 0)
  const totalQuick = allRows.reduce((x, r) => x + r.quickAnswers, 0)
  const totalQuickCorrect = allRows.reduce((x, r) => x + r.quickCorrect, 0)

  return {
    generatedAt: new Date().toISOString(),
    competitionId,
    totals: {
      schools: schools.length,
      questionsAsked: totalDecided,
      questionsCorrect: totalCorrect,
      quickQuestions: totalQuick,
      quickCorrect: totalQuickCorrect,
      avgAccuracyPct: totalDecided > 0 ? Math.round((totalCorrect / totalDecided) * 100) : null,
    },
    schools: allRows,
    hardestQuestions,
    activityByHour,
  }
}
