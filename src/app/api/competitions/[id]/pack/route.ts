import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import {audit, getSession, jsonError, readBody, sameOrigin} from "@/lib/server/auth"
import { requireRole, DomainError , resolveCompetition } from "@/lib/server/competition"
import { exportPack, previewImport, commitImport } from "@/lib/server/question-pack"
import type { QuestionPack } from "@/lib/server/question-pack"

// GET /api/competitions/[id]/pack — export the canonical question pack.
// CONFIDENTIAL: contains private answers; host/owner only.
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

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)
  const pack = await exportPack(competitionId)
  await audit({
    competitionId,
    actorUserId: session.user.id,
    action: "pack.export",
    detail: { questions: pack.questions.length },
  })
  return new NextResponse(JSON.stringify(pack, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="quizschool-pack-${pack.packId}.json"`,
    },
  })
}

interface Body {
  op: "preview" | "commit"
  pack: QuestionPack
  mode?: "skip_existing" | "new_revision"
}

// POST /api/competitions/[id]/pack — preview or commit an import.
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
  if (!body?.op || !body.pack) return jsonError("VALIDATION", "op and pack are required.", 400)

  try {
    if (body.op === "preview") {
      const preview = await previewImport(competitionId, body.pack)
      return NextResponse.json(preview)
    }
    if (body.op === "commit") {
      const mode = body.mode === "new_revision" ? "new_revision" : "skip_existing"
      // refuse to commit when the preview found invalid rows
      const pre = await previewImport(competitionId, body.pack)
      if (pre.counts.invalid > 0 || pre.errors.length) {
        return jsonError("PACK_INVALID", "Fix invalid rows before committing.", 409)
      }
      // never silently overwrite a locked question or current run question:
      // conflicts are only committed in new_revision mode
      const result = await commitImport(competitionId, session.user.id, body.pack, mode)
      await audit({
        competitionId,
        actorUserId: session.user.id,
        action: "pack.import",
        detail: { ...result, mode },
      })
      return NextResponse.json({ ok: true, data: result })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${body.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("pack op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}
