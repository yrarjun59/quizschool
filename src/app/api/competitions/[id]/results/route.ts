import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole, resolveRoles, DomainError, resolveCompetition, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import {
  computeResults, releaseResults, releasedResults, correctQuestionKey, resultsCsv,
} from "@/lib/server/results"

// GET /api/competitions/[id]/results
//   staff (host/judge/owner): full operational results
//   everyone else: ONLY the released snapshot (withheld → null)
//   ?csv=1 (staff): UTF-8 CSV download with formula-injection protection
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // normalize: ?event= may carry the short event CODE — use the internal id downstream
  const competitionId: string = comp.id

  // Session 3: ?public=1 serves the released snapshot with no session —
  // the landing page links released results for audiences to open.
  if (req.nextUrl.searchParams.get("public") === "1") {
    const released = await releasedResults(competitionId)
    return NextResponse.json({
      access: "public",
      released,
      competition: { id: comp.id, code: comp.code, name: comp.name },
    })
  }

  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { roles } = await resolveRoles(user.id, competitionId)
  const isStaff = isPlatformAdmin(user) || isPlatformHost(user) || roles.includes("HOST") || roles.includes("JUDGE")

  if (isStaff) {
    if (req.nextUrl.searchParams.get("csv") === "1") {
      const r = await computeResults(competitionId)
      const csv = resultsCsv(r.rows, {
        event: comp.name,
        date: new Date().toISOString().slice(0, 10),
        revision: r.revision,
        note: r.ruleVersionNote,
      }, r.matrix)
      return new NextResponse(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="quizschool-results-${comp.code}.csv"`,
        },
      })
    }
    const r = await computeResults(competitionId)
    return NextResponse.json({ access: "staff", ...r })
  }

  // participants / public: released snapshot only — never premature reveal
  const released = await releasedResults(competitionId)
  return NextResponse.json({ access: "public", released })
}

interface Body {
  op: "release" | "correctKey"
  note?: string
  questionId?: string
  newCorrectIndex?: number
  reason?: string
}

// POST /api/competitions/[id]/results — host-only release + correction.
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

  const body = await readJson<Body & { payload?: Body }>(req)
  const p = body?.payload?.op ? body.payload : body
  if (!p?.op) return jsonError("VALIDATION", "op is required.", 400)

  try {
    if (p.op === "release") {
      const r = await releaseResults(competitionId, session.user.id, p.note)
      return NextResponse.json({ ok: true, data: r })
    }
    if (p.op === "correctKey") {
      if (!p.questionId || typeof p.newCorrectIndex !== "number" || !p.reason) {
        return jsonError("VALIDATION", "questionId, newCorrectIndex and reason are required.", 400)
      }
      const r = await correctQuestionKey({
        competitionId,
        actorUserId: session.user.id,
        questionId: p.questionId,
        newCorrectIndex: p.newCorrectIndex,
        reason: p.reason,
      })
      return NextResponse.json({ ok: true, data: r })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${p.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("results op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}
