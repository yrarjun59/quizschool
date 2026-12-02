import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { resolveCompetition, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"

// GET /api/competitions/[id]/questions?module=NORMAL|QUICK
// HOST/JUDGE see full items including the private answer and correct key.
// SCHOOL/PRESENTER get 403 in this batch (engines not built; no need to expose
// question data to participants yet — the lobby flow does not require it).
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // normalize: ?event= may carry the short event CODE — use the internal id downstream
  const competitionId: string = comp.id

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const memberships = await db.membership.findMany({
    where: { userId: user.id, competitionId },
  })
  const roles = memberships.map((m) => m.role)
  const isStaff = isPlatformAdmin(user) || isPlatformHost(user) || roles.includes("HOST") || roles.includes("JUDGE")
  if (!isStaff) {
    return jsonError(
      "FORBIDDEN_ROLE",
      "Question bank is host/judge only in this batch. Participants receive questions live during play.",
      403
    )
  }

  const moduleType = req.nextUrl.searchParams.get("module") === "QUICK" ? "QUICK" : "NORMAL"
  const questions = await db.question.findMany({
    where: { competitionId, type: moduleType },
    orderBy: { order: "asc" },
  })

  return NextResponse.json({
    module: moduleType,
    questions: questions.map((q) => ({
      id: q.id,
      order: q.order,
      prompt: q.prompt,
      promptNp: q.promptNp,
      answer: q.answer, // private — staff-only response
      answerNp: q.answerNp,
      category: q.category,
      explanation: q.explanation,
      points: q.points,
      mediaKind: q.mediaKind,
      mediaUrl: q.mediaUrl,
      mediaCaption: q.mediaCaption,
      options: q.options ? JSON.parse(q.options) : null,
      correctIndex: q.correctIndex,
    })),
  })
}
