import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { sha256 } from "@/lib/auth-crypto"
import {
  audit,
  clearedSessionCookie,
  getSession,
  jsonError,
  sameOrigin,
} from "@/lib/server/auth"

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (session) {
    // Batch 16 lock-in: while ANY event the user manages is running or
    // paused, the host/admin stays at the console — finish the event first.
    // (The owner manages every event; staff manage the events they are
    // members of.)
    const user = await db.user.findUnique({ where: { id: session.user.id } })
    const isOwner = user?.platformRole === "OWNER" && user.canProvision === true
    const runningEvents = await db.competition.count({
      where: {
        lifecycle: { in: ["running", "paused"] },
        ...(isOwner
          ? {}
          : { memberships: { some: { userId: session.user.id } } }),
      },
    })
    if (runningEvents > 0) {
      await audit({
        actorUserId: session.user.id,
        action: "auth.logout",
        ok: false,
        detail: { reason: "event_running", runningEvents },
      })
      return jsonError(
        "EVENT_RUNNING",
        `An event is still running (${runningEvents}). Finish it before signing out — your console keeps the event alive.`,
        409
      )
    }
    const raw = req.cookies.get("qs_session")?.value
    if (raw) {
      await db.authSession.update({
        where: { tokenHash: sha256(raw) },
        data: { revokedAt: new Date() },
      })
    }
    await audit({ actorUserId: session.user.id, action: "auth.logout", ok: true })
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set(clearedSessionCookie())
  return res
}
