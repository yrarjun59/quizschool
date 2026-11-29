import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { jsonError, readJson, sameOrigin, sessionCookie, isSecureRequest, audit, getSession, clearedSessionCookie } from "@/lib/server/auth"
import { DomainError } from "@/lib/server/competition"
import { redeemCode, normalizeCode, previewCode, findEventByCode } from "@/lib/server/access-codes"

// -----------------------------------------------------------------------
// POST /api/join — public access-code redemption.
// Body: { competitionId | eventCode, code, schoolName? }.
// School-bound codes (generated from the imported roster) capture the
// school identity from the code itself — no school name is typed. The
// optional schoolName is only a desk label for bound codes.
// Throttled per source; generic invalid/expired/used errors (no enumeration).
// Success sets the HttpOnly SameSite session cookie (Secure on HTTPS) and
// returns the authorized role/school — never the code again.
// -----------------------------------------------------------------------

const globalForJoin = globalThis as unknown as {
  qsJoinThrottle: Map<string, { count: number; resetAt: number }> | undefined
}
const throttle = (globalForJoin.qsJoinThrottle ??= new Map())

function throttleKey(req: NextRequest, code: string): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local"
  return `${ip}:${(code || "").slice(0, 4)}` // per-source + per-code-prefix budget
}

function checkThrottle(key: string): { ok: boolean; retryAfterSec: number } {
  const now = Date.now()
  const entry = throttle.get(key)
  if (!entry || entry.resetAt < now) {
    throttle.set(key, { count: 1, resetAt: now + 60_000 })
    return { ok: true, retryAfterSec: 0 }
  }
  entry.count++
  // 10 attempts per minute per source+code — a classroom NAT sharing one IP
  // is not penalized as a whole (each code has its own budget)
  if (entry.count > 10) {
    return { ok: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) }
  }
  return { ok: true, retryAfterSec: 0 }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)

  const body = await readJson<{
    op?: "join" | "leave"
    competitionId?: string
    eventCode?: string
    code?: string
    schoolName?: string
  } & { payload?: { op?: "join" | "leave"; competitionId?: string; eventCode?: string; code?: string; schoolName?: string } }>(req)
  const p = body?.payload ?? body

  // ---- participant LEAVE (school withdraws before the event starts) -----
  if (p?.op === "leave") {
    const session = await getSession(req)
    if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
    if (!p.competitionId) return jsonError("VALIDATION", "competitionId is required.", 400)
    const comp = await db.competition.findUnique({ where: { id: p.competitionId } })
    if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
    const membership = await db.membership.findFirst({
      where: { userId: session.user.id, competitionId: comp.id, role: "SCHOOL" },
    })
    if (!membership?.schoolId) {
      return jsonError("FORBIDDEN_ROLE", "You are not a school participant in this event.", 403)
    }
    if (!["draft", "prepared", "lobby"].includes(comp.lifecycle)) {
      return jsonError("INVALID_STATE", "The event has already started — leaving is no longer possible.", 409)
    }
    // safety: once ANY answer exists, the participation is part of the record
    const attemptCount = await db.normalAttempt.count({ where: { schoolId: membership.schoolId } })
    const responseCount = await db.quickResponse.count({ where: { schoolId: membership.schoolId } })
    if (attemptCount > 0 || responseCount > 0) {
      return jsonError("INVALID_STATE", "Answers already recorded — leaving is disabled.", 409)
    }
    await db.school.delete({ where: { id: membership.schoolId } }) // cascels codes/leases/registry/lobby state
    await db.user.delete({ where: { id: session.user.id } }) // dev device user; cascels memberships + sessions
    await audit({
      competitionId: comp.id,
      actorUserId: session.user.id,
      action: "school.leave",
      detail: { event: comp.code },
    })
    const res = NextResponse.json({ ok: true, data: { left: true } })
    res.cookies.set(clearedSessionCookie())
    return res
  }

  if (!p?.code) {
    return jsonError("VALIDATION", "Access code is required.", 400)
  }

  const t = checkThrottle(throttleKey(req, String(p.code)))
  if (!t.ok) {
    return NextResponse.json(
      { error: { code: "TOO_MANY_ATTEMPTS", message: "Too many attempts. Wait a moment and try again." } },
      { status: 429, headers: { "retry-after": String(t.retryAfterSec) } }
    )
  }

  // resolve the event: the CODE itself identifies the event (primary path —
  // no event picker on the join screen); explicit id/eventCode still win
  // (display QR links carry them), and a single joinable event stays the
  // last-resort default for single-event venues
  let competitionId = p.competitionId ?? null
  if (!competitionId && p.eventCode) {
    const comp = await db.competition.findUnique({ where: { code: p.eventCode.toUpperCase() } })
    competitionId = comp?.id ?? null
  }
  if (!competitionId) {
    competitionId = await findEventByCode(normalizeCode(String(p.code)))
  }
  if (!competitionId) {
    const joinable = await db.competition.findMany({
      where: { lifecycle: { in: ["prepared", "lobby", "running", "paused"] } },
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: 2,
    })
    if (joinable.length === 1) competitionId = joinable[0].id
  }
  if (!competitionId) {
    return jsonError("NOT_FOUND", "No event matches this code right now.", 404)
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? null
  const userAgent = req.headers.get("user-agent")

  try {
    const result = await redeemCode({
      competitionId,
      code: normalizeCode(String(p.code)), // lowercase auto-uppercased
      schoolName: p.schoolName ?? "", // optional: bound codes carry the school
      ip,
      userAgent,
    })

    // set the opaque session cookie (HttpOnly, SameSite=Lax, Secure on HTTPS)
    const cookie = sessionCookie(result.sessionToken, isSecureRequest(req))
    const res = NextResponse.json({
      ok: true,
      data: {
        competition: result.competition,
        role: result.role,
        schoolId: result.schoolId,
        displayName: result.displayName,
        requiresApproval: result.requiresApproval,
        accessExpiresAt: result.accessExpiresAt,
      },
    })
    res.cookies.set(cookie)
    return res
  } catch (e) {
    if (e instanceof DomainError) {
      await audit({
        competitionId,
        actorUserId: null,
        action: "accessCode.redeemFailed",
        ok: false,
        detail: { code: e.code },
      }).catch(() => {})
      return jsonError(e.code, e.message, e.status)
    }
    console.error("join failed", e)
    return jsonError("INTERNAL", "Could not join. Try again.", 500)
  }
}

// GET /api/join — two public reads:
//   • plain: list joinable events (code: name) for the join screen and the
//     public display. Only id/name are exposed — no codes, no scores.
//   • ?code=XXXX: read-only PREVIEW of an access code — the fill board
//     shows the school identity while the code is typed. Never redeems,
//     never mutates; reveals only what the billboard already shows.
export async function GET(req: NextRequest) {
  const codeParam = req.nextUrl.searchParams.get("code")
  if (codeParam) {
    const preview = await previewCode({
      competitionId: req.nextUrl.searchParams.get("event"),
      code: codeParam,
    })
    return NextResponse.json({ preview })
  }
  const comps = await db.competition.findMany({
    where: { lifecycle: { in: ["prepared", "lobby", "running", "paused"] } },
    select: { id: true, code: true, name: true, nameNp: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  })
  return NextResponse.json({ events: comps })
}
