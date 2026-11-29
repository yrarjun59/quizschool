import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession } from "@/lib/server/auth"

export const dynamic = "force-dynamic"

// -----------------------------------------------------------------------
// GET /api/auth/door — PUBLIC status endpoint for the landing page.
// Answers two questions without leaking anything sensitive:
//   hostActive — is a management session (admin or platform host) live
//                right now? (the active-host registry: the public page
//                hides the staff sign-in link while management is active)
//   me         — the CALLER's own role when they carry a valid session
//                (drives "Enter" instead of "Staff sign-in" for signed-in
//                admins visiting the public page)
// No names, no usernames, no session counts — just booleans.
// -----------------------------------------------------------------------
export async function GET(req: NextRequest) {
  const now = new Date()
  // "active" = heartbeat-fresh (lastSeen within 2 min), not merely un-expired:
  // a closed admin tab stops polling and frees the seat/door shortly after.
  const seatCutoff = new Date(now.getTime() - 120_000)
  const activeManagement = await db.authSession.count({
    where: {
      revokedAt: null,
      expiresAt: { gt: now },
      lastSeenAt: { gt: seatCutoff },
      user: { active: true, platformRole: { in: ["OWNER", "STAFF", "HOST"] } },
    },
  })
  const session = await getSession(req)
  const me = session
    ? { platformRole: session.user.platformRole as string }
    : null
  return NextResponse.json(
    { hostActive: activeManagement > 0, me },
    { headers: { "cache-control": "no-store" } }
  )
}
