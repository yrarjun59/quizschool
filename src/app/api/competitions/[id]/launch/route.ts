import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, readJson, sameOrigin, audit } from "@/lib/server/auth"
import {
  requireRole,
  DomainError,
  ONLINE_WINDOW_MS,
  setupChecklist,
  assertStartGates,
  registrationCounts,
  resolveCompetition,
} from "@/lib/server/competition"
import { roundFlow, normalPlayMode, roundsWithoutQuestions } from "@/lib/server/normal-engine"
import { readRuleset } from "@/lib/server/ruleset"

// -----------------------------------------------------------------------
// Competition Launch Center: real health observations, configurable joining
// URL, locally generated QR (no external service), prepare-event checklist,
// open/close lobby, launch (round choice: Normal Quiz or Rapid Fire),
// device ack tracking.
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
  const role = await requireRole(session.user.id, comp.id, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  try {
  const [schools, moduleNormal, moduleQuick, rulesetRow, recentAudit, checklist, regCounts] = await Promise.all([
    db.school.findMany({
      where: { competitionId: comp.id },
      include: {
        lobbyStates: true,
        deviceLeases: { where: { status: "ACTIVE" } },
        deviceAcks: true,
        registryEntries: true,
        issuedAccessCodes: { where: { status: "redeemed" }, select: { id: true } },
      },
      orderBy: { code: "asc" },
    }),
    db.moduleRun.findUnique({ where: { competitionId_type: { competitionId: comp.id, type: "NORMAL" } } }),
    db.moduleRun.findUnique({ where: { competitionId_type: { competitionId: comp.id, type: "QUICK" } } }),
    db.ruleset.findUnique({ where: { competitionId: comp.id } }),
    db.auditLog.findMany({
      where: { competitionId: comp.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { action: true, ok: true, createdAt: true, detail: true },
    }),
    setupChecklist(comp.id),
    registrationCounts(comp.id),
  ])

  const now = Date.now()
  const currentRevision = comp.version

  const schoolStatus = schools.map((s) => {
    const lease = s.deviceLeases[0]
    const ack = s.deviceAcks[0]
    const registry = s.registryEntries.find((r) => r.approval !== "revoked") ?? s.registryEntries[0]
    const online = !!lease && now - lease.lastSeenAt.getTime() < ONLINE_WINDOW_MS
    // freeze-lock telemetry: focus violations seen on this school's desk.
    // focusRecent = a violation landed within the last 3 minutes (live red
    // signal for the host); focusLostCount = total violations this event.
    let focusLastType: string | null = null
    let focusRecent = false
    if (registry?.focusLastEvent) {
      try {
        const ev = JSON.parse(registry.focusLastEvent) as { type?: string; at?: string }
        focusLastType = ev.type ?? null
        focusRecent =
          !!focusLastType &&
          ["focus_lost", "hidden", "fullscreen_exited"].includes(focusLastType) &&
          !!ev.at &&
          now - new Date(ev.at as string).getTime() < 3 * 60_000
      } catch {
        /* malformed telemetry — ignore */
      }
    }
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      eligible: s.eligible,
      ready: s.lobbyStates[0]?.ready ?? false,
      online,
      registered: !!s.registeredAt || !!lease || s.issuedAccessCodes.length > 0,
      // acknowledgement of the latest state revision (separate from presence)
      ackedRevision: ack?.ackedRevision ?? 0,
      ackCurrent: (ack?.ackedRevision ?? 0) >= currentRevision,
      ackLastSeen: ack?.lastSeenAt?.toISOString() ?? null,
      // freeze-lock signals (host sees red on violations)
      focusLostCount: registry?.focusLostCount ?? 0,
      focusLastType,
      focusRecent,
    }
  })

  // health = actual observations, not a simulated green light
  const dbOk = true // this handler itself ran a query successfully
  const connected = schoolStatus.filter((s) => s.online).length
  const ready = schoolStatus.filter((s) => s.ready).length
  const acked = schoolStatus.filter((s) => s.ackCurrent).length

  return NextResponse.json({
    competition: {
      id: comp.id,
      code: comp.code,
      name: comp.name,
      mode: comp.mode,
      lifecycle: comp.lifecycle,
      version: currentRevision,
      startedAt: comp.startedAt?.toISOString() ?? null,
      finishedAt: comp.finishedAt?.toISOString() ?? null,
    },
    health: {
      serviceUp: dbOk,
      observedAt: new Date().toISOString(),
      dbQueryOk: dbOk,
      transport: "same-origin polling",
      schoolsTotal: schools.length,
      connected,
      ready,
      acknowledged: acked,
    },
    registration: regCounts, // { total, registered, allRegistered } — drives the schools-registered approval toggle
    checklist, // prepare-event checklist {items, hardGatesPassed, readiness, minQuestions}
    schools: schoolStatus,
    modules: {
      normal: moduleNormal
        ? { id: moduleNormal.id, state: moduleNormal.state, order: moduleNormal.order, config: safeParseConfig(moduleNormal.config) }
        : null,
      quick: moduleQuick
        ? { id: moduleQuick.id, state: moduleQuick.state, order: moduleQuick.order, config: safeParseConfig(moduleQuick.config) }
        : null,
    },
    ruleset: rulesetRow ? { status: rulesetRow.status } : { status: "draft" },
    // 2026-12-02: the Launch tab's screen-warning toggle (freeze-lock) — a
    // per-event RUNTIME switch; the host table + participant desks read it
    screenLock: comp.screenLockEnabled,
    recentAudit,
    // joining URL: configurable via ?joinBase=; default = this request's origin
    joiningUrl: buildJoiningUrl(req),
  })
  } catch (e) {
    // BUG-10 (2026-11-29): an event deleted mid-poll (stale workspace tab)
    // made setupChecklist throw NOT_FOUND after the resolver had already
    // passed — surfaced as a raw 500. Map domain errors to their status.
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    throw e
  }
}

function safeParseConfig(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}

function buildJoiningUrl(req: NextRequest): string {
  const base = req.nextUrl.origin
  return `${base}/`
}

interface Body {
  op:
    | "prepareEvent"
    | "openLobby"
    | "closeLobby"
    | "startCompetition"
    | "startRound"
    | "startNormal"
    | "suspend"
    | "recover"
    | "endCompetition"
    | "finalize"
    | "abort"
    | "archive"
    | "setScreenLock"
  moduleType?: "NORMAL" | "QUICK"
  questionCount?: number
  durationSec?: number
  enabled?: boolean
}

// POST — launch actions. `startCompetition` commits the authoritative
// lifecycle transition atomically BEFORE acknowledgement (single command,
// monotonic version bump, receipt dedup by requestId). `startRound` is the
// round choice made at launch: Normal Quiz or Rapid Fire.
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

  // accept both the standard envelope {requestId, payload:{op,...}} and a
  // flat body — the shared client helper always sends the envelope
  const raw = await readJson<(Body & { requestId?: string; payload?: Body }) | null>(req)
  const body: Body | null = raw?.payload?.op ? raw.payload : raw
  const requestId = raw?.requestId ?? (body as (Body & { requestId?: string }) | null)?.requestId ?? ""
  if (!requestId || !body?.op) return jsonError("VALIDATION", "requestId and op are required.", 400)

  // duplicate start protection: same requestId returns the original receipt.
  // R1 (F-06): RESERVE before executing — the insert below is the
  // serialization point so the same requestId can never run an op twice
  // (the old store-after-exec let a retry double-execute if the receipt
  // insert raced or crashed).
  const payloadHash = hashOf(body)
  try {
    await db.commandReceipt.create({
      data: {
        competitionId,
        actorUserId: session.user.id,
        command: `launch.${body.op}`,
        requestId,
        payloadHash,
        result: "{}",
      },
    })
  } catch {
    const existing = await db.commandReceipt.findUnique({
      where: { competitionId_requestId: { competitionId, requestId } },
    })
    if (existing && existing.payloadHash !== payloadHash) {
      return jsonError("REQUEST_ID_REUSE", "This requestId was already used with a different payload.", 409)
    }
    return NextResponse.json({ ok: true, requestId, replayed: true, data: JSON.parse(existing?.result || "{}") })
  }

  const comp = await resolveCompetition(competitionId)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)

  const result: Record<string, unknown> = {}
  try {
    switch (body.op) {
      case "prepareEvent": {
        // draft -> prepared: the setup checkpoints (banks, rules, approvals)
        // must pass before the event may open its lobby. Schools join later.
        if (!["draft", "prepared"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", `Cannot prepare from ${comp.lifecycle}.`, 409)
        }
        const checklist = await setupChecklist(competitionId)
        const prepareKeys = new Set(["normalBank", "quickBank", "rules", "approvals"])
        const failed = checklist.items.filter((i) => prepareKeys.has(i.key) && !i.ok)
        if (failed.length > 0) {
          throw new DomainError(
            "CHECKLIST_INCOMPLETE",
            `Prepare blocked — fix these first: ${failed.map((f) => f.detail).join("; ")}`,
            409
          )
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "prepared", version: { increment: 1 } } })
        result.lifecycle = "prepared"
        break
      }
      case "openLobby": {
        if (!["draft", "prepared", "lobby"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", `Cannot open lobby from ${comp.lifecycle}.`, 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "lobby", version: { increment: 1 } } })
        result.lifecycle = "lobby"
        break
      }
      case "closeLobby": {
        if (comp.lifecycle !== "lobby") {
          throw new DomainError("INVALID_STATE", "Lobby is not open.", 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "prepared", version: { increment: 1 } } })
        result.lifecycle = "prepared"
        break
      }
      case "startCompetition": {
        if (comp.lifecycle !== "lobby") {
          throw new DomainError("INVALID_STATE", "Competition starts from the lobby.", 409)
        }
        // full gate: approvals + rulebook + checklist + every eligible school ready
        await assertStartGates(competitionId)
        // atomic: lifecycle transition + startedAt + monotonic revision in one update
        const updated = await db.competition.update({
          where: { id: competitionId },
          data: {
            lifecycle: "running",
            version: { increment: 1 },
            ...(comp.startedAt ? {} : { startedAt: new Date() }),
          },
        })
        // event start does NOT implicitly start a timed question: the host
        // chooses the round (Normal Quiz / Rapid Fire) right after this
        result.lifecycle = updated.lifecycle
        result.version = updated.version
        result.startedAt = updated.startedAt?.toISOString() ?? null
        break
      }
      case "startRound":
      case "startNormal": {
        // the round choice made at launch: NORMAL or QUICK
        const moduleType = body.op === "startNormal" ? "NORMAL" : body.moduleType ?? "NORMAL"
        if (comp.lifecycle !== "running") {
          throw new DomainError("INVALID_STATE", "Start the competition first.", 409)
        }
        const mod = await db.moduleRun.findUnique({
          where: { competitionId_type: { competitionId, type: moduleType } },
        })
        if (!mod) throw new DomainError("NO_MODULE", `${moduleType} module missing.`, 404)
        if (mod.state === "active") {
          throw new DomainError("ALREADY_ACTIVE", `${moduleType} module is already running.`, 409)
        }

        // BUG-14: starting the NORMAL module in rounds mode requires every
        // enabled round to carry its own published question list — the old
        // silent pool fallback hid half-prepared events. Zero configured
        // rounds still plays the plain bank (fresh-event path).
        if (moduleType === "NORMAL") {
          if (normalPlayMode(mod) === "rounds") {
            const emptyRounds = await roundsWithoutQuestions(competitionId, mod)
            if (emptyRounds.length > 0) {
              throw new DomainError(
                "ROUNDS_WITHOUT_QUESTIONS",
                `Load questions into each round first (Question Bank → Rounds). Empty rounds: ${emptyRounds.join(", ")}`,
                409
              )
            }
          }
        }

        // ---- MODE ISOLATION (user request 2025-11-28) -------------------
        // Only ONE quiz style runs at a time. Starting a round of one style
        // must park the sibling module first:
        //   * sibling has live in-flight work (an open Normal turn, or an
        //     active Rapid run)  -> refuse: finish the current round first
        //   * sibling merely stuck "active" with finished work (the old
        //     sticky-state bug) -> auto-finish it and proceed
        const siblingType = moduleType === "NORMAL" ? "QUICK" : "NORMAL"
        const sibling = await db.moduleRun.findUnique({
          where: { competitionId_type: { competitionId, type: siblingType } },
        })
        if (sibling?.state === "active") {
          if (siblingType === "QUICK") {
            const liveRun = await db.quickRun.findFirst({
              where: { competitionId, state: "active" },
              orderBy: { createdAt: "desc" },
            })
            if (liveRun) {
              throw new DomainError(
                "SIBLING_ROUND_ACTIVE",
                "The Rapid round is still in play — finish it (or abort it) before starting a Normal round.",
                409
              )
            }
            // rapid run already finished; the module flag was just sticky
            await db.moduleRun.update({
              where: { id: sibling.id },
              data: { state: "finished", revision: { increment: 1 } },
            })
          } else {
            const openTurn = await db.normalTurn.findFirst({
              // R1: only genuinely in-flight turns park the sibling — a CLOSED
              // turn (verdict already given, reveal pending) is finished work
              // and must not block starting the next round (R0 finding: the
              // old notIn:["REVEALED"] check rejected with a misleading
              // "still awaiting a verdict" until an explicit reveal).
              where: { moduleId: sibling.id, state: { notIn: ["CLOSED", "REVEALED"] } },
            })
            if (openTurn) {
              throw new DomainError(
                "SIBLING_ROUND_ACTIVE",
                "A Normal question is still awaiting a verdict — close it before starting the Rapid round.",
                409
              )
            }
            // no live turn: park the module — finished when every enabled
            // round is complete, otherwise paused so it resumes where it left
            const flow = await roundFlow(competitionId, sibling)
            await db.moduleRun.update({
              where: { id: sibling.id },
              data: { state: flow.roundsComplete ? "finished" : "paused", revision: { increment: 1 } },
            })
          }
        }

        if (moduleType === "QUICK") {
          // auto-prepare a Rapid Fire run so the cockpit is one click from Start
          // (validated BEFORE the module activates so a failure leaves no
          // half-activated state). An EMPTY pending run (questionCount 0,
          // created opportunistically by a snapshot read) is replaced.
          // Batch 16: the configuration comes from the RULEBOOK (Rules tab),
          // never invented here.
          const existingRun = await db.quickRun.findFirst({
            where: { competitionId, state: { in: ["pending", "active"] } },
            orderBy: { createdAt: "desc" },
          })
          const usable = existingRun && existingRun.state !== "active" && existingRun.questionCount > 0
          if (!usable) {
            if (existingRun && existingRun.state === "pending") {
              await db.quickRun.delete({ where: { id: existingRun.id } })
            }
            const rules = await readRuleset(competitionId)
            const e = rules.effective
            const bank = await db.question.count({
              where: { competitionId, type: "QUICK", status: "published" },
            })
            if (bank < 1) {
              throw new DomainError(
                "NOT_ENOUGH_QUESTIONS",
                "Rapid Fire needs published questions; the bank is empty.",
                409
              )
            }
            // the rulebook's four settings — never more than the bank holds
            const wanted = Math.floor(Number(e.quickQuestions ?? 20) || 20)
            const questionCount = Math.min(Math.max(1, Math.min(100, wanted)), bank)
            const durationSec = Math.max(10, Math.min(3600, Math.floor(Number(e.quickTotalSec ?? 120) || 120)))
            const questions = await db.question.findMany({
              where: { competitionId, type: "QUICK", status: "published" },
              orderBy: { order: "asc" },
              take: questionCount,
              select: { id: true },
            })
            await db.quickRun.create({
              data: {
                competitionId,
                moduleId: mod.id,
                state: "pending",
                questionSet: JSON.stringify(questions.map((q) => q.id)),
                questionCount,
                durationSec,
                cutoffPolicy: JSON.stringify({ mode: "strict", graceMs: 0, labelled: true }),
                ruleVersion: JSON.stringify({
                  source: "ruleset",
                  correctPoints: Math.floor(Number(e.quickCorrect ?? 10) || 10),
                  wrongPoints: Math.abs(Math.floor(Number(e.quickWrong ?? 0) || 0)),
                  questionCount,
                  durationSec,
                  approvedAt: null,
                }),
              },
            })
            result.prepared = true
            result.questionCount = questionCount
            result.durationSec = durationSec
          }
        }
        await db.moduleRun.update({
          where: { id: mod.id },
          data: { state: "active", revision: { increment: 1 } },
        })
        await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
        result.moduleState = "active"
        result.moduleType = moduleType
        break
      }
      case "suspend": {
        if (comp.lifecycle !== "running") {
          throw new DomainError("INVALID_STATE", "Not running.", 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "paused", version: { increment: 1 } } })
        await db.moduleRun.updateMany({
          where: { competitionId, state: "active" },
          data: { state: "paused" },
        })
        result.lifecycle = "paused"
        break
      }
      case "recover": {
        if (comp.lifecycle !== "paused" && comp.lifecycle !== "recovery") {
          throw new DomainError("INVALID_STATE", "Not paused.", 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "running", version: { increment: 1 } } })
        await db.moduleRun.updateMany({
          where: { competitionId, state: "paused" },
          data: { state: "active" },
        })
        result.lifecycle = "running"
        break
      }
      case "endCompetition": {
        if (!["running", "paused"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", "Not running.", 409)
        }
        await db.competition.update({
          where: { id: competitionId },
          data: {
            lifecycle: "finished",
            version: { increment: 1 },
            ...(comp.finishedAt ? {} : { finishedAt: new Date() }),
          },
        })
        await db.moduleRun.updateMany({
          where: { competitionId, state: { in: ["active", "paused"] } },
          data: { state: "finished" },
        })
        // finalize any active Quick run at competition end
        await db.quickRun.updateMany({
          where: { competitionId, state: "active" },
          data: { state: "finished", finishedAt: new Date() },
        })
        // ending the event revokes school/judge codes + sessions immediately
        await db.accessCode.updateMany({
          where: { competitionId, status: "issued" },
          data: { status: "expired" },
        })
        await db.deviceRegistry.updateMany({
          where: { competitionId, approval: { not: "revoked" } },
          data: { approval: "revoked" },
        })
        await db.deviceLease.updateMany({
          where: { competitionId, status: "ACTIVE" },
          data: { status: "REVOKED", revokedAt: new Date() },
        })
        // R1 (F-02): retire participant sessions immediately — an ended event
        // must not leave dev-* desks polling with live cookies for 12 h.
        // Real operator accounts (owner/host/presenter) are never touched.
        const evMemberships = await db.membership.findMany({
          where: { competitionId, role: { in: ["SCHOOL", "JUDGE"] } },
          select: { userId: true },
        })
        const evUsers = await db.user.findMany({
          where: { id: { in: evMemberships.map((m) => m.userId) }, isRehearsal: true },
          select: { id: true },
        })
        if (evUsers.length > 0) {
          await db.authSession.updateMany({
            where: { userId: { in: evUsers.map((u) => u.id) }, revokedAt: null },
            data: { revokedAt: new Date() },
          })
        }
        result.lifecycle = "finished"
        // Batch 16 finish summary: how long the event ran + what was played.
        // The host UI shows this the moment the event ends.
        const finishedAt = comp.finishedAt ?? new Date()
        const runtimeMs = comp.startedAt ? finishedAt.getTime() - new Date(comp.startedAt).getTime() : 0
        const [normalTurns, quickRuns, schoolCount] = await Promise.all([
          db.normalTurn.count({ where: { competitionId, questionId: { not: null } } }),
          db.quickRun.findFirst({
            where: { competitionId, state: "finished" },
            orderBy: { finishedAt: "desc" },
            select: { questionCount: true },
          }),
          db.school.count({ where: { competitionId } }),
        ])
        result.summary = {
          runtimeMs,
          normalQuestions: normalTurns,
          rapidQuestions: quickRuns?.questionCount ?? 0,
          schools: schoolCount,
        }
        break
      }
      case "finalize": {
        if (!["finished"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", "Finish the competition before finalizing.", 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "finalized", version: { increment: 1 } } })
        result.lifecycle = "finalized"
        break
      }
      case "abort": {
        if (!["running", "paused", "recovery"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", "Not running.", 409)
        }
        await db.competition.update({
          where: { id: competitionId },
          data: {
            lifecycle: "aborted",
            version: { increment: 1 },
            // an aborted event must stop the elapsed clock immediately —
            // displays keep polling startedAt/finishedAt, so without this
            // the +HH:MM:SS timer keeps ticking forever on aborted events.
            ...(comp.finishedAt ? {} : { finishedAt: new Date() }),
          },
        })
        await db.moduleRun.updateMany({
          where: { competitionId, state: { in: ["active", "paused"] } },
          data: { state: "finished" },
        })
        await db.quickRun.updateMany({
          where: { competitionId, state: "active" },
          data: { state: "aborted" },
        })
        // codes must not outlive the event (school records persist)
        await db.accessCode.updateMany({
          where: { competitionId, status: "issued" },
          data: { status: "expired" },
        })
        result.lifecycle = "aborted"
        break
      }
      case "archive": {
        if (!["released", "finalized", "aborted"].includes(comp.lifecycle)) {
          throw new DomainError("INVALID_STATE", "Release, finalize or abort before archiving.", 409)
        }
        await db.competition.update({ where: { id: competitionId }, data: { lifecycle: "archived", version: { increment: 1 } } })
        result.lifecycle = "archived"
        break
      }
      // 2026-12-02: the screen-warning toggle — ON arms the freeze-lock
      // monitoring (desks watch focus/blur, the host table pulses red);
      // OFF unsets it entirely (no monitoring anywhere).
      case "setScreenLock": {
        const enabled = body.enabled === true
        await db.competition.update({
          where: { id: competitionId },
          data: { screenLockEnabled: enabled, version: { increment: 1 } },
        })
        await audit({
          competitionId,
          actorUserId: session.user.id,
          action: "launch.setScreenLock",
          detail: { enabled },
        })
        result.screenLock = enabled
        break
      }
      default:
        return jsonError("UNKNOWN_OP", `Unknown op: ${body.op}`, 400)
    }
  } catch (e) {
    // release the reservation: the op did not execute, the retry must work
    await db.commandReceipt
      .delete({ where: { competitionId_requestId: { competitionId, requestId } } })
      .catch(() => {})
    if (e instanceof DomainError) {
      await audit({ competitionId, actorUserId: session.user.id, action: `launch.${body.op}`, ok: false, detail: { code: e.code } })
      return jsonError(e.code, e.message, e.status)
    }
    console.error("launch op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }

  // fill in the receipt result (reserved before the op ran — see above)
  await db.commandReceipt.update({
    where: { competitionId_requestId: { competitionId, requestId } },
    data: { result: JSON.stringify(result) },
  })
  await audit({
    competitionId,
    actorUserId: session.user.id,
    action: `launch.${body.op}`,
    detail: result as Record<string, unknown>,
  })
  return NextResponse.json({ ok: true, requestId, replayed: false, data: result })
}

function hashOf(o: unknown): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createHash } = require("crypto") as typeof import("crypto")
  return createHash("sha256").update(JSON.stringify(o ?? {})).digest("hex")
}
