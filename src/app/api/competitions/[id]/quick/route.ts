import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { sha256 } from "@/lib/auth-crypto"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole, resolveRoles, requireActiveDesk, DomainError, resolveCompetition, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import {
  prepareRun, startRun, restartRun, schoolSnapshot, submitResponse,
  hostSnapshot, finishRun, abortRun, latestRun,
} from "@/lib/server/quick-engine"

// GET /api/competitions/[id]/quick — role-filtered snapshot.
// Schools get ONLY their current question; hosts get the aggregate; the
// projector gets the public aggregate (no individual questions).
// Unauthenticated callers get the PUBLIC aggregate (projector display).
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // normalize: ?event= may carry the short event CODE — use the internal id downstream
  const competitionId: string = comp.id

  const session = await getSession(req)

  // public projector view: no session -> aggregate only, never questions
  if (!session) {
    const snap = await hostSnapshot(competitionId)
    return NextResponse.json({ role: "PRESENTER", ...snap })
  }

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { roles, schoolId } = await resolveRoles(user.id, competitionId)
  const isOwner = isPlatformAdmin(user)
  const isStaff = isOwner || isPlatformHost(user) || roles.includes("HOST") || roles.includes("JUDGE")
  const isPresenter = roles.includes("PRESENTER") || user.platformRole === "PRESENTER"
  if (!isStaff && !isPresenter && !roles.includes("SCHOOL")) {
    return jsonError("FORBIDDEN_NOT_MEMBER", "Not a member of this event.", 403)
  }

  // opportunistically finalize expired runs on staff reads (read the LATEST
  // run — never create one here: a GET must not spawn a fresh pending run
  // after the previous one finished)
  if (isStaff) {
    const run = await latestRun(competitionId)
    if (run && run.state === "active" && run.deadline && run.deadline.getTime() < Date.now()) {
      await finishRun(competitionId).catch(() => {})
    }
  }

  if (roles.includes("SCHOOL") && schoolId) {
    // R1 (F-02): while the event is live, a replaced/revoked/expired desk
    // cannot even read its snapshot — participation requires the ACTIVE
    // lease bound to this browser session.
    if (["running", "paused"].includes(comp.lifecycle)) {
      const rawCookie = req.cookies.get("qs_session")?.value
      try {
        await requireActiveDesk(competitionId, schoolId, rawCookie ? sha256(rawCookie) : "")
      } catch (e) {
        if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
        throw e
      }
    }
    const snap = await schoolSnapshot(competitionId, schoolId)
    return NextResponse.json({ role: "SCHOOL", ...snap })
  }

  // host / judge / projector: aggregate only — no answer keys, no per-question
  const snap = await hostSnapshot(competitionId)
  return NextResponse.json({ role: isStaff ? "STAFF" : "PRESENTER", ...snap })
}

interface CmdBody {
  command: "quick.prepare" | "quick.start" | "quick.finish" | "quick.abort" | "quick.restart" | "quick.submit"
  questionCount?: number
  durationSec?: number
  correctPoints?: number
  wrongPoints?: number
  questionId?: string
  optionId?: string | null
  requestId?: string
}

// POST /api/competitions/[id]/quick — engine commands.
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
  // normalize: ?event= may carry the short event CODE — use the internal id downstream
  const competitionId: string = comp.id

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { roles, schoolId } = await resolveRoles(user.id, competitionId)
  const isOwner = isPlatformAdmin(user)
  const isHost = isOwner || isPlatformHost(user) || roles.includes("HOST")

  const raw = await readJson<(CmdBody & { requestId?: string; payload?: CmdBody }) | null>(req)
  const body = raw?.payload?.command ? raw.payload : raw
  const requestId = raw?.requestId ?? body?.requestId ?? ""
  if (!requestId || !body?.command) {
    return jsonError("VALIDATION", "requestId and command are required.", 400)
  }
  const cmd = body.command

  // the ONLY school command: submit (answer or pass)
  if (cmd === "quick.submit") {
    if (!roles.includes("SCHOOL") || !schoolId) {
      return jsonError("FORBIDDEN_ROLE", "School role required.", 403)
    }
    // R1 (F-02): submitting requires THIS browser to hold the school's
    // ACTIVE lease with a non-revoked, unexpired registry row. Membership
    // alone is not enough — a replaced/revoked device's stale cookie used to
    // keep answering until its 12 h session expired (R0 evidence).
    const rawCookie = req.cookies.get("qs_session")?.value
    try {
      await requireActiveDesk(competitionId, schoolId, rawCookie ? sha256(rawCookie) : "")
    } catch (e) {
      if (e instanceof DomainError) {
        void audit({ competitionId, actorUserId: user.id, action: cmd, ok: false, detail: { code: e.code } })
        return jsonError(e.code, e.message, e.status)
      }
      throw e
    }
    if (!body.questionId) return jsonError("VALIDATION", "questionId is required.", 400)
    try {
      const r = await submitResponse({
        competitionId,
        schoolId,
        questionId: body.questionId,
        optionId: body.optionId ?? null,
        requestId,
      })
      return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r })
    } catch (e) {
      return fail(e, competitionId, user.id, cmd)
    }
  }

  // everything else is host-only
  if (!isHost) return jsonError("FORBIDDEN_ROLE", "Host role required.", 403)

  try {
    let data: unknown
    switch (cmd) {
      case "quick.prepare":
        data = await prepareRun(competitionId, {
          questionCount: body.questionCount,
          durationSec: body.durationSec,
          correctPoints: body.correctPoints,
          wrongPoints: body.wrongPoints,
        })
        break
      case "quick.start":
        data = await startRun(competitionId)
        break
      case "quick.finish":
        data = await finishRun(competitionId)
        break
      case "quick.restart":
        data = await restartRun(competitionId)
        break
      case "quick.abort":
        data = await abortRun(competitionId)
        break
      default:
        return jsonError("UNKNOWN_COMMAND", `Unknown command: ${cmd}`, 400)
    }
    await audit({ competitionId, actorUserId: user.id, action: cmd, detail: { replayed: false } })
    return NextResponse.json({ ok: true, requestId, data })
  } catch (e) {
    return fail(e, competitionId, user.id, cmd)
  }
}

function fail(e: unknown, competitionId: string, actorUserId: string, cmd: string) {
  // R1 (F-12/G-12 defense-in-depth): two concurrent same-school submits of
  // the same question both pass the pre-transaction current-question check;
  // the second insert hits @@unique(runId, schoolId, questionId). Map the
  // P2002 to a clean 409 instead of a raw 500 — the answer was counted once.
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    return jsonError("STALE_QUESTION", "That answer was already recorded — each question scores exactly once.", 409)
  }
  if (e instanceof DomainError) {
    void audit({ competitionId, actorUserId, action: cmd, ok: false, detail: { code: e.code } })
    return jsonError(e.code, e.message, e.status)
  }
  console.error("quick command failed", cmd, e)
  return jsonError("INTERNAL", "Something went wrong.", 500)
}
