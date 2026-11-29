import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { competitionDetail, isPlatformAdmin, isPlatformHost, resolveCompetition } from "@/lib/server/competition"

// GET /api/competitions/[id] — role-filtered snapshot.
// Staff (OWNER/HOST/JUDGE) see full school/lease/audit-level fields.
// SCHOOL sees the event but no lease-holder identities.
// PRESENTER gets a read-only public view.
// Unauthenticated callers get a PUBLIC view (projector display / access-code
// screen): lifecycle, event identity and school readiness only — no leases,
// no viewer roles. This keeps the public display working without a login.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // ?event= may carry the short CODE — use the resolved internal id downstream
  const id = comp.id

  const session = await getSession(req)

  // ----- public (unauthenticated) view for the projector display -----
  if (!session) {
    const schools = await db.school.findMany({
      where: { competitionId: id },
      include: { lobbyStates: true, deviceLeases: { where: { status: "ACTIVE" } } },
      orderBy: { code: "asc" },
    })
    const now = Date.now()
    return NextResponse.json({
      runId: comp.id,
      revision: comp.version,
      serverNow: new Date().toISOString(),
      public: true,
      competition: {
        id: comp.id,
        code: comp.code,
        name: comp.name,
        nameNp: comp.nameNp,
        mode: comp.mode,
        lifecycle: comp.lifecycle,
        version: comp.version,
        approvals: {},
        createdAt: comp.createdAt.toISOString(),
        startedAt: comp.startedAt?.toISOString() ?? null,
        finishedAt: comp.finishedAt?.toISOString() ?? null,
        schoolCount: schools.length,
        readyCount: schools.filter((s) => s.lobbyStates[0]?.ready).length,
        schools: schools.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          nameNp: s.nameNp,
          location: s.location,
          eligible: s.eligible,
          ready: s.lobbyStates[0]?.ready ?? false,
          readyAt: s.lobbyStates[0]?.readyAt?.toISOString() ?? null,
          online:
            !!s.deviceLeases[0] &&
            now - s.deviceLeases[0].lastSeenAt.getTime() < 15_000,
          leasedTo: null,
        })),
        modules: [],
        questionCounts: { normal: 0, quick: 0 },
        myRole: null,
        mySchoolId: null,
      },
      viewer: {
        userId: "",
        username: "",
        isOwner: false,
        roles: [],
        isStaffView: false,
        canControl: false,
      },
    })
  }

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const isAdmin = isPlatformAdmin(user)
  // 2026-12-02: a platform HOST account inspects every event too
  const isPlatformStaff = isAdmin || isPlatformHost(user)
  const memberships = await db.membership.findMany({
    where: { userId: user.id, competitionId: id },
  })
  const roles = memberships.map((m) => m.role)
  // the admin and platform hosts may inspect any event; everyone else needs
  // a membership
  if (!isPlatformStaff && roles.length === 0) {
    return jsonError("FORBIDDEN_NOT_MEMBER", "You are not a member of this event.", 403)
  }

  const isStaffView = isPlatformStaff || roles.includes("HOST") || roles.includes("JUDGE")
  const detail = await competitionDetail(comp, { userId: user.id, isStaffView })

  // NOTE: question answers are NEVER part of any snapshot; they exist only
  // inside command results addressed to the specific host action.
  return NextResponse.json({
    runId: comp.id,
    revision: comp.version,
    serverNow: new Date().toISOString(),
    competition: detail,
    viewer: {
      userId: user.id,
      username: user.username,
      isOwner: isAdmin,
      roles,
      isStaffView,
      canControl: roles.includes("HOST") || isPlatformStaff,
    },
  })
}
