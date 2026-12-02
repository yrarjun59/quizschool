import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { sha256 } from "@/lib/auth-crypto"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole, resolveRoles, requireActiveDesk, DomainError, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import {
  openTurn, participantSelect, hostAssignQuestion, publishQuestion,
  startTimer, recordVerdict, hostChoosePassRecipient, revealAnswer,
  adjustTimer, sweepTimeouts, normalSnapshot,
  markMediaReady, pauseTimer, resumeTimer, resetTimer, endPassingAndReveal,
  setQuestionLimit, nextRound, triggerAnswer, requestHelp,
} from "@/lib/server/normal-engine"
import { withReceipt } from "@/lib/server/receipts"
import { readRuleset } from "@/lib/server/ruleset"
import { resolveCompetition } from "@/lib/server/competition"

// GET /api/competitions/[id]/normal — role-filtered engine snapshot.
// Staff see questionPrivate (expected answer). Schools see the public
// question WITHOUT the answer until reveal. Unauthenticated callers get
// the PUBLIC view (projector display) — same as PRESENTER, no private data.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawParam } = await params
  const comp = await resolveCompetition(rawParam)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  // normalize: ?event= may carry the short event CODE — use the internal id downstream
  const competitionId: string = comp.id

  try {
  const session = await getSession(req)

  // public projector view: no session -> presenter-like read-only snapshot
  if (!session) {
    const snapshot = await normalSnapshot(competitionId, { isStaffView: false, schoolId: null })
    const rules = await readRuleset(competitionId)
    return NextResponse.json({
      ...snapshot,
      viewer: {
        userId: "", roles: [], schoolId: null, isStaffView: false,
        canControl: false, isJudge: false,
      },
      rulesStatus: { status: rules.status, isDemoPolicy: rules.isDemoPolicy },
    })
  }

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { roles, schoolId } = await resolveRoles(user.id, competitionId)
  const isOwner = isPlatformAdmin(user)
  const isPlatformHostUser = isPlatformHost(user)
  if (!isOwner && !isPlatformHostUser && roles.length === 0) {
    // platform PRESENTER accounts hold no membership — allow the public view
    if (user.platformRole !== "PRESENTER") {
      return jsonError("FORBIDDEN_NOT_MEMBER", "Not a member of this event.", 403)
    }
    const snapshot = await normalSnapshot(competitionId, { isStaffView: false, schoolId: null })
    const rules = await readRuleset(competitionId)
    return NextResponse.json({
      ...snapshot,
      viewer: {
        userId: user.id, roles: ["PRESENTER"], schoolId: null, isStaffView: false,
        canControl: false, isJudge: false,
      },
      rulesStatus: { status: rules.status, isDemoPolicy: rules.isDemoPolicy },
    })
  }
  const isStaffView = isOwner || isPlatformHostUser || roles.includes("HOST") || roles.includes("JUDGE")

  // opportunistically sweep expired timers so the snapshot is authoritative
  if (isStaffView) {
    try { await sweepTimeouts(competitionId) } catch { /* non-fatal */ }
  }

  // R1 (F-02): while the event is live, a replaced/revoked/expired desk
  // cannot read its play snapshot (staff and projector views are unaffected)
  if (roles.includes("SCHOOL") && schoolId && !isStaffView && ["running", "paused"].includes(comp.lifecycle)) {
    const deskCookie = req.cookies.get("qs_session")?.value
    await requireActiveDesk(competitionId, schoolId, deskCookie ? sha256(deskCookie) : "")
  }

  const snapshot = await normalSnapshot(competitionId, { isStaffView, schoolId })
  const rules = await readRuleset(competitionId)
  return NextResponse.json({
    ...snapshot,
    viewer: {
      userId: user.id,
      roles,
      schoolId,
      isStaffView,
      canControl: roles.includes("HOST") || isOwner || isPlatformHostUser,
      isJudge: roles.includes("JUDGE"),
    },
    rulesStatus: { status: rules.status, isDemoPolicy: rules.isDemoPolicy },
  })
  } catch (e) {
    // BUG-10 (2026-11-29): an event deleted mid-poll (stale tab) used to
    // surface as a raw 500 — map domain errors (NOT_FOUND from the ruleset
    // guard, etc.) to their proper status instead.
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    throw e
  }
}

interface CmdBody {
  command:
    | "normal.openTurn"
    | "normal.participantSelect"
    | "normal.triggerAnswer"
    | "normal.requestHelp"
    | "normal.hostAssignQuestion"
    | "normal.publish"
    | "normal.startTimer"
    | "normal.verdict"
    | "normal.choosePassRecipient"
    | "normal.reveal"
    | "normal.adjustTimer"
    | "normal.markMediaReady"
    | "normal.pauseTimer"
    | "normal.resumeTimer"
    | "normal.resetTimer"
    | "normal.endPassingAndReveal"
    | "normal.setQuestionLimit"
    | "normal.nextRound"
    | "normal.startRound"
  ownerSchoolId?: string
  roundId?: string | null
  autoPublish?: boolean
  tileNumber?: number
  categoryId?: string
  questionId?: string
  verdict?: "correct" | "incorrect" | "timeout" | "void" | "pass"
  note?: string
  judgeRecommendation?: string
  voidReason?: string
  schoolId?: string
  deltaSeconds?: number
  mediaReady?: boolean
  questionLimit?: number | null
}

// POST /api/competitions/[id]/normal — engine commands with receipts.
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
  const { roles, schoolId: mySchoolId } = await resolveRoles(user.id, competitionId)
  const isOwner = isPlatformAdmin(user)
  const isHost = roles.includes("HOST") || isOwner || isPlatformHost(user)
  const isJudge = roles.includes("JUDGE")
  const isSchool = roles.includes("SCHOOL")
  // R1 (F-02): desk authorization needs THIS browser's cookie hash
  const rawCookie = req.cookies.get("qs_session")?.value
  const sessionTokenHash = rawCookie ? sha256(rawCookie) : ""

  // accept both the standard command envelope {requestId, payload:{...}} and
  // a flat body — the shared client helper always sends the envelope
  const raw = await readJson<(CmdBody & { requestId?: string; payload?: CmdBody }) | null>(req)
  const body: CmdBody | null = raw?.payload?.command ? raw.payload : raw
  const requestId = raw?.requestId ?? (body as CmdBody & { requestId?: string } | null)?.requestId ?? ""
  if (!requestId || !body?.command) {
    return jsonError("VALIDATION", "requestId and command are required.", 400)
  }
  const cmd = body.command

  // participant-only commands — R1 (F-02): both require THIS browser to hold
  // the school's ACTIVE lease (a replaced/revoked desk cannot act even with
  // a valid membership cookie)
  if (cmd === "normal.participantSelect") {
    if (!isSchool || !mySchoolId) return jsonError("FORBIDDEN_ROLE", "School role required.", 403)
    try {
      await requireActiveDesk(competitionId, mySchoolId, sessionTokenHash)
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
    try {
      const r = await withReceipt({
        competitionId, actorUserId: user.id, command: cmd, requestId,
        payload: { tileNumber: body.tileNumber, categoryId: body.categoryId, questionId: body.questionId },
        exec: () => participantSelect({
          competitionId,
          schoolId: mySchoolId,
          tileNumber: body.tileNumber,
          categoryId: body.categoryId,
          questionId: body.questionId,
        }),
      })
      // R1 (F-10): a replayed receipt must not bump the event revision —
      // replay inflation pushed other consoles' expectedRevision stale.
      if (!r.replayed) {
        await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
      }
      return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r.result })
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
  }

  // 2026-12-02: the active school takes the mic — unlocks the host's verdicts
  if (cmd === "normal.triggerAnswer") {
    if (!isSchool || !mySchoolId) return jsonError("FORBIDDEN_ROLE", "School role required.", 403)
    try {
      await requireActiveDesk(competitionId, mySchoolId, sessionTokenHash)
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
    try {
      const r = await withReceipt({
        competitionId, actorUserId: user.id, command: cmd, requestId,
        payload: {},
        exec: () => triggerAnswer(competitionId, mySchoolId),
      })
      if (!r.replayed) {
        await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
      }
      return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r.result })
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
  }

  // A school may ask for help only on its own active desk. The engine pauses
  // the authoritative timer and the staff snapshot carries the request.
  if (cmd === "normal.requestHelp") {
    if (!isSchool || !mySchoolId) return jsonError("FORBIDDEN_ROLE", "School role required.", 403)
    try {
      await requireActiveDesk(competitionId, mySchoolId, sessionTokenHash)
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
    try {
      const r = await withReceipt({
        competitionId, actorUserId: user.id, command: cmd, requestId,
        payload: { schoolId: mySchoolId },
        exec: () => requestHelp(competitionId, mySchoolId),
      })
      if (!r.replayed) {
        await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
        await audit({
          competitionId,
          actorUserId: user.id,
          action: "normal.requestHelp",
          detail: { schoolId: mySchoolId },
        })
      }
      return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r.result })
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
  }

  // judge may ONLY record a recommendation — no flow control
  if (body.judgeRecommendation !== undefined && !isHost) {
    if (!isJudge) return jsonError("FORBIDDEN_ROLE", "Judge or host role required.", 403)
    try {
      const r = await withReceipt({
        competitionId, actorUserId: user.id, command: "normal.judgeRecommend", requestId,
        payload: { judgeRecommendation: body.judgeRecommendation },
        exec: () => recordVerdict({ competitionId, verdict: "pass", judgeRecommendation: body.judgeRecommendation }),
      })
      return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r.result })
    } catch (e) {
      return engineFail(e, competitionId, user.id, cmd)
    }
  }

  // every other command is host/owner only
  if (!isHost) return jsonError("FORBIDDEN_ROLE", "Host role required.", 403)

  try {
    const r = await withReceipt({
      competitionId, actorUserId: user.id, command: cmd, requestId,
      payload: body,
      exec: async () => {
        switch (cmd) {
          case "normal.openTurn":
            // ownerSchoolId optional: the engine auto-advances the rotation.
            // autoPublish (2026-12-02): the cockpit always asks in the same
            // stroke — the separate Ask/Swap step is gone.
            return openTurn({
              competitionId,
              ownerSchoolId: body.ownerSchoolId ?? null,
              roundId: body.roundId ?? null,
              autoPublish: body.autoPublish ?? false,
            })
          case "normal.hostAssignQuestion":
            if (!body.questionId) throw new DomainError("VALIDATION", "questionId is required.", 400)
            return hostAssignQuestion(competitionId, body.questionId)
          case "normal.publish":
            return publishQuestion(competitionId)
          case "normal.startTimer":
            return startTimer(competitionId)
          case "normal.verdict":
            if (!body.verdict) throw new DomainError("VALIDATION", "verdict is required.", 400)
            return recordVerdict({
              competitionId,
              verdict: body.verdict,
              note: body.note,
              voidReason: body.voidReason,
            })
          case "normal.choosePassRecipient":
            if (!body.schoolId) throw new DomainError("VALIDATION", "schoolId is required.", 400)
            return hostChoosePassRecipient(competitionId, body.schoolId)
          case "normal.reveal":
            return revealAnswer(competitionId)
          case "normal.adjustTimer":
            if (typeof body.deltaSeconds !== "number") throw new DomainError("VALIDATION", "deltaSeconds is required.", 400)
            return adjustTimer(competitionId, body.deltaSeconds)
          case "normal.markMediaReady":
            return markMediaReady(competitionId, body.mediaReady ?? true)
          case "normal.pauseTimer":
            return pauseTimer(competitionId)
          case "normal.resumeTimer":
            return resumeTimer(competitionId)
          case "normal.resetTimer":
            return resetTimer(competitionId)
          case "normal.endPassingAndReveal":
            return endPassingAndReveal(competitionId)
          case "normal.setQuestionLimit":
            return setQuestionLimit(competitionId, body.questionLimit ?? null)
          case "normal.nextRound":
          case "normal.startRound":
            // round-based flow: START a round — any unfinished round may be
            // picked (roundId), but a started round must finish first
            return nextRound(competitionId, body.roundId ?? null)
          default:
            throw new DomainError("UNKNOWN_COMMAND", `Unknown command: ${cmd}`, 400)
        }
      },
    })
    // R1 (F-10): skip the revision bump on replays
    if (!r.replayed) {
      await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
    }
    await audit({
      competitionId,
      actorUserId: user.id,
      action: cmd,
      detail: { replayed: r.replayed },
    })
    return NextResponse.json({ ok: true, requestId, replayed: r.replayed, data: r.result })
  } catch (e) {
    return engineFail(e, competitionId, user.id, cmd)
  }
}

function engineFail(e: unknown, competitionId: string, actorUserId: string, cmd: string) {
  if (e instanceof DomainError) {
    void audit({ competitionId, actorUserId, action: cmd, ok: false, detail: { code: e.code } })
    return jsonError(e.code, e.message, e.status)
  }
  const err = e as { code?: string; message?: string; status?: number }
  if (err?.code && err?.status) {
    return jsonError(err.code, err.message ?? "error", err.status)
  }
  console.error("engine command failed", cmd, e)
  return jsonError("INTERNAL", "Something went wrong.", 500)
}
