import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { browseAudit } from "@/lib/server/audit-admin"
import { isPlatformAdmin } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// GET /api/admin/audit — browse the audit log (OWNER only).
// Query params: competitionId, action, actorUserId, ok, since, until,
// search, page, pageSize. Returns rows + facets for the filter UI.
// -----------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  if (!isPlatformAdmin(user)) {
    return jsonError("FORBIDDEN_ROLE", "Admin role required to browse the audit log.", 403)
  }

  const sp = req.nextUrl.searchParams
  const okParam = sp.get("ok")
  const page = await browseAudit({
    competitionId: sp.get("competitionId"),
    action: sp.get("action"),
    actorUserId: sp.get("actorUserId"),
    ok: okParam === null || okParam === "" ? null : okParam === "true",
    since: sp.get("since"),
    until: sp.get("until"),
    search: sp.get("search"),
    page: Number(sp.get("page") || 1),
    pageSize: Number(sp.get("pageSize") || 50),
  })
  return NextResponse.json(page)
}
