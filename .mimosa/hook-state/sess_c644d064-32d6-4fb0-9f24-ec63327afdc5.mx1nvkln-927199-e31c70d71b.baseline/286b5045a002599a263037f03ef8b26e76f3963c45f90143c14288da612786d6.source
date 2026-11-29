import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole, DomainError, ONLINE_WINDOW_MS , resolveCompetition } from "@/lib/server/competition"
import { renameDevice, setDeviceApproval } from "@/lib/server/access-codes"

// GET /api/competitions/[id]/devices — live device registry (staff only).
// Auto-polled by the host dashboard; contains IP only for staff eyes.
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

  const rows = await db.deviceRegistry.findMany({
    where: { competitionId, approval: { not: "revoked" } },
    orderBy: { joinedAt: "asc" },
    include: { lease: true },
  })
  const now = Date.now()

  return NextResponse.json({
    devices: rows.map((r) => {
      const online = r.lease?.status === "ACTIVE" && now - r.lease.lastSeenAt.getTime() < ONLINE_WINDOW_MS
      const expired = r.accessExpiresAt ? r.accessExpiresAt.getTime() < now : false
      return {
        id: r.id,
        role: r.role,
        schoolId: r.schoolId,
        displayName: r.displayName,
        lastIp: r.lastIp,
        userAgent: r.userAgent,
        codeMask: r.codeMask,
        approval: r.approval,
        joinedAt: r.joinedAt.toISOString(),
        lastSeenAt: r.lease?.lastSeenAt.toISOString() ?? r.lastSeenAt.toISOString(),
        online,
        accessExpiresAt: r.accessExpiresAt?.toISOString() ?? null,
        accessExpired: expired,
        focusLostCount: r.focusLostCount,
        focusLastEvent: r.focusLastEvent ? JSON.parse(r.focusLastEvent) : null,
      }
    }),
    serverNow: new Date().toISOString(),
  })
}

// POST /api/competitions/[id]/devices — host registry actions.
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
    op: "rename" | "approve" | "revoke" | "focusEvent"
    deviceId?: string
    displayName?: string
    approval?: "waiting" | "approved" | "revoked"
    type?: string
  } & { payload?: { op?: string; deviceId?: string; displayName?: string; approval?: string; type?: string } }>(req)
  const p = body?.payload?.op ? body.payload : body
  if (!p?.op || !p?.deviceId) return jsonError("VALIDATION", "op and deviceId are required.", 400)

  try {
    if (p.op === "rename") {
      if (!p.displayName) return jsonError("VALIDATION", "displayName is required.", 400)
      const r = await renameDevice(competitionId, p.deviceId, p.displayName)
      await audit({
        competitionId, actorUserId: session.user.id, action: "device.rename",
        entity: `DeviceRegistry:${p.deviceId}`, detail: { displayName: p.displayName },
      })
      return NextResponse.json({ ok: true, data: r })
    }
    if (p.op === "approve" || p.op === "revoke") {
      const approval = p.op === "approve" ? "approved" : "revoked"
      const r = await setDeviceApproval(competitionId, p.deviceId, approval)
      await audit({
        competitionId, actorUserId: session.user.id, action: `device.${p.op}`,
        entity: `DeviceRegistry:${p.deviceId}`,
      })
      return NextResponse.json({ ok: true, data: r })
    }
    if (p.op === "focusEvent") {
      // participant-posted via commands route normally; host may also log
      return jsonError("FORBIDDEN_ROLE", "Focus events are posted by the device session.", 403)
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${p.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("devices op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}
