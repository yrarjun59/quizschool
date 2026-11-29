import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { sha256 } from "@/lib/auth-crypto"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import {
  DomainError,
  cmdHeartbeat,
  cmdModuleReorder,
  cmdSetApprovals,
  cmdSetLifecycle,
  cmdSetReady,
  requireRole,
  resolveCompetition,
} from "@/lib/server/competition"
import type { CommandEnvelope } from "@/lib/types"

interface Payload {
  command: string
  schoolId?: string
  ready?: boolean
  to?: string
  approvals?: { normalEngine?: boolean; quickEngine?: boolean; rules?: boolean; schoolsRegistered?: boolean }
  force?: boolean // schools-registered force-accept ("all local schools are in")
  order?: string[]
  ackedRevision?: number
  focusType?: string
}

// POST /api/competitions/[id]/commands — single typed command endpoint.
// Every mutation goes through here: role check, revision check, audit, result.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // normalize: the param may be the short event CODE (NEP-2026-A) — every
  // downstream lookup needs the internal id
  const competitionId = comp.id

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const isOwner = user.platformRole === "OWNER" && user.canProvision
  const envelope = await readJson<CommandEnvelope<Payload>>(req)
  if (!envelope?.requestId || !envelope.payload?.command) {
    return jsonError("VALIDATION", "Malformed command envelope.", 400)
  }
  const { requestId, expectedRevision } = envelope
  const p = envelope.payload
  // session binding for device-lease commands: identifies THIS browser context
  const rawCookie = req.cookies.get("qs_session")?.value
  const sessionTokenHash = rawCookie ? sha256(rawCookie) : ""
  const ctx = { userId: user.id, competitionId, expectedRevision }

  try {
    let data: unknown = null
    let newVersion: number | undefined

    switch (p.command) {
      case "participant.setReady": {
        const role = await requireRole(user.id, competitionId, ["SCHOOL"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        if (!role.schoolId) return jsonError("NO_SCHOOL", "Your account has no school in this event.", 403)
        if (typeof p.ready !== "boolean") return jsonError("VALIDATION", "ready must be true or false.", 400)
        const r = await cmdSetReady({ ...ctx, schoolId: role.schoolId, sessionTokenHash }, p.ready)
        newVersion = r.newVersion
        break
      }
      case "participant.heartbeat": {
        const role = await requireRole(user.id, competitionId, ["SCHOOL"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        if (!role.schoolId) break
        await cmdHeartbeat({ ...ctx, schoolId: role.schoolId, sessionTokenHash })
        // acknowledgement: record the latest revision this device has applied
        const seenRevision = typeof p.ackedRevision === "number" ? p.ackedRevision : 0
        if (seenRevision > 0) {
          await db.deviceAck.upsert({
            where: { competitionId_schoolId: { competitionId, schoolId: role.schoolId } },
            create: { competitionId, schoolId: role.schoolId, ackedRevision: seenRevision, lastSeenAt: new Date() },
            update: { ackedRevision: seenRevision, lastSeenAt: new Date() },
          })
        }
        break
      }
      case "participant.focusEvent": {
        // best-effort focus telemetry from the participant's browser.
        // 2026-12-02: gated on the event's RUNTIME screen-warning toggle —
        // with the toggle OFF (the default) no violation is recorded at all.
        if (!comp.screenLockEnabled) {
          break
        }
        const role = await requireRole(user.id, competitionId, ["SCHOOL", "JUDGE"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        const type = String(p.focusType ?? "")
        const valid = ["focus_lost", "focus_returned", "hidden", "visible", "fullscreen_exited", "fullscreen_returned"]
        if (!valid.includes(type)) {
          return jsonError("VALIDATION", "Unknown focus event type.", 400)
        }
        const registry = await db.deviceRegistry.findFirst({
          where: { competitionId, lease: { userId: user.id, status: "ACTIVE" } },
        })
        if (registry) {
          const isLost = ["focus_lost", "hidden", "fullscreen_exited"].includes(type)
          await db.deviceRegistry.update({
            where: { id: registry.id },
            data: {
              focusLostCount: isLost ? { increment: 1 } : registry.focusLostCount,
              focusLastEvent: JSON.stringify({ type, at: new Date().toISOString() }),
              focusLastSeen: new Date(),
            },
          })
        }
        break
      }
      case "competition.setLifecycle": {
        const role = await requireRole(user.id, competitionId, ["HOST", "OWNER"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        if (!p.to) return jsonError("VALIDATION", "Target lifecycle is required.", 400)
        const r = await cmdSetLifecycle(ctx, p.to as never)
        newVersion = r.newVersion
        break
      }
      case "competition.setApprovals": {
        // 2026-12-02: hosts confirm the start-readiness approvals too — they
        // are part of running an event; platform identity stays admin-only
        const role = await requireRole(user.id, competitionId, ["HOST", "OWNER"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        if (!p.approvals) return jsonError("VALIDATION", "approvals payload required.", 400)
        const r = await cmdSetApprovals(ctx, p.approvals, { force: p.force === true })
        newVersion = r.newVersion
        break
      }
      case "module.reorder": {
        const role = await requireRole(user.id, competitionId, ["HOST", "OWNER"])
        if (!role.ok) return jsonError(role.code, role.message, 403)
        if (!Array.isArray(p.order) || p.order.length === 0) {
          return jsonError("VALIDATION", "order array required.", 400)
        }
        const r = await cmdModuleReorder(ctx, p.order)
        newVersion = r.newVersion
        break
      }
      default:
        return jsonError("UNKNOWN_COMMAND", `Unknown command: ${p.command}`, 400)
    }

    return NextResponse.json({ ok: true, requestId, newVersion, data })
  } catch (e) {
    if (e instanceof DomainError) {
      await audit({
        competitionId,
        actorUserId: user.id,
        action: p.command,
        ok: false,
        detail: { code: e.code },
      })
      return jsonError(e.code, e.message, e.status)
    }
    console.error("command failed", p.command, e)
    return jsonError("INTERNAL", "Something went wrong. Try again.", 500)
  }
}
