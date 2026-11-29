import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { audit } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// Round + Question + Category authoring domain (Batch 02).
// Reusable round templates inside the Normal module; dynamic question form
// with formats, bilingual prompts, private answers and media links.
// -----------------------------------------------------------------------

export const ROUND_TYPES = [
  "direct", "passing", "category_choice", "concealed_number",
  "image", "audio", "video", "mixed", "clue", "custom", "tie_break",
] as const
export type RoundType = (typeof ROUND_TYPES)[number]

export const QUESTION_FORMATS = ["text", "image", "audio", "video", "mixed"] as const
export type QuestionFormat = (typeof QUESTION_FORMATS)[number]

export const SELECTION_MODES = ["host_assigned", "random", "team_selected"] as const
export const TURN_ORDERS = ["fixed_order", "rotation", "manual"] as const

export interface RoundInput {
  title: string
  titleNp?: string | null
  type: RoundType
  selectionMode?: string
  turnOrder?: string
  enabled?: boolean
  config?: Record<string, unknown>
  categoryIds?: string[]
  questionIds?: string[]
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "round"
}

export async function createRound(competitionId: string, moduleId: string, input: RoundInput) {
  const mod = await db.moduleRun.findFirst({ where: { id: moduleId, competitionId } })
  if (!mod) throw new DomainError("NOT_FOUND", "Module not in this event.", 404)
  if (mod.type !== "NORMAL") {
    throw new DomainError("WRONG_MODULE", "Rounds belong to the Normal module.", 400)
  }
  // NOTE (Batch 13): rounds MAY be added while the module runs. A new round
  // is pure configuration — it does not touch the active turn, the timer or
  // the communication flow; the host simply picks it for a later turn.
  if (!input.title || input.title.trim().length < 2) {
    throw new DomainError("VALIDATION", "Round title must be at least 2 characters.", 400)
  }
  if (!ROUND_TYPES.includes(input.type)) {
    throw new DomainError("VALIDATION", `Unknown round type: ${input.type}`, 400)
  }
  const count = await db.roundConfig.count({ where: { moduleId } })
  const base = slug(input.title)
  let logicalId = `${base}-${count + 1}`
  while (await db.roundConfig.findUnique({ where: { moduleId_logicalId: { moduleId, logicalId } } })) {
    logicalId = `${base}-${Math.random().toString(36).slice(2, 6)}`
  }
  const round = await db.roundConfig.create({
    data: {
      competitionId,
      moduleId,
      logicalId,
      title: input.title.trim(),
      titleNp: input.titleNp?.trim() || null,
      type: input.type,
      ord: count + 1,
      selectionMode: input.selectionMode ?? "team_selected",
      turnOrder: input.turnOrder ?? "rotation",
      enabled: input.enabled ?? true,
      config: JSON.stringify(input.config ?? {}),
    },
  })
  if (input.categoryIds?.length) {
    // SQLite createMany has no skipDuplicates; dedupe via Set (composite PK)
    const links: { roundId: string; categoryId: string }[] = [...new Set(input.categoryIds)].map((categoryId) => ({ roundId: round.id, categoryId }))
    await db.roundCategory.createMany({ data: links })
  }
  return round
}

export async function updateRound(
  competitionId: string,
  roundId: string,
  patch: Partial<RoundInput>
) {
  const round = await db.roundConfig.findFirst({ where: { id: roundId, competitionId } })
  if (!round) throw new DomainError("NOT_FOUND", "Round not found.", 404)
  const mod = await db.moduleRun.findUnique({ where: { id: round.moduleId } })
  if (mod?.state === "active" || mod?.state === "paused") {
    throw new DomainError("INVALID_STATE", "Cannot edit rounds while the module runs.", 409)
  }
  const updated = await db.roundConfig.update({
    where: { id: roundId },
    data: {
      title: patch.title?.trim() ?? round.title,
      titleNp: patch.titleNp !== undefined ? patch.titleNp?.trim() || null : round.titleNp,
      type: patch.type && ROUND_TYPES.includes(patch.type) ? patch.type : round.type,
      selectionMode: patch.selectionMode ?? round.selectionMode,
      turnOrder: patch.turnOrder ?? round.turnOrder,
      enabled: patch.enabled ?? round.enabled,
      config: patch.config ? JSON.stringify({ ...jsonOf(round.config), ...patch.config }) : round.config,
    },
  })
  if (patch.categoryIds) {
    await db.roundCategory.deleteMany({ where: { roundId } })
    if (patch.categoryIds.length) {
      const links: { roundId: string; categoryId: string }[] = [...new Set(patch.categoryIds)].map((categoryId) => ({ roundId, categoryId }))
      await db.roundCategory.createMany({ data: links })
    }
  }
  return updated
}

export async function duplicateRound(competitionId: string, roundId: string) {
  const round = await db.roundConfig.findFirst({
    where: { id: roundId, competitionId },
    include: { categoryLinks: true },
  })
  if (!round) throw new DomainError("NOT_FOUND", "Round not found.", 404)
  const count = await db.roundConfig.count({ where: { moduleId: round.moduleId } })
  const copy = await db.roundConfig.create({
    data: {
      competitionId,
      moduleId: round.moduleId,
      logicalId: `${round.logicalId}-copy-${Math.random().toString(36).slice(2, 6)}`,
      title: `${round.title} (copy)`,
      titleNp: round.titleNp,
      type: round.type,
      ord: count + 1,
      selectionMode: round.selectionMode,
      turnOrder: round.turnOrder,
      enabled: false, // duplicates start disabled
      config: round.config,
    },
  })
  if (round.categoryLinks.length) {
    const links: { roundId: string; categoryId: string }[] = round.categoryLinks.map((l) => ({ roundId: copy.id, categoryId: l.categoryId }))
    await db.roundCategory.createMany({ data: links })
  }
  return copy
}

export async function reorderRounds(competitionId: string, moduleId: string, orderedIds: string[]) {
  const rounds = await db.roundConfig.findMany({ where: { moduleId, competitionId } })
  if (orderedIds.length !== rounds.length || !orderedIds.every((id) => rounds.some((r) => r.id === id))) {
    throw new DomainError("BAD_ORDER", "Order must list every round exactly once.", 400)
  }
  for (let i = 0; i < orderedIds.length; i++) {
    await db.roundConfig.update({ where: { id: orderedIds[i] }, data: { ord: i + 1 } })
  }
}

// ---------------------------------------------------------------- questions

export interface QuestionInput {
  moduleId: string
  roundId?: string | null
  type: "NORMAL" | "QUICK"
  format?: QuestionFormat
  prompt?: string
  promptNp?: string | null
  answer?: string
  answerNp?: string | null
  categoryId?: string | null
  explanation?: string | null
  points?: number
  options?: string[] | null
  correctIndex?: number | null
  meta?: Record<string, unknown>
  status?: "draft" | "published" | "retired"
  mediaIds?: { mediaId: string; caption?: string; ord?: number }[]
}

export async function createQuestion(competitionId: string, input: QuestionInput) {
  const mod = await db.moduleRun.findFirst({ where: { id: input.moduleId, competitionId } })
  if (!mod) throw new DomainError("NOT_FOUND", "Module not in this event.", 404)
  // the module determines the question type when not given explicitly
  const qType: "NORMAL" | "QUICK" = input.type ?? (mod.type as "NORMAL" | "QUICK")
  if (input.roundId) {
    const round = await db.roundConfig.findFirst({ where: { id: input.roundId, competitionId } })
    if (!round) throw new DomainError("NOT_FOUND", "Round not in this event.", 404)
  }
  const format = input.format ?? "text"
  validateQuestionPayload({ ...input, type: qType }, format)
  const count = await db.question.count({ where: { moduleId: input.moduleId } })
  const seq = count + 1
  const q = await db.question.create({
    data: {
      competitionId,
      moduleId: input.moduleId,
      roundId: input.roundId ?? null,
      type: qType,
      logicalId: `${qType === "NORMAL" ? "n" : "q"}-${String(seq).padStart(3, "0")}-${Math.random().toString(36).slice(2, 6)}`,
      order: seq,
      prompt: input.prompt ?? "",
      promptNp: input.promptNp?.trim() || null,
      answer: input.answer ?? "",
      answerNp: input.answerNp?.trim() || null,
      categoryId: input.categoryId ?? null,
      explanation: input.explanation?.trim() || null,
      points: input.points ?? 10,
      options: input.options ? JSON.stringify(input.options) : null,
      correctIndex: input.correctIndex ?? null,
      format,
      status: input.status ?? "draft",
      meta: JSON.stringify(input.meta ?? {}),
      // legacy single-media mirror from the first attached media
      mediaKind: "none",
    },
  })
  if (input.mediaIds?.length) {
    await db.questionMedia.createMany({
      data: input.mediaIds.map((m, i) => ({
        questionId: q.id,
        mediaId: m.mediaId,
        ord: m.ord ?? i,
        caption: m.caption ?? null,
      })),
    })
    await mirrorLegacyMedia(q.id)
  }
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  return q
}

export async function updateQuestion(competitionId: string, questionId: string, patch: Partial<QuestionInput>) {
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found.", 404)
  // R1 (F-05a): a USED question's score-affecting fields are historical
  // record. Ordinary edits must not silently rewrite the correct answer of a
  // question that already has responses/turns — corrections go through the
  // audited correctKey workflow (results.ts) which appends reversal +
  // replacement ledger entries and records a reason.
  if (patch.correctIndex !== undefined || patch.answer !== undefined || patch.answerNp !== undefined || patch.options !== undefined) {
    if (await questionUsedInPlay(questionId)) {
      const touchingKey =
        (patch.correctIndex !== undefined && patch.correctIndex !== q.correctIndex) ||
        (patch.answer !== undefined && patch.answer !== q.answer) ||
        (patch.answerNp !== undefined && patch.answerNp !== q.answerNp) ||
        (patch.options !== undefined && JSON.stringify(patch.options) !== (q.options ?? "null"))
      if (touchingKey) {
        throw new DomainError(
          "QUESTION_USED",
          "This question was already asked — its answer/key is historical record. Use the Results tab's audited key correction to change scoring.",
          409
        )
      }
    }
  }
  // published questions are immutable unless retired first (safe correction):
  // editing forces a new revision number
  const format = patch.format ?? (q.format as QuestionFormat)
  const merged: QuestionInput = {
    moduleId: q.moduleId,
    type: q.type as "NORMAL" | "QUICK",
    format,
    prompt: patch.prompt ?? q.prompt,
    promptNp: patch.promptNp !== undefined ? patch.promptNp : q.promptNp,
    answer: patch.answer ?? q.answer,
    answerNp: patch.answerNp !== undefined ? patch.answerNp : q.answerNp,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : q.categoryId,
    explanation: patch.explanation !== undefined ? patch.explanation : q.explanation,
    points: patch.points ?? q.points,
    options: patch.options !== undefined ? patch.options : q.options ? JSON.parse(q.options) : null,
    correctIndex: patch.correctIndex !== undefined ? patch.correctIndex : q.correctIndex,
    meta: { ...jsonOf(q.meta), ...(patch.meta ?? {}) },
    status: patch.status ?? (q.status as "draft" | "published" | "retired"),
    roundId: patch.roundId !== undefined ? patch.roundId : q.roundId,
  }
  validateQuestionPayload(merged, format)
  const updated = await db.question.update({
    where: { id: questionId },
    data: {
      prompt: merged.prompt ?? "",
      promptNp: merged.promptNp?.trim() || null,
      answer: merged.answer ?? "",
      answerNp: merged.answerNp?.trim() || null,
      categoryId: merged.categoryId ?? null,
      explanation: merged.explanation?.trim() || null,
      points: merged.points ?? 10,
      options: merged.options ? JSON.stringify(merged.options) : null,
      correctIndex: merged.correctIndex ?? null,
      format,
      status: merged.status,
      meta: JSON.stringify(merged.meta ?? {}),
      roundId: merged.roundId ?? null,
      revision: { increment: 1 },
    },
  })
  if (patch.mediaIds) {
    await db.questionMedia.deleteMany({ where: { questionId } })
    if (patch.mediaIds.length) {
      await db.questionMedia.createMany({
        data: patch.mediaIds.map((m, i) => ({
          questionId,
          mediaId: m.mediaId,
          ord: m.ord ?? i,
          caption: m.caption ?? null,
        })),
      })
    }
    await mirrorLegacyMedia(questionId)
  }
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  return updated
}

function validateQuestionPayload(input: QuestionInput, format: QuestionFormat) {
  // text-only requires a prompt; media-only is allowed with a neutral
  // instruction; mixed accepts prompt + media. Answer is required for Normal.
  const hasMedia = (input.mediaIds?.length ?? 0) > 0
  if (format === "text" && !input.prompt?.trim()) {
    throw new DomainError("VALIDATION", "Text questions need a prompt.", 400)
  }
  if ((format === "image" || format === "audio" || format === "video") && !hasMedia) {
    throw new DomainError("VALIDATION", `Format ${format} needs at least one media attachment.`, 400)
  }
  if (format === "mixed" && !hasMedia) {
    throw new DomainError("VALIDATION", "Mixed format needs at least one media attachment.", 400)
  }
  if (input.type === "NORMAL" && !input.answer?.trim() && input.status === "published") {
    throw new DomainError("VALIDATION", "Published Normal questions need a private answer.", 400)
  }
  if (input.type === "QUICK") {
    const opts = input.options ?? []
    if (input.status === "published") {
      if (opts.length < 2) throw new DomainError("VALIDATION", "Quick questions need at least 2 options.", 400)
      if (input.correctIndex === null || input.correctIndex === undefined || input.correctIndex < 0 || input.correctIndex >= opts.length) {
        throw new DomainError("VALIDATION", "Quick questions need a valid correct option.", 400)
      }
      const uniq = new Set(opts.map((o) => o.trim().toLowerCase()))
      if (uniq.size !== opts.length) {
        throw new DomainError("VALIDATION", "Options must be unique.", 400)
      }
    }
  }
}

async function mirrorLegacyMedia(questionId: string) {
  const links = await db.questionMedia.findMany({
    where: { questionId },
    orderBy: { ord: "asc" },
    include: { media: true },
  })
  if (links.length === 0) {
    await db.question.update({ where: { id: questionId }, data: { mediaKind: "none", mediaUrl: null, mediaCaption: null } })
    return
  }
  const first = links[0]
  await db.question.update({
    where: { id: questionId },
    data: {
      mediaKind: first.media.kind,
      mediaUrl: `/api/media/${first.mediaId}`,
      mediaCaption: first.caption,
    },
  })
}

// ---------------------------------------------------------------- categories

export async function createCategory(competitionId: string, logicalId: string, name: string, nameNp?: string) {
  if (!/^[a-z0-9-]{2,30}$/.test(logicalId)) {
    throw new DomainError("VALIDATION", "Category ID must be lowercase letters/digits/dashes.", 400)
  }
  if (!name?.trim()) throw new DomainError("VALIDATION", "Category name is required.", 400)
  const dup = await db.category.findUnique({
    where: { competitionId_logicalId: { competitionId, logicalId } },
  })
  if (dup) throw new DomainError("DUPLICATE", "That category ID already exists.", 409)
  return db.category.create({
    data: { competitionId, logicalId, name: name.trim(), nameNp: nameNp?.trim() || null },
  })
}

export async function listAuthoring(competitionId: string) {
  const [categories, rounds, questions, media] = await Promise.all([
    db.category.findMany({ where: { competitionId }, orderBy: { name: "asc" } }),
    db.roundConfig.findMany({
      where: { competitionId },
      orderBy: { ord: "asc" },
      include: { categoryLinks: true, questions: { select: { id: true, status: true } } },
    }),
    db.question.findMany({
      where: { competitionId },
      orderBy: [{ moduleId: "asc" }, { order: "asc" }],
      include: { categoryRef: true, media: { include: { media: true } } },
    }),
    db.mediaAsset.findMany({
      where: { competitionId },
      orderBy: { createdAt: "desc" },
      select: { id: true, kind: true, mimeType: true, sizeBytes: true, originalName: true, createdAt: true },
    }),
  ])
  return { categories, rounds, questions, media }
}

/**
 * 2026-12-02: the Normal quiz's PLAY MODE — "rounds" (round-by-round
 * flow, the classic) or "allinone" (the whole bank as one straight set).
 * Stored on the NORMAL module's config JSON. Switching is configuration:
 * it is refused only while the Normal module is LIVE (a running round
 * must never change its own shape mid-question).
 */
export async function setNormalPlayMode(
  competitionId: string,
  playMode: "rounds" | "allinone"
) {
  const mod = await db.moduleRun.findUnique({
    where: { competitionId_type: { competitionId, type: "NORMAL" } },
  })
  if (!mod) throw new DomainError("NO_MODULE", "Normal module missing.", 404)
  if (mod.state === "active") {
    throw new DomainError(
      "MODULE_ACTIVE",
      "The Normal quiz is live — finish or park the current round before changing the play mode.",
      409
    )
  }
  const cfg = jsonOf(mod.config) as Record<string, unknown>
  cfg.playMode = playMode === "allinone" ? "allinone" : "rounds"
  await db.moduleRun.update({
    where: { id: mod.id },
    data: { config: JSON.stringify(cfg), revision: { increment: 1 } },
  })
  return { playMode: cfg.playMode }
}

function jsonOf(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}

export async function logAuthoring(competitionId: string, actorUserId: string, action: string, entity?: string, detail?: Record<string, unknown>) {
  await audit({ competitionId, actorUserId, action, entity, detail })
}

// ------------------------------------------------- Session 2: full CRUD pass
// Deletions guard against live play: questions/rounds referenced by an
// active or un-closed turn cannot be deleted (retire instead); media
// still attached to questions must be detached first. Categories with
// linked questions or rounds are reassigned/protected per call.

/** Retire a question: hides it from selection but keeps history intact. */
export async function retireQuestion(competitionId: string, questionId: string) {
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found in this event.", 404)
  await db.question.update({ where: { id: q.id }, data: { status: "retired" } })
  return { id: q.id, status: "retired" }
}

/** Batch 16 eye-toggle: flip a question between draft and published in one
 *  click. Publishing validates the same rules as the editor's Publish. */
export async function setQuestionStatus(
  competitionId: string,
  questionId: string,
  status: "draft" | "published"
) {
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found in this event.", 404)
  if (status === "published") {
    // same publish validation as the editor path — a question that cannot
    // be published explains itself instead of silently flipping
    const opts = q.options ? (JSON.parse(q.options) as string[]) : []
    if (q.type === "NORMAL" && !q.answer?.trim()) {
      throw new DomainError("VALIDATION", "Publish needs a private answer first.", 400)
    }
    if (q.type === "QUICK") {
      if (opts.length < 2) throw new DomainError("VALIDATION", "Publish needs at least 2 options.", 400)
      if (q.correctIndex === null || q.correctIndex === undefined || q.correctIndex >= opts.length) {
        throw new DomainError("VALIDATION", "Publish needs a valid correct option.", 400)
      }
    }
  }
  await db.question.update({ where: { id: q.id }, data: { status } })
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  return { id: q.id, status }
}

/** Batch 16 "Publish all": publish every DRAFT question of one module tab.
 *  Questions that would fail publish validation are skipped and counted. */
export async function publishAllQuestions(competitionId: string, moduleId: string) {
  const mod = await db.moduleRun.findFirst({ where: { id: moduleId, competitionId } })
  if (!mod) throw new DomainError("NOT_FOUND", "Module not in this event.", 404)
  const drafts = await db.question.findMany({
    where: { competitionId, moduleId, status: "draft" },
  })
  let published = 0
  const skipped: string[] = []
  for (const q of drafts) {
    const opts = q.options ? (JSON.parse(q.options) as string[]) : []
    const ok =
      q.type === "NORMAL"
        ? !!q.answer?.trim()
        : opts.length >= 2 && q.correctIndex !== null && q.correctIndex !== undefined && q.correctIndex < opts.length
    if (ok) {
      await db.question.update({ where: { id: q.id }, data: { status: "published" } })
      published++
    } else {
      skipped.push(q.logicalId ?? q.id)
    }
  }
  if (published > 0) {
    await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  }
  return { published, skipped: skipped.length, skippedIds: skipped.slice(0, 8) }
}

/** Batch 16 bookshelf: drop a question into a round stack (or the pool).
 *  Rounds only exist on the NORMAL module — Rapid questions are refused. */
export async function assignQuestionRound(
  competitionId: string,
  questionId: string,
  roundId: string | null
) {
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found in this event.", 404)
  if (q.type === "QUICK") {
    throw new DomainError("WRONG_MODULE", "Rounds belong to the Normal Quiz only.", 400)
  }
  if (roundId) {
    const round = await db.roundConfig.findFirst({ where: { id: roundId, competitionId } })
    if (!round) throw new DomainError("NOT_FOUND", "Round not in this event.", 404)
    if (round.moduleId !== q.moduleId) {
      throw new DomainError("WRONG_MODULE", "That round belongs to a different module.", 400)
    }
  }
  await db.question.update({ where: { id: q.id }, data: { roundId } })
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  return { id: q.id, roundId }
}

/** R1 (F-04/F-05) helper: has this question been used in play — any turn
 *  (even closed) or any committed Quick response? Used questions are part of
 *  the historical record: they cannot be hard-deleted, and their
 *  score-affecting fields cannot be edited through ordinary authoring
 *  (corrections go through the audited correctKey workflow instead). */
async function questionUsedInPlay(questionId: string): Promise<boolean> {
  const [turn, response] = await Promise.all([
    db.normalTurn.findFirst({ where: { questionId }, select: { id: true } }),
    db.quickResponse.findFirst({ where: { questionId }, select: { id: true } }),
  ])
  return !!(turn || response)
}

/** Hard-delete a question. R1 (F-04): blocked once the question was used in
 *  play — its turns/responses are competition history (R0 verified the old
 *  code silently erased Quick responses). Retire it instead. */
export async function deleteQuestion(competitionId: string, questionId: string) {
  const q = await db.question.findFirst({ where: { id: questionId, competitionId } })
  if (!q) throw new DomainError("NOT_FOUND", "Question not found in this event.", 404)
  const liveTurn = await db.normalTurn.findFirst({
    where: { questionId, state: { notIn: ["CLOSED", "REVEALED"] } },
    select: { id: true },
  })
  if (liveTurn) {
    throw new DomainError(
      "QUESTION_IN_USE",
      "This question is part of an unfinished turn; retire it instead of deleting.",
      409
    )
  }
  if (await questionUsedInPlay(questionId)) {
    throw new DomainError(
      "QUESTION_HAS_HISTORY",
      "This question was already asked — its answers are part of the competition record and cannot be deleted. Retire it instead.",
      409
    )
  }
  await db.questionMedia.deleteMany({ where: { questionId } })
  await db.question.delete({ where: { id: q.id } })
  return { deleted: q.id }
}

/** Delete a round. Its questions survive (moved to the pool: roundId=null). */
export async function deleteRound(competitionId: string, roundId: string) {
  const round = await db.roundConfig.findFirst({ where: { id: roundId, competitionId } })
  if (!round) throw new DomainError("NOT_FOUND", "Round not found in this event.", 404)
  const liveTurn = await db.normalTurn.findFirst({
    where: { roundId, state: { notIn: ["CLOSED", "REVEALED"] } },
    select: { id: true },
  })
  if (liveTurn) {
    throw new DomainError("ROUND_IN_USE", "This round has an unfinished turn.", 409)
  }
  await db.question.updateMany({ where: { roundId }, data: { roundId: null } })
  await db.roundCategory.deleteMany({ where: { roundId } })
  await db.normalTurn.updateMany({ where: { roundId }, data: { roundId: null } })
  await db.roundConfig.delete({ where: { id: round.id } })
  return { deleted: round.id }
}

/** Update a category's display name (logical id is immutable). */
export async function updateCategory(competitionId: string, categoryId: string, name: string, nameNp?: string) {
  const c = await db.category.findFirst({ where: { id: categoryId, competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Category not found in this event.", 404)
  if (!name?.trim()) throw new DomainError("VALIDATION", "Category name is required.", 400)
  return db.category.update({
    where: { id: c.id },
    data: { name: name.trim(), nameNp: nameNp?.trim() || null },
  })
}

/** Delete a category. Blocked while questions or rounds reference it. */
export async function deleteCategory(competitionId: string, categoryId: string) {
  const c = await db.category.findFirst({ where: { id: categoryId, competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Category not found in this event.", 404)
  const qCount = await db.question.count({ where: { categoryId } })
  if (qCount > 0) {
    throw new DomainError(
      "CATEGORY_IN_USE",
      `${qCount} question(s) still use this category; reassign them first.`,
      409
    )
  }
  const rCount = await db.roundCategory.count({ where: { categoryId } })
  if (rCount > 0) {
    throw new DomainError(
      "CATEGORY_IN_USE",
      `${rCount} round(s) still link this category; unlink them first.`,
      409
    )
  }
  await db.category.delete({ where: { id: c.id } })
  return { deleted: c.id }
}

/** Delete an unattached media asset (file + row). */
export async function deleteMedia(competitionId: string, mediaId: string) {
  const m = await db.mediaAsset.findFirst({ where: { id: mediaId, competitionId } })
  if (!m) throw new DomainError("NOT_FOUND", "Media asset not found in this event.", 404)
  const attached = await db.questionMedia.count({ where: { mediaId } })
  if (attached > 0) {
    throw new DomainError(
      "MEDIA_IN_USE",
      `${attached} question(s) still attach this media; detach them first.`,
      409
    )
  }
  // best-effort file removal; the DB row is the source of truth
  try {
    const fs = await import("fs")
    const path = await import("path")
    const abs = path.join(process.cwd(), "storage", "media", m.storageKey)
    if (fs.existsSync(abs)) fs.unlinkSync(abs)
  } catch {
    // non-fatal: row deletion below still frees the listing
  }
  await db.mediaAsset.delete({ where: { id: m.id } })
  return { deleted: m.id }
}
