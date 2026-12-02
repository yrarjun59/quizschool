import "server-only"
import { db } from "@/lib/db"
import { audit } from "@/lib/server/auth"
import type {
  CompetitionDetail,
  CompetitionSummary,
  ModuleView,
  Role,
  SchoolView,
  CompetitionLifecycle,
} from "@/lib/types"

export const ONLINE_WINDOW_MS = 15_000

// Minimum published question counts enforced by the prepare checklist before
// an event may launch (surface these in the Setup tab).
export const MIN_NORMAL_QUESTIONS = 10
export const MIN_QUICK_QUESTIONS = 10

// ---------------------------------------------------------------- event resolution

/**
 * Resolve a competition by EITHER its internal id (cuid) OR its short human
 * code (e.g. NEP-2026-A). Every /api/competitions/[id] route uses this, so
 * public URLs stay short and speakable: /host?event=NEP-2026-A.
 */
export async function resolveCompetition(idOrCode: string) {
  const key = (idOrCode || "").trim()
  if (!key) return null
  const byId = await db.competition.findUnique({ where: { id: key } })
  if (byId) return byId
  // codes are stored uppercase [A-Z0-9-]; cuids are lowercase — no clash
  const byCode = await db.competition.findUnique({ where: { code: key.toUpperCase() } })
  return byCode ?? null
}

/** Expire every unused access code (event closed/aborted — codes must not
 *  outlive the event; school records themselves persist). */
async function expireUnusedCodes(competitionId: string) {
  await db.accessCode.updateMany({
    where: { competitionId, status: "issued" },
    data: { status: "expired" },
  })
}

// ---------------------------------------------------------------- role resolution

/** 2025-11-28 single-admin model: OWNER and STAFF are the SAME admin seat.
 * Any platform admin implicitly holds HOST/OWNER powers on EVERY event.
 * 2026-12-02 two-type model: HOST is a SEPARATE platform account type the
 * admin creates — hosts run events but never hold the admin-only powers
 * (site content/branding, accounts, health/audit, event deletion). */
export function isPlatformAdmin(user: { platformRole: string; canProvision?: boolean } | null | undefined): boolean {
  if (!user) return false
  return (
    user.platformRole === "STAFF" ||
    (user.platformRole === "OWNER" && (user.canProvision ?? false))
  )
}

/** A platform HOST account: event-running authority on every event, but
 * never the admin-only platform powers. */
export function isPlatformHost(user: { platformRole: string } | null | undefined): boolean {
  return user?.platformRole === "HOST"
}

export async function resolveRoles(userId: string, competitionId: string) {
  const memberships = await db.membership.findMany({
    where: { userId, competitionId },
  })
  const roles = memberships.map((m) => m.role as Role)
  const schoolMembership = memberships.find((m) => m.role === "SCHOOL")
  return { roles, schoolId: schoolMembership?.schoolId ?? null }
}

export async function requireRole(
  userId: string,
  competitionId: string,
  wanted: Role[]
): Promise<{ ok: true; schoolId: string | null } | { ok: false; code: string; message: string }> {
  const { roles, schoolId } = await resolveRoles(userId, competitionId)
  if (roles.length === 0) {
    // the admin (OWNER/STAFF) implicitly governs ANY event — not only the
    // ones they created. A platform HOST account implicitly holds HOST on
    // every event too, but can never satisfy an OWNER-only wanted-list.
    // Participant roles (SCHOOL/JUDGE/PRESENTER) are never impersonated.
    if (wanted.includes("OWNER") || wanted.includes("HOST")) {
      const u = await db.user.findUnique({
        where: { id: userId },
        select: { platformRole: true, canProvision: true },
      })
      if (isPlatformAdmin(u)) {
        return { ok: true, schoolId }
      }
      if (isPlatformHost(u) && wanted.includes("HOST")) {
        return { ok: true, schoolId }
      }
    }
    return { ok: false, code: "FORBIDDEN_NOT_MEMBER", message: "You are not a member of this event." }
  }
  if (!wanted.some((r) => roles.includes(r))) {
    // a platform admin also passes HOST/OWNER wanted-lists even when their
    // membership on this event carries another role; a platform HOST passes
    // HOST wanted-lists only
    if (wanted.includes("OWNER") || wanted.includes("HOST")) {
      const u = await db.user.findUnique({
        where: { id: userId },
        select: { platformRole: true, canProvision: true },
      })
      if (isPlatformAdmin(u)) {
        return { ok: true, schoolId }
      }
      if (isPlatformHost(u) && wanted.includes("HOST")) {
        return { ok: true, schoolId }
      }
    }
    return { ok: false, code: "FORBIDDEN_ROLE", message: "Your role cannot perform this action." }
  }
  return { ok: true, schoolId }
}

// ---------------------------------------------------------------- snapshots (role-filtered)

export async function competitionSummary(c: {
  id: string
  code: string
  name: string
  nameNp: string | null
  mode: string
  lifecycle: string
  version: number
  approvals: string
  screenLockEnabled?: boolean
  startedAt: Date | null
  finishedAt: Date | null
  createdAt: Date
}): Promise<CompetitionSummary> {
  const schools = await db.school.findMany({
    where: { competitionId: c.id },
    include: { lobbyStates: true },
  })
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    nameNp: c.nameNp,
    mode: c.mode as CompetitionSummary["mode"],
    lifecycle: c.lifecycle as CompetitionLifecycle,
    version: c.version,
    approvals: safeJson(c.approvals),
    screenLockEnabled: c.screenLockEnabled ?? false,
    createdAt: c.createdAt.toISOString(),
    startedAt: c.startedAt?.toISOString() ?? null,
    finishedAt: c.finishedAt?.toISOString() ?? null,
    schoolCount: schools.length,
    readyCount: schools.filter((s) => s.lobbyStates[0]?.ready).length,
  }
}

export async function competitionDetail(
  c: Parameters<typeof competitionSummary>[0],
  viewer: { userId: string; isStaffView: boolean }
): Promise<CompetitionDetail> {
  const schools = await db.school.findMany({
    where: { competitionId: c.id },
    include: { lobbyStates: true, deviceLeases: { where: { status: "ACTIVE" } } },
    orderBy: { code: "asc" },
  })
  const modules = await db.moduleRun.findMany({
    where: { competitionId: c.id },
    orderBy: { order: "asc" },
  })
  const [normalCount, quickCount] = await Promise.all([
    db.question.count({ where: { competitionId: c.id, type: "NORMAL" } }),
    db.question.count({ where: { competitionId: c.id, type: "QUICK" } }),
  ])
  const { roles, schoolId } = await resolveRoles(viewer.userId, c.id)

  const now = Date.now()
  const schoolViews: SchoolView[] = schools.map((s) => {
    const ls = s.lobbyStates[0]
    const lease = s.deviceLeases[0]
    const online = !!lease && now - lease.lastSeenAt.getTime() < ONLINE_WINDOW_MS
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      nameNp: s.nameNp,
      location: s.location,
      eligible: s.eligible,
      ready: ls?.ready ?? false,
      readyAt: ls?.readyAt?.toISOString() ?? null,
      online,
      // no username: presence boolean only, visible to all roles
      leasedTo: lease ? "leased" : null,
    }
  })

  const moduleViews: ModuleView[] = modules.map((m) => ({
    id: m.id,
    type: m.type as ModuleView["type"],
    order: m.order,
    state: m.state as ModuleView["state"],
    revision: m.revision,
    config: safeJson(m.config),
  }))

  return {
    ...(await competitionSummary(c)),
    schools: schoolViews,
    modules: moduleViews,
    questionCounts: { normal: normalCount, quick: quickCount },
    myRole: roles[0] ?? null,
    mySchoolId: schoolId,
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}

// ---------------------------------------------------------------- prepare checklist

/**
 * Registration counts for the schools-registered approval toggle:
 *   total      = every school row in the event (imported roster + joined)
 *   registered = schools that redeemed their code (registeredAt set, an
 *                active lease, or a redeemed bound code — legacy rows count)
 */
export async function registrationCounts(competitionId: string): Promise<{
  total: number
  registered: number
  allRegistered: boolean
}> {
  const schools = await db.school.findMany({
    where: { competitionId },
    select: {
      registeredAt: true,
      deviceLeases: { where: { status: "ACTIVE" }, select: { id: true } },
      issuedAccessCodes: { where: { status: "redeemed" }, select: { id: true } },
    },
  })
  const registered = schools.filter(
    (s) => s.registeredAt != null || s.deviceLeases.length > 0 || s.issuedAccessCodes.length > 0
  ).length
  return {
    total: schools.length,
    registered,
    allRegistered: schools.length > 0 && registered === schools.length,
  }
}

export interface ChecklistItem {
  key: string // schools | normalBank | quickBank | rounds | rules | approvals | codes
  ok: boolean
  count?: string // "3 / 1" style progress
  detail: string
  hint: string
}

export interface SetupChecklist {
  items: ChecklistItem[]
  hardGatesPassed: boolean // everything that MUST pass before launch
  readiness: { total: number; ready: number; allReady: boolean }
  minQuestions: { normal: number; quick: number }
}

/**
 * The pre-launch checklist surfaced on the host Setup tab and enforced by the
 * launch gates: schools joined via access codes, question banks large enough,
 * a rulebook decided, engine approvals granted and (recommended) rounds set up.
 */
export async function setupChecklist(competitionId: string): Promise<SetupChecklist> {
  const [comp, schools, normalCount, quickCount, publishedNormal, publishedQuick, ruleset, rounds, activeCodes, normalModule] =
    await Promise.all([
      db.competition.findUnique({ where: { id: competitionId } }),
      db.school.findMany({
        where: { competitionId },
        include: { lobbyStates: true, deviceLeases: { where: { status: "ACTIVE" } } },
      }),
      db.question.count({ where: { competitionId, type: "NORMAL" } }),
      db.question.count({ where: { competitionId, type: "QUICK" } }),
      db.question.count({ where: { competitionId, type: "NORMAL", status: "published" } }),
      db.question.count({ where: { competitionId, type: "QUICK", status: "published" } }),
      db.ruleset.findUnique({ where: { competitionId } }),
      db.roundConfig.count({ where: { competitionId, enabled: true } }),
      db.accessCode.count({ where: { competitionId, status: "issued" } }),
      db.moduleRun.findFirst({ where: { competitionId, type: "NORMAL" }, select: { config: true } }),
    ])
  if (!comp) throw new DomainError("NOT_FOUND", "Competition not found.", 404)

  // all-in-one mode plays the whole Normal bank as one straight set — the
  // rounds gate reads differently (BUG-11 checklist truthiness)
  const normalCfg = safeJson(normalModule?.config ?? "{}") as { playMode?: string | null }
  const allInOne = normalCfg.playMode === "allinone"

  const approvals = safeJson(comp.approvals)
  const approvalsOk = !!(
    approvals.normalEngine &&
    approvals.quickEngine &&
    approvals.rules &&
    approvals.schoolsRegistered
  )
  const rulesOk = ruleset ? ruleset.status === "approved" || ruleset.status === "locked" : false
  const eligible = schools.filter((s) => s.eligible)
  const readySchools = eligible.filter((s) => s.lobbyStates[0]?.ready).length
  const registeredSchools = schools.filter(
    (s) => s.registeredAt != null || s.deviceLeases.length > 0
  ).length

  const items: ChecklistItem[] = [
    {
      key: "schools",
      ok: schools.length >= 1,
      count: `${registeredSchools} / ${schools.length}`,
      detail:
        schools.length === 0
          ? "No schools in the roster yet — import the school list or generate codes"
          : registeredSchools === schools.length
            ? `${schools.length} school${schools.length === 1 ? "" : "s"} registered (full roster)`
            : `${registeredSchools} of ${schools.length} schools registered`,
      hint: "Import the school list (txt/csv) in the Setup tab, generate school codes, and let every school redeem its code.",
    },
    {
      key: "normalBank",
      ok: publishedNormal >= MIN_NORMAL_QUESTIONS,
      count: `${publishedNormal} / ${MIN_NORMAL_QUESTIONS}`,
      detail: `Normal Quiz bank: ${publishedNormal} published (min ${MIN_NORMAL_QUESTIONS})`,
      hint: `Add at least ${MIN_NORMAL_QUESTIONS} published Normal questions (total in bank: ${normalCount}).`,
    },
    {
      key: "quickBank",
      ok: publishedQuick >= MIN_QUICK_QUESTIONS,
      count: `${publishedQuick} / ${MIN_QUICK_QUESTIONS}`,
      detail: `Rapid Fire bank: ${publishedQuick} published (min ${MIN_QUICK_QUESTIONS})`,
      hint: `Add at least ${MIN_QUICK_QUESTIONS} published Rapid Fire questions (total in bank: ${quickCount}).`,
    },
    {
      key: "rounds",
      ok: true, // recommended, not a hard gate — pool questions still work
      count: `${rounds}`,
      detail: allInOne
        ? "All-in-one mode — the whole Normal bank plays as one straight set (rounds are not used)"
        : rounds === 0
          ? "No rounds configured — questions will be drawn from the pool"
          : `${rounds} round${rounds === 1 ? "" : "s"} configured (Round 1–${rounds}, each with its own question list)`,
      hint: allInOne
        ? "All-in-one is set on the Normal module (Question Bank). Switch to Rounds mode there if you want round-by-round play."
        : "Configure the rounds (each with its own question list and count) under Question Bank → Rounds; the quiz plays them round by round.",
    },
    {
      key: "rules",
      ok: rulesOk,
      detail: rulesOk
        ? `Rulebook ${ruleset?.status === "locked" ? "locked" : "approved"}`
        : "Rulebook not approved yet",
      hint: "Open the Rulebook card in the Launch tab, apply the standard pack (or set values), then have the owner approve it.",
    },
    {
      key: "approvals",
      ok: approvalsOk,
      detail: approvalsOk
        ? "Normal + Rapid engines, rulebook and school registration approved"
        : `Engine approvals missing (${[
            !approvals.normalEngine && "normal engine",
            !approvals.quickEngine && "rapid engine",
            !approvals.rules && "rulebook",
            !approvals.schoolsRegistered && "schools registered",
          ]
            .filter(Boolean)
            .join(", ")})`,
      hint: "The host or admin ticks Normal engine, Rapid engine, Rulebook and Schools-registered approvals in the Setup tab. Schools-registered needs the full roster checked in (or a force-accept).",
    },
    {
      key: "codes",
      ok: true, // recommended — schools can only join through codes anyway
      count: `${activeCodes}`,
      detail:
        activeCodes === 0
          ? "No unused access codes — generate more if schools still need to join"
          : `${activeCodes} unused access codes available`,
      hint: "Generate access codes in the Launch tab; they appear on the /access-codes screen.",
    },
  ]

  const hardKeys = new Set(["schools", "normalBank", "quickBank", "rules", "approvals"])
  const hardGatesPassed = items.filter((i) => hardKeys.has(i.key)).every((i) => i.ok)

  return {
    items,
    hardGatesPassed,
    readiness: {
      total: eligible.length,
      ready: readySchools,
      allReady: eligible.length > 0 && readySchools === eligible.length,
    },
    minQuestions: { normal: MIN_NORMAL_QUESTIONS, quick: MIN_QUICK_QUESTIONS },
  }
}

/**
 * Shared start gate: everything the launch route and the lifecycle command
 * check before an event may move to `running`. Throws a DomainError with a
 * precise code when a gate fails.
 */
export async function assertStartGates(competitionId: string) {
  const c = await db.competition.findUnique({ where: { id: competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Competition not found.", 404)
  const approvals = safeJson(c.approvals)
  const missing = (["normalEngine", "quickEngine", "rules", "schoolsRegistered"] as const).filter(
    (k) => !approvals[k]
  )
  if (missing.length > 0) {
    throw new DomainError(
      "APPROVALS_MISSING",
      `Start blocked: missing approvals (${missing.join(", ")}). Grant them in the Setup tab.`,
      409
    )
  }
  const ruleset = await db.ruleset.findUnique({ where: { competitionId } })
  if (!ruleset || !(ruleset.status === "approved" || ruleset.status === "locked")) {
    throw new DomainError(
      "RULES_NOT_APPROVED",
      "Start blocked: the rulebook must be approved first (Rules tab).",
      409
    )
  }
  const checklist = await setupChecklist(competitionId)
  if (!checklist.hardGatesPassed) {
    const failed = checklist.items
      .filter((i) => !i.ok)
      .map((i) => i.detail)
      .join("; ")
    throw new DomainError(
      "CHECKLIST_INCOMPLETE",
      `Start blocked — prepare the event first: ${failed}`,
      409
    )
  }
  if (!checklist.readiness.allReady) {
    throw new DomainError(
      "NOT_ALL_READY",
      `Start blocked: ${checklist.readiness.ready}/${checklist.readiness.total} eligible schools are ready. Every eligible school must mark itself ready (or be marked not eligible).`,
      409
    )
  }
}

// ---------------------------------------------------------------- lifecycle guard

const LIFECYCLE: Record<string, string[]> = {
  draft: ["prepared", "aborted"],
  prepared: ["lobby", "draft", "aborted"],
  lobby: ["running", "prepared", "aborted"],
  running: ["paused", "recovery", "finished", "aborted"],
  paused: ["running", "recovery", "aborted"],
  recovery: ["running", "aborted"],
  // 2026-12-02: a finished event can be released directly — finalize is a
  // legacy intermediate state, not a required host step.
  finished: ["finalized", "released", "aborted"],
  finalized: ["released", "aborted"],
  released: ["archived"],
  archived: [],
  aborted: [],
}

export function canTransition(from: string, to: string): boolean {
  return (LIFECYCLE[from] ?? []).includes(to)
}

// ---------------------------------------------------------------- commands

export interface CommandContext {
  userId: string
  competitionId: string
  expectedRevision?: number
}

export class DomainError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

async function bumpVersion(competitionId: string): Promise<number> {
  const c = await db.competition.update({
    where: { id: competitionId },
    data: { version: { increment: 1 } },
  })
  return c.version
}

async function checkRevision(competitionId: string, expectedRevision?: number) {
  if (expectedRevision === undefined) return
  const c = await db.competition.findUnique({ where: { id: competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Competition not found.", 404)
  if (c.version !== expectedRevision) {
    throw new DomainError(
      "REVISION_CONFLICT",
      "The event changed while you were working. Refresh and try again.",
      409
    )
  }
}

async function revokeLease(competitionId: string, schoolId: string) {
  await db.deviceLease.updateMany({
    where: { competitionId, schoolId, status: "ACTIVE" },
    data: { status: "REVOKED", revokedAt: new Date() },
  })
}

// ---------------------------------------------------------------- desk authorization

/**
 * R1 (F-02): participant desks must hold the school's ACTIVE lease bound to
 * THIS browser session. A replaced, host-revoked or expired desk must not be
 * able to keep participating (reading live play or submitting) — R0 verified
 * the old session could do both until its 12 h cookie died.
 *
 * Enforcement layers:
 *   1. lease ACTIVE + sessionTokenHash === this browser's cookie hash
 *   2. the lease's registry row must not be revoked (host revoke path)
 *   3. registry accessExpiresAt, when set, must be in the future
 *      (extend/revoke remain the operator's enforcement tools; expiry is now
 *      enforced on desk paths as the owner directed)
 */
export async function requireActiveDesk(competitionId: string, schoolId: string, sessionTokenHash: string) {
  const lease = await db.deviceLease.findFirst({
    where: { competitionId, schoolId, status: "ACTIVE", sessionTokenHash },
  })
  if (!lease) {
    throw new DomainError("NO_LEASE", "This device no longer holds the desk. Rejoin with a fresh code.", 403)
  }
  const registry = await db.deviceRegistry.findFirst({ where: { leaseId: lease.id } })
  if (registry?.approval === "revoked") {
    throw new DomainError("DEVICE_REVOKED", "This device was revoked by the host.", 403)
  }
  if (registry?.accessExpiresAt && registry.accessExpiresAt.getTime() < Date.now()) {
    throw new DomainError("ACCESS_EXPIRED", "This device's access window expired — ask the host to extend it.", 403)
  }
  return lease
}

// ---- participant: ready / heartbeat
export async function cmdSetReady(
  ctx: CommandContext & { schoolId: string; sessionTokenHash: string },
  ready: boolean
) {
  const c = await db.competition.findUnique({ where: { id: ctx.competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Competition not found.", 404)
  if (!["lobby", "prepared"].includes(c.lifecycle)) {
    throw new DomainError("INVALID_STATE", "Readiness can only change while the lobby is open.", 409)
  }
  const lease = await db.deviceLease.findFirst({
    where: {
      competitionId: ctx.competitionId,
      schoolId: ctx.schoolId,
      status: "ACTIVE",
      sessionTokenHash: ctx.sessionTokenHash, // only the live lease holder
    },
  })
  if (!lease) throw new DomainError("NO_LEASE", "This device lost the desk. Rejoin with a fresh code.", 403)
  await db.schoolLobbyState.update({
    where: { schoolId: ctx.schoolId },
    data: { ready, readyAt: ready ? new Date() : null, lastSeenAt: new Date() },
  })
  const newVersion = await bumpVersion(ctx.competitionId)
  await audit({
    competitionId: ctx.competitionId,
    actorUserId: ctx.userId,
    action: "participant.setReady",
    entity: `School:${ctx.schoolId}`,
    detail: { ready },
  })
  return { newVersion }
}

export async function cmdHeartbeat(
  ctx: CommandContext & { schoolId: string; sessionTokenHash: string }
) {
  await db.deviceLease.updateMany({
    where: {
      competitionId: ctx.competitionId,
      schoolId: ctx.schoolId,
      status: "ACTIVE",
      sessionTokenHash: ctx.sessionTokenHash,
    },
    data: { lastSeenAt: new Date() },
  })
  await db.schoolLobbyState.updateMany({
    where: { schoolId: ctx.schoolId },
    data: { lastSeenAt: new Date() },
  })
  return {}
}

// ---- host: lifecycle
export async function cmdSetLifecycle(ctx: CommandContext, to: CompetitionLifecycle) {
  await checkRevision(ctx.competitionId, ctx.expectedRevision)
  const c = await db.competition.findUnique({ where: { id: ctx.competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Competition not found.", 404)
  if (!canTransition(c.lifecycle, to)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      `Cannot move from ${c.lifecycle} to ${to}.`,
      409
    )
  }
  // Starting requires the full prepare gate: approvals, rulebook, checklist,
  // and every eligible school ready. (Same gate as the Launch Center.)
  if (to === "running") {
    await assertStartGates(ctx.competitionId)
  }
  const patch: { lifecycle: string; startedAt?: Date; finishedAt?: Date } = { lifecycle: to }
  if (to === "running" && !c.startedAt) patch.startedAt = new Date()
  // finished AND aborted both stop the elapsed clock — an aborted event must
  // never keep a live timer ticking on the displays.
  if ((to === "finished" || to === "aborted") && !c.finishedAt) patch.finishedAt = new Date()
  await db.competition.update({ where: { id: ctx.competitionId }, data: patch })
  // codes must not outlive the event: expire every unused code once the
  // event is closed (school records persist; only the codes die).
  if (["finished", "finalized", "aborted", "archived"].includes(to)) {
    await expireUnusedCodes(ctx.competitionId)
  }
  if (to === "running") {
    // activate the first module in the configured order
    const mods = await db.moduleRun.findMany({ where: { competitionId: ctx.competitionId } })
    for (const m of mods) {
      if (m.order === 1) {
        await db.moduleRun.update({ where: { id: m.id }, data: { state: "active", revision: { increment: 1 } } })
      }
    }
  }
  const newVersion = await bumpVersion(ctx.competitionId)
  await audit({
    competitionId: ctx.competitionId,
    actorUserId: ctx.userId,
    action: "competition.setLifecycle",
    entity: `Competition:${ctx.competitionId}`,
    detail: { from: c.lifecycle, to },
  })
  return { newVersion }
}

// ---- owner: approvals
export async function cmdSetApprovals(
  ctx: CommandContext,
  approvals: {
    normalEngine?: boolean
    quickEngine?: boolean
    rules?: boolean
    schoolsRegistered?: boolean
  },
  opts?: { force?: boolean }
) {
  const c = await db.competition.findUnique({ where: { id: ctx.competitionId } })
  if (!c) throw new DomainError("NOT_FOUND", "Competition not found.", 404)

  // schools-registered is a COUNT-GATED approval: it may only be switched on
  // once every school in the roster has redeemed its code. The explicit
  // force-accept path exists for "all local schools are participating"
  // (absentees known to the organiser) and is audited as forced.
  if (approvals.schoolsRegistered === true) {
    const reg = await registrationCounts(ctx.competitionId)
    if (reg.total === 0) {
      throw new DomainError(
        "NO_ROSTER",
        "No schools in the roster yet — import the school list and let schools register first.",
        409
      )
    }
    if (!reg.allRegistered && !opts?.force) {
      throw new DomainError(
        "NOT_ALL_REGISTERED",
        `${reg.registered} of ${reg.total} schools have registered. All schools must register before closing registration — or force-accept if every expected school is already in (absentees known).`,
        409
      )
    }
  }

  const merged = { ...safeJson(c.approvals), ...approvals }
  await db.competition.update({
    where: { id: ctx.competitionId },
    data: { approvals: JSON.stringify(merged) },
  })
  const newVersion = await bumpVersion(ctx.competitionId)
  await audit({
    competitionId: ctx.competitionId,
    actorUserId: ctx.userId,
    action: "competition.setApprovals",
    entity: `Competition:${ctx.competitionId}`,
    detail: {
      approvals: merged,
      ...(approvals.schoolsRegistered === true && opts?.force ? { forced: true } : {}),
    },
  })
  return { newVersion }
}

// ---- host: module reorder (configurable order; Normal first & Quick last by default)
export async function cmdModuleReorder(ctx: CommandContext, order: string[]) {
  await checkRevision(ctx.competitionId, ctx.expectedRevision)
  const mods = await db.moduleRun.findMany({ where: { competitionId: ctx.competitionId } })
  const ids = new Set(mods.map((m) => m.id))
  if (order.length !== mods.length || !order.every((id) => ids.has(id))) {
    throw new DomainError("BAD_ORDER", "Module order must list every module exactly once.", 400)
  }
  const c = await db.competition.findUnique({ where: { id: ctx.competitionId } })
  if (c?.lifecycle === "running") {
    throw new DomainError("INVALID_STATE", "Cannot reorder modules while running.", 409)
  }
  for (let i = 0; i < order.length; i++) {
    await db.moduleRun.update({
      where: { id: order[i] },
      data: { order: i + 1, revision: { increment: 1 } },
    })
  }
  const newVersion = await bumpVersion(ctx.competitionId)
  await audit({
    competitionId: ctx.competitionId,
    actorUserId: ctx.userId,
    action: "module.reorder",
    entity: `Competition:${ctx.competitionId}`,
    detail: { order },
  })
  return { newVersion }
}
