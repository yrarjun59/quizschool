import { NextRequest, NextResponse } from "next/server"
import { getSession, jsonError, readJson, sameOrigin } from "@/lib/server/auth"
import { requireRole, DomainError , resolveCompetition } from "@/lib/server/competition"
import { generateCodes, listCodes, extendAccess } from "@/lib/server/access-codes"

// POST /api/competitions/[id]/codes — generate a batch of school codes or
// extend device access (staff). Codes are visible on the /access-codes
// projector screen (codePlain) — that is how participants join.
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

  const body = await readJson<{
    op: "generate" | "extend"
    count?: number
    minutes?: number
  } & { payload?: { op?: string; count?: number; minutes?: number } }>(req)
  const p = body?.payload?.op ? body.payload : body
  if (!p?.op) return jsonError("VALIDATION", "op is required.", 400)

  try {
    if (p.op === "generate") {
      const count = Number(p.count ?? 50)
      if (!Number.isFinite(count) || count < 1 || count > 200) {
        return jsonError("VALIDATION", "count must be 1–200.", 400)
      }
      const r = await generateCodes({
        competitionId,
        actorUserId: session.user.id,
        count,
      })
      return NextResponse.json({ ok: true, data: r })
    }
    if (p.op === "extend") {
      const minutes = Number(p.minutes ?? 30)
      const r = await extendAccess(competitionId, session.user.id, minutes)
      return NextResponse.json({ ok: true, data: r })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${p.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("codes op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}

// GET /api/competitions/[id]/codes — the full code sheet (codePlain +
// redemption status + school name) for the /access-codes projector screen.
// Host/owner/presenter only.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawParam } = await params
  // ?event= may carry the short event CODE — resolve and use the internal id
  const compResolved = await resolveCompetition(rawParam)
  if (!compResolved) return jsonError("NOT_FOUND", "Event not found.", 404)
  const competitionId = compResolved.id

  // PUBLIC READ (?public=1, no session): the audience projector shows the
  // issued codes so participants can copy them onto /join — that is the
  // billboard's purpose, the room reads these codes off the screen anyway.
  // Deliberately narrow: only while the event is PRE-START
  // (draft/prepared/lobby), only status:"issued" SCHOOL codes (code +
  // school name — never hashes, never redeemed/revoked/expired rows), plus
  // the count totals. Once the event starts the public read serves an
  // empty sheet — nothing leaks mid-quiz.
  const publicView = req.nextUrl.searchParams.get("public") === "1"
  const session = await getSession(req)
  if (!session) {
    if (!publicView) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
    if (!["draft", "prepared", "lobby"].includes(compResolved.lifecycle)) {
      // started or over — the billboard phase is over, serve nothing
      return NextResponse.json({
        public: true,
        codes: [],
        totals: { total: 0, redeemed: 0, available: 0 },
      })
    }
    const sheet = await listCodes(competitionId)
    const issued = sheet.codes.filter((c) => c.status === "issued")
    return NextResponse.json({
      public: true,
      codes: issued.map((c) => ({ id: c.id, code: c.code, schoolName: c.schoolName })),
      totals: {
        total: sheet.totals.total,
        redeemed: sheet.totals.redeemed,
        available: issued.length,
      },
    })
  }

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER", "PRESENTER"])
  if (!role.ok) {
    if (role.code === "FORBIDDEN_NOT_MEMBER") {
      // platform PRESENTER accounts have no membership — allow the public screen
      const user = await (await import("@/lib/db")).db.user.findUnique({
        where: { id: session.user.id },
      })
      if (user?.platformRole === "PRESENTER") {
        const sheet = await listCodes(competitionId)
        return NextResponse.json(sheet)
      }
    }
    return jsonError(role.code, role.message, 403)
  }
  const sheet = await listCodes(competitionId)
  return NextResponse.json(sheet)
}
