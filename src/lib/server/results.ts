import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { audit } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// ResultsService (Batch 03 D): reads only FINALIZED run facts — it never
// transfers live state between engines. Append-only score ledger with
// unique source effect; deterministic integer math; shared ranks for ties
// (arrival order never used); release is a deliberate host action with a
// revision; wrong-key corrections rescore affected schools with atomic
// reversal/replacement entries and audited history.
// -----------------------------------------------------------------------

export interface SchoolResult {
  schoolId: string
  code: string
  name: string
  normal: number
  quick: number
  combined: number
  rank: number | null // shared for ties
}

/** P3: per-school × per-category breakdown for released events.
    Derived from the same audited facts as totals — read-only, never
    affects live play. attempts = questions faced in that category;
    correct = verdict correct (Normal) or key-match (Quick); points =
    awarded points in that category. */
export interface CategoryCell {
  category: string
  attempts: number
  correct: number
  points: number
}
export interface CategoryMatrix {
  categories: string[] // display order (asc, "Uncategorised" last)
  bySchool: Record<string, CategoryCell[]> // schoolId -> parallel to categories
}

export interface ReleasedResults {
  revision: number
  releasedAt: string | null
  status: string
  rows: SchoolResult[]
  matrix: CategoryMatrix | null
  ruleVersionNote: string
  correctionNotes: string[]
}

function readJsonSafe<T>(s: string | null | undefined, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback
  } catch {
    return fallback
  }
}

/** Compute deterministic module totals from finalized facts. */
export async function computeResults(competitionId: string): Promise<ReleasedResults> {
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)

  const [schools, normalFacts, quickRun, ruleset] = await Promise.all([
    db.school.findMany({ where: { competitionId }, orderBy: { code: "asc" } }),
    // R1 F-01: Normal totals sum ONLY gameplay facts (award/penalty/pass_transfer).
    // Correction ledger pairs (reversal/replacement) are audit records — they
    // must never enter ANY total: Quick is recomputed from QuickResponse rows
    // against the stored keys, so summing replacement entries here made every
    // key correction double-count at the combined level (verified in R0:
    // two corrections left +5 residue in Normal totals).
    db.scoreFact.findMany({ where: { competitionId, kind: { in: ["award", "penalty", "pass_transfer"] } } }),
    db.quickRun.findFirst({ where: { competitionId, state: "finished" }, orderBy: { createdAt: "desc" } }),
    db.ruleset.findUnique({ where: { competitionId } }),
  ])

  // ---- Normal totals from the append-only ledger (reversals cancel)
  const normalTotals = new Map<string, number>()
  for (const f of normalFacts) {
    normalTotals.set(f.schoolId, (normalTotals.get(f.schoolId) ?? 0) + f.points)
  }

  // ---- Quick totals from committed responses against the stored key.
  // Scoring values are organizer decisions; rehearsal fallback is 0-delta
  // (unknown scores are NOT treated as zero silently in official — the
  // official start gate blocks undecided scoring).
  const quickTotals = new Map<string, number>()
  const rulesValues = ruleset ? readJsonSafe<Record<string, number | null>>(ruleset.values, {}) : {}
  const quickCorrect = typeof rulesValues.quickCorrect === "number" ? Math.abs(rulesValues.quickCorrect) : null
  // penalty MAGNITUDES: a wrong answer can never award points — clamp |x|
  const quickWrong = typeof rulesValues.quickWrong === "number" ? Math.abs(rulesValues.quickWrong) : 0
  const quickPass = typeof rulesValues.quickPass === "number" ? Math.abs(rulesValues.quickPass) : 0

  let scoringKnown = true
  if (quickCorrect === null) {
    // rehearsal: count-only report, zero-delta, explicitly labelled
    scoringKnown = false
  }

  // quick answer key by question (hoisted: used by totals AND the P3
  // category matrix below)
  const quickQuestions = await db.question.findMany({
    where: { competitionId, type: "QUICK" },
    select: { id: true, correctIndex: true, options: true },
  })
  const keyByQuestion = new Map(
    quickQuestions.map((q) => {
      const opts = q.options ? (JSON.parse(q.options) as string[]) : []
      const idx = q.correctIndex ?? -1
      return [q.id, idx >= 0 ? String.fromCharCode(97 + idx) : null]
    })
  )

  if (quickRun) {
    const responses = await db.quickResponse.findMany({ where: { runId: quickRun.id } })
    for (const r of responses) {
      let delta = 0
      if (scoringKnown) {
        // penalties SUBTRACT: quickWrong/quickPass are magnitudes ("how many
        // points to take away") — a wrong answer can never award points.
        if (r.kind === "pass") delta = -quickPass
        else {
          const key = keyByQuestion.get(r.questionId)
          delta = r.optionId && key === r.optionId ? (quickCorrect as number) : -quickWrong
        }
      }
      quickTotals.set(r.schoolId, (quickTotals.get(r.schoolId) ?? 0) + delta)
    }
  }

  // ---- combined: raw sum (rehearsal configuration); negative allowed
  const rows: SchoolResult[] = schools.map((s) => ({
    schoolId: s.id,
    code: s.code,
    name: s.name,
    normal: normalTotals.get(s.id) ?? 0,
    quick: quickTotals.get(s.id) ?? 0,
    combined: (normalTotals.get(s.id) ?? 0) + (quickTotals.get(s.id) ?? 0),
    rank: null,
  }))

  // ---- shared ranks for ties (sorted by combined desc, then code for
  // stable display ONLY — ranks come from scores, never arrival order)
  const sorted = [...rows].sort((a, b) => b.combined - a.combined || a.code.localeCompare(b.code))
  let currentRank = 0
  let prevScore: number | null = null
  for (const row of sorted) {
    if (prevScore !== row.combined) {
      currentRank += 1
      prevScore = row.combined
    }
    row.rank = currentRank
  }

  // ---- release state + correction notes
  const releases = await db.resultRelease.findMany({
    where: { competitionId },
    orderBy: { revision: "desc" },
  })
  const latest = releases[0]
  const corrections = await db.auditLog.findMany({
    where: { competitionId, action: { in: ["results.correctKey", "results.voidQuestion"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
  })

  // ---- P3: per-category matrix (read-only debrief data, same facts)
  const [attempts, quickResponses, allQuestions] = await Promise.all([
    db.normalAttempt.findMany({
      where: { turn: { competitionId }, outcome: { in: ["correct", "incorrect", "timeout"] } },
      select: { schoolId: true, questionId: true, outcome: true, pointsDelta: true },
    }),
    quickRun
      ? db.quickResponse.findMany({ where: { runId: quickRun.id, onTime: true }, select: { schoolId: true, questionId: true, optionId: true, kind: true } })
      : Promise.resolve([] as { schoolId: string; questionId: string; optionId: string | null; kind: string }[]),
    db.question.findMany({
      where: { competitionId },
      select: { id: true, category: true, categoryId: true },
    }),
  ])
  const questionCategory = new Map<string, string>()
  const categoryIds = new Set<string>()
  for (const q of allQuestions) {
    const cat = (q.category ?? "").trim() || "Uncategorised"
    questionCategory.set(q.id, cat)
    if (cat !== "Uncategorised") categoryIds.add(cat)
  }
  // resolve structured category names (categoryId takes precedence,
  // mirroring questionPublic in normal-engine)
  const catRefs = await db.category.findMany({
    where: { id: { in: [...new Set(allQuestions.map((q) => q.categoryId).filter((x): x is string => !!x))] } },
    select: { id: true, name: true },
  })
  const catRefName = new Map(catRefs.map((c) => [c.id, c.name]))
  for (const q of allQuestions) {
    if (q.categoryId) {
      const name = (catRefName.get(q.categoryId) ?? "").trim() || "Uncategorised"
      questionCategory.set(q.id, name)
      if (name !== "Uncategorised") categoryIds.add(name)
    }
  }
  const categories = [...categoryIds].sort((a, b) => a.localeCompare(b))
  if (questionCategory.size > 0 && [...questionCategory.values()].includes("Uncategorised")) {
    categories.push("Uncategorised")
  }
  const catIndex = new Map(categories.map((c, i) => [c, i]))
  const cellBySchool = new Map<string, CategoryCell[]>()
  const cells = (schoolId: string) => {
    let arr = cellBySchool.get(schoolId)
    if (!arr) {
      arr = categories.map((category) => ({ category, attempts: 0, correct: 0, points: 0 }))
      cellBySchool.set(schoolId, arr)
    }
    return arr
  }
  for (const a of attempts) {
    const cat = questionCategory.get(a.questionId ?? "") ?? "Uncategorised"
    const idx = catIndex.get(cat)
    if (idx === undefined) continue
    const cell = cells(a.schoolId)[idx]
    cell.attempts += 1
    if (a.outcome === "correct") cell.correct += 1
    cell.points += a.pointsDelta
  }
  if (quickRun) {
    for (const r of quickResponses) {
      const cat = questionCategory.get(r.questionId) ?? "Uncategorised"
      const idx = catIndex.get(cat)
      if (idx === undefined) continue
      const cell = cells(r.schoolId)[idx]
      if (r.kind === "pass") { cell.attempts += 1; continue }
      cell.attempts += 1
      if (r.optionId) {
        const key = keyByQuestion.get(r.questionId)
        if (key && key === r.optionId) cell.correct += 1
      }
    }
  }
  const matrix: CategoryMatrix = {
    categories,
    bySchool: Object.fromEntries(schools.map((s) => [s.id, cells(s.id)])),
  }

  return {
    revision: latest?.revision ?? 0,
    releasedAt: latest?.releasedAt?.toISOString() ?? null,
    status: latest ? "released" : "withheld",
    rows: sorted,
    matrix,
    ruleVersionNote: scoringKnown
      ? `quick scoring: correct ${quickCorrect} / wrong ${quickWrong} / pass ${quickPass} (approved values)`
      : "rehearsal: quick scores not decided — quick totals shown as 0 until the organizer approves scoring values",
    correctionNotes: corrections.map((c) => {
      const d = readJsonSafe<Record<string, unknown>>(c.detail, {})
      return `${new Date(c.createdAt).toLocaleString()} — ${String(d.questionId ?? "")} ${String(d.action ?? "corrected")} by host`
    }),
  }
}

/** Publish the final snapshot after the host finishes (or finalizes) the event. */
export async function releaseResults(competitionId: string, actorUserId: string, note?: string) {
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  // 2026-12-02: publishing is the host's single post-event action. A
  // finished event can go straight to released; "finalized" remains a
  // valid legacy state, but it is no longer a required intermediate step.
  if (!["finished", "finalized", "released"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "Finish the rounds before releasing results.", 409)
  }
  const latest = await db.resultRelease.findFirst({
    where: { competitionId },
    orderBy: { revision: "desc" },
  })
  const release = await db.resultRelease.create({
    data: {
      competitionId,
      revision: (latest?.revision ?? 0) + 1,
      releasedById: actorUserId,
      note: note ?? null,
      // P3: snapshot carries rows + category matrix so the released view
      // is one immutable revision (corrections require a new revision)
      snapshot: JSON.stringify(await computeResults(competitionId).then((r) => ({ rows: r.rows, matrix: r.matrix }))),
    },
  })
  await db.competition.update({
    where: { id: competitionId },
    // a deliberate release moves finished/finalized events to "released";
    // other lifecycles (archived/aborted) are never altered by releasing
    data: {
      lifecycle: ["finished", "finalized", "released"].includes(comp.lifecycle) ? "released" : comp.lifecycle,
      version: { increment: 1 },
    },
  })
  await audit({
    competitionId,
    actorUserId,
    action: "results.release",
    entity: `ResultRelease:${release.id}`,
    detail: { revision: release.revision },
  })
  return { revision: release.revision }
}

/** Public (released) view: the latest released snapshot only. */
export async function releasedResults(competitionId: string) {
  const release = await db.resultRelease.findFirst({
    where: { competitionId },
    orderBy: { revision: "desc" },
    include: { releasedBy: { select: { displayName: true } } },
  })
  if (!release) return null
  // snapshots before P3 stored a bare row array; treat as rows-only
  const parsed = readJsonSafe<{ rows?: SchoolResult[]; matrix?: CategoryMatrix } | SchoolResult[]>(release.snapshot, [])
  const rows = Array.isArray(parsed) ? parsed : (parsed.rows ?? [])
  const matrix = Array.isArray(parsed) ? null : (parsed.matrix ?? null)
  return {
    revision: release.revision,
    releasedAt: release.releasedAt.toISOString(),
    releasedBy: release.releasedBy?.displayName ?? "host",
    note: release.note,
    rows,
    matrix,
  }
}

// ------------------------------------------------------- corrections

/**
 * Wrong-key correction: rescore ALL affected schools for one question.
 * Appends reversal + replacement ledger entries atomically, bumps question
 * revision, recomputes; if results were already released the host must
 * re-release (we never silently alter a published revision).
 */
export async function correctQuestionKey(params: {
  competitionId: string
  actorUserId: string
  questionId: string
  newCorrectIndex: number
  reason: string
}) {
  const { competitionId, actorUserId, questionId, newCorrectIndex, reason } = params
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found.", 404)
  const opts = q.options ? (JSON.parse(q.options) as string[]) : []
  if (newCorrectIndex < 0 || newCorrectIndex >= opts.length) {
    throw new DomainError("VALIDATION", "New correct index out of range.", 400)
  }
  if (!reason.trim()) {
    throw new DomainError("VALIDATION", "A correction reason is required.", 400)
  }
  const oldIndex = q.correctIndex

  // ---- Quick responses affected (same run, this question)
  const quickRun = await db.quickRun.findFirst({
    where: { competitionId, state: "finished" },
    orderBy: { createdAt: "desc" },
  })
  let affectedQuick = 0
  if (quickRun) {
    const responses = await db.quickResponse.findMany({ where: { runId: quickRun.id, questionId } })
    const oldKey = oldIndex !== null && oldIndex >= 0 ? String.fromCharCode(97 + oldIndex) : null
    const newKey = String.fromCharCode(97 + newCorrectIndex)
    const ruleset = await db.ruleset.findUnique({ where: { competitionId } })
    const values = readJsonSafe<Record<string, number | null>>(ruleset?.values ?? "{}", {})
    const quickCorrect = typeof values.quickCorrect === "number" ? Math.abs(values.quickCorrect) : 10
    // penalty magnitude — subtracted on wrong answers
    const quickWrong = typeof values.quickWrong === "number" ? Math.abs(values.quickWrong) : 0

    await db.$transaction(async (tx) => {
      for (const r of responses) {
        const wasCorrect = r.optionId === oldKey
        const nowCorrect = r.optionId === newKey
        if (wasCorrect === nowCorrect) continue
        affectedQuick++
        const oldDelta = r.kind === "pass" ? 0 : wasCorrect ? quickCorrect : -quickWrong
        const newDelta = r.kind === "pass" ? 0 : nowCorrect ? quickCorrect : -quickWrong
        if (oldDelta !== newDelta) {
          // reversal + replacement entries (append-only ledger)
          await tx.scoreFact.create({
            data: {
              competitionId,
              schoolId: r.schoolId,
              kind: "correction_reversal",
              points: -oldDelta,
              reason: `key correction reversal ${questionId}`,
            },
          })
          await tx.scoreFact.create({
            data: {
              competitionId,
              schoolId: r.schoolId,
              kind: "correction_replacement",
              points: newDelta,
              reason: `key correction replacement ${questionId}`,
            },
          })
        }
      }
      // retain original + corrected key revisions
      await tx.question.update({
        where: { id: questionId },
        data: {
          correctIndex: newCorrectIndex,
          revision: { increment: 1 },
          meta: JSON.stringify({
            ...readJsonSafe<Record<string, unknown>>(q.meta, {}),
            keyCorrection: {
              from: oldIndex,
              to: newCorrectIndex,
              reason,
              actorUserId,
              at: new Date().toISOString(),
            },
          }),
        },
      })
    })
  }

  await audit({
    competitionId,
    actorUserId,
    action: "results.correctKey",
    entity: `Question:${questionId}`,
    detail: { questionId, from: oldIndex, to: newCorrectIndex, reason, affectedQuick },
  })

  // if results were released, republication is explicit
  const released = await db.resultRelease.findFirst({ where: { competitionId }, orderBy: { revision: "desc" } })
  return {
    affectedQuick,
    needsRepublication: !!released,
    note: released
      ? "Results were already released — re-release to publish the corrected standings (new revision)."
      : "Corrected. Release when ready.",
  }
}

/** CSV export with formula-injection protection for user-entered strings. */
export function csvEscape(s: string): string {
  // neutralize leading = + - @ (and tab/CR) that spreadsheet apps interpret
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${guarded.replace(/"/g, '""')}"`
}

export function resultsCsv(
  rows: SchoolResult[],
  meta: { event: string; date: string; revision: number; note: string },
  matrix: CategoryMatrix | null = null,
  schoolNames: Record<string, { code: string; name: string }> = {}
): string {
  const lines: string[] = []
  lines.push(`Event,${csvEscape(meta.event)}`)
  lines.push(`Date,${csvEscape(meta.date)}`)
  lines.push(`Result revision,${meta.revision}`)
  lines.push(`Note,${csvEscape(meta.note)}`)
  lines.push("")
  lines.push("Rank,School code,School name,Normal,Quick,Combined")
  for (const r of rows) {
    lines.push([r.rank ?? "", csvEscape(r.code), csvEscape(r.name), r.normal, r.quick, r.combined].join(","))
  }
  // P3: per-category debrief section — attempts/correct/points per school
  if (matrix && matrix.categories.length > 0) {
    lines.push("")
    lines.push("Per-category breakdown")
    lines.push(`School code,${matrix.categories.map((c) => csvEscape(c)).join(",")}`)
    for (const r of rows) {
      const cells = matrix.bySchool[r.schoolId] ?? []
      lines.push([csvEscape(r.code), ...cells.map((c) => `${c.correct}/${c.attempts}`)].join(","))
    }
    lines.push("")
    lines.push("Per-category points")
    lines.push(`School code,${matrix.categories.map((c) => csvEscape(c)).join(",")}`)
    for (const r of rows) {
      const cells = matrix.bySchool[r.schoolId] ?? []
      lines.push([csvEscape(r.code), ...cells.map((c) => c.points)].join(","))
    }
  }
  void schoolNames // reserved for future per-school sheets
  return "\uFEFF" + lines.join("\r\n")
}
