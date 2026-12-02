import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { resolveRoles, resolveCompetition, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import { computeStats } from "@/lib/server/stats"

// -----------------------------------------------------------------------
// GET /api/competitions/[id]/stats — participant statistics.
// Staff (host/owner/judge): every school's rows. SCHOOL role: own row +
// totals only (no peer breakdowns). Unauthenticated: 401.
// -----------------------------------------------------------------------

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

  const isOwner = isPlatformAdmin(user)
  const { roles, schoolId } = await resolveRoles(user.id, competitionId)
  const isStaff = isOwner || isPlatformHost(user) || roles.includes("HOST") || roles.includes("JUDGE")
  if (!isStaff && !roles.includes("SCHOOL")) {
    return jsonError("FORBIDDEN_NOT_MEMBER", "Not a member of this event.", 403)
  }

  const stats = await computeStats(competitionId)

  // school devices see their own row + totals + hardest questions; staff
  // see the full table
  const scoped = isStaff
    ? stats
    : {
        ...stats,
        schools: stats.schools.filter((s) => s.schoolId === schoolId),
      }

  return NextResponse.json(scoped)
}
