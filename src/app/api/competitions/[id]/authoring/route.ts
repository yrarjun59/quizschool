import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, readBody, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole, DomainError, resolveCompetition } from "@/lib/server/competition"
import {
  createRound, updateRound, duplicateRound, reorderRounds,
  createQuestion, updateQuestion, createCategory, listAuthoring,
  retireQuestion, deleteQuestion, deleteRound, updateCategory, deleteCategory, deleteMedia,
  setQuestionStatus, publishAllQuestions, assignQuestionRound, setNormalPlayMode,
} from "@/lib/server/authoring"

// GET /api/competitions/[id]/authoring — full authoring state (staff only)
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { id: rawParam } = await params
  // ?event= may carry the short event CODE — resolve and use the internal id
  const compResolved = await resolveCompetition(rawParam)
  if (!compResolved) return jsonError("NOT_FOUND", "Event not found.", 404)
  const competitionId = compResolved.id

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER", "JUDGE"])
  if (!role.ok) return jsonError(role.code, role.message, 403)
  const data = await listAuthoring(competitionId)
  // 2026-12-02: the NORMAL module's play mode + both module states — the
  // bank tab renders the mode selector and gates switching on liveness
  const normalModule = await db.moduleRun.findUnique({
    where: { competitionId_type: { competitionId, type: "NORMAL" } },
    select: { state: true, config: true },
  })
  const normalCfg = normalModule ? (JSON.parse(normalModule.config || "{}") as Record<string, unknown>) : {}
  return NextResponse.json({
    normalPlayMode: normalCfg.playMode === "allinone" ? "allinone" : "rounds",
    normalModuleState: normalModule?.state ?? "idle",
    categories: data.categories,
    rounds: data.rounds.map((r) => ({
      id: r.id, moduleId: r.moduleId, logicalId: r.logicalId,
      title: r.title, titleNp: r.titleNp, type: r.type, ord: r.ord,
      enabled: r.enabled, selectionMode: r.selectionMode, turnOrder: r.turnOrder,
      config: JSON.parse(r.config),
      categoryIds: r.categoryLinks.map((l) => l.categoryId),
      questionCount: r.questions.length,
    })),
    questions: data.questions.map((q) => ({
      id: q.id, logicalId: q.logicalId, moduleId: q.moduleId, roundId: q.roundId,
      type: q.type, format: q.format, status: q.status, revision: q.revision,
      order: q.order, prompt: q.prompt, promptNp: q.promptNp,
      answer: q.answer, answerNp: q.answerNp, points: q.points,
      categoryId: q.categoryId, categoryName: q.categoryRef?.name ?? q.category,
      explanation: q.explanation,
      options: q.options ? JSON.parse(q.options) : null,
      correctIndex: q.correctIndex,
      meta: JSON.parse(q.meta),
      media: q.media.map((m) => ({
        mediaId: m.mediaId, url: `/api/media/${m.mediaId}`,
        kind: m.media.kind, mime: m.media.mimeType,
        caption: m.caption, ord: m.ord,
      })),
    })),
    media: data.media.map((m) => ({ ...m, url: `/api/media/${m.id}` })),
  })
}

interface Body {
  op: "createRound" | "updateRound" | "duplicateRound" | "reorderRounds"
    | "createQuestion" | "updateQuestion" | "retireQuestion" | "deleteQuestion"
    | "deleteRound" | "createCategory" | "updateCategory" | "deleteCategory" | "deleteMedia"
    | "setQuestionStatus" | "publishAllQuestions" | "assignQuestionRound"
    | "setNormalPlayMode"
  roundId?: string
  questionId?: string
  moduleId?: string
  status?: "draft" | "published"
  round?: Parameters<typeof createRound>[2]
  patch?: Record<string, unknown>
  question?: Parameters<typeof createQuestion>[1]
  orderedIds?: string[]
  logicalId?: string
  name?: string
  nameNp?: string
  categoryId?: string
  mediaId?: string
  playMode?: "rounds" | "allinone"
}

function fail(e: unknown) {
  if (e instanceof DomainError) {
    return jsonError(e.code, e.message, e.status)
  }
  console.error("authoring failed", e)
  return jsonError("INTERNAL", "Something went wrong.", 500)
}

// POST /api/competitions/[id]/authoring — authoring operations (host/owner)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { id: rawParam } = await params
  // ?event= may carry the short event CODE — resolve and use the internal id
  const compResolved = await resolveCompetition(rawParam)
  if (!compResolved) return jsonError("NOT_FOUND", "Event not found.", 404)
  const competitionId = compResolved.id

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const body = await readBody<Body>(req)
  if (!body?.op) return jsonError("VALIDATION", "op is required.", 400)

  try {
    // R1 (F-05b): EVERY authoring op is audited — the route previously wrote
    // zero audit entries, so question/round/category changes (including
    // deletes) left no forensic trail. Each case yields `data`; the shared
    // exit appends the audit row and returns the envelope.
    let data: unknown = null
    switch (body.op) {
      case "createRound": {
        if (!body.moduleId || !body.round) return jsonError("VALIDATION", "moduleId and round are required.", 400)
        const r = await createRound(competitionId, body.moduleId, body.round)
        data = { id: r.id, logicalId: r.logicalId }
        break
      }
      case "updateRound": {
        if (!body.roundId || !body.patch) return jsonError("VALIDATION", "roundId and patch are required.", 400)
        const r = await updateRound(competitionId, body.roundId, body.patch as never)
        data = { id: r.id }
        break
      }
      case "duplicateRound": {
        if (!body.roundId) return jsonError("VALIDATION", "roundId is required.", 400)
        const r = await duplicateRound(competitionId, body.roundId)
        data = { id: r.id }
        break
      }
      case "reorderRounds": {
        if (!body.moduleId || !body.orderedIds) return jsonError("VALIDATION", "moduleId and orderedIds are required.", 400)
        await reorderRounds(competitionId, body.moduleId, body.orderedIds)
        data = { reordered: body.orderedIds.length }
        break
      }
      case "createQuestion": {
        if (!body.question) return jsonError("VALIDATION", "question is required.", 400)
        const q = await createQuestion(competitionId, body.question)
        data = { id: q.id, logicalId: q.logicalId }
        break
      }
      case "updateQuestion": {
        if (!body.questionId || !body.patch) return jsonError("VALIDATION", "questionId and patch are required.", 400)
        const q = await updateQuestion(competitionId, body.questionId, body.patch as never)
        data = { id: q.id, revision: q.revision }
        break
      }
      case "createCategory": {
        if (!body.logicalId || !body.name) return jsonError("VALIDATION", "logicalId and name are required.", 400)
        const c = await createCategory(competitionId, body.logicalId, body.name, body.nameNp)
        data = { id: c.id }
        break
      }
      case "updateCategory": {
        if (!body.categoryId || !body.name) return jsonError("VALIDATION", "categoryId and name are required.", 400)
        const c = await updateCategory(competitionId, body.categoryId, body.name, body.nameNp)
        data = { id: c.id }
        break
      }
      case "deleteCategory": {
        if (!body.categoryId) return jsonError("VALIDATION", "categoryId is required.", 400)
        data = await deleteCategory(competitionId, body.categoryId)
        break
      }
      case "retireQuestion": {
        if (!body.questionId) return jsonError("VALIDATION", "questionId is required.", 400)
        data = await retireQuestion(competitionId, body.questionId)
        break
      }
      case "deleteQuestion": {
        if (!body.questionId) return jsonError("VALIDATION", "questionId is required.", 400)
        data = await deleteQuestion(competitionId, body.questionId)
        break
      }
      case "deleteRound": {
        if (!body.roundId) return jsonError("VALIDATION", "roundId is required.", 400)
        data = await deleteRound(competitionId, body.roundId)
        break
      }
      case "deleteMedia": {
        if (!body.mediaId) return jsonError("VALIDATION", "mediaId is required.", 400)
        data = await deleteMedia(competitionId, body.mediaId)
        break
      }
      case "setQuestionStatus": {
        if (!body.questionId || !body.status) return jsonError("VALIDATION", "questionId and status are required.", 400)
        data = await setQuestionStatus(competitionId, body.questionId, body.status)
        break
      }
      case "publishAllQuestions": {
        if (!body.moduleId) return jsonError("VALIDATION", "moduleId is required.", 400)
        data = await publishAllQuestions(competitionId, body.moduleId)
        break
      }
      case "assignQuestionRound": {
        if (!body.questionId) return jsonError("VALIDATION", "questionId is required.", 400)
        data = await assignQuestionRound(competitionId, body.questionId, body.roundId ?? null)
        break
      }
      // 2026-12-02: the Normal quiz's play mode — rounds-wise or all-in-one
      case "setNormalPlayMode": {
        if (body.playMode !== "rounds" && body.playMode !== "allinone") {
          return jsonError("VALIDATION", "playMode must be rounds or allinone.", 400)
        }
        data = await setNormalPlayMode(competitionId, body.playMode)
        break
      }
      default:
        return jsonError("UNKNOWN_OP", `Unknown op: ${body.op}`, 400)
    }
    await audit({
      competitionId,
      actorUserId: session.user.id,
      action: `authoring.${body.op}`,
      entity: body.questionId ? `Question:${body.questionId}` : body.roundId ? `Round:${body.roundId}` : body.categoryId ? `Category:${body.categoryId}` : undefined,
      detail: { op: body.op, data },
    })
    return NextResponse.json({ ok: true, data })
  } catch (e) {
    return fail(e)
  }
}
