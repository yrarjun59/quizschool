import "server-only"
import { createHmac, randomInt, timingSafeEqual, randomBytes, createHash } from "crypto"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { audit } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// Access codes (Batch 03 §0.2): single-use enrollment credentials.
// Batch 07: 8-character device pairing/join codes, uppercase alphanumeric
// (A–Z, 0–9, look-alike glyphs removed). Lowercase input is normalized to
// uppercase at redemption, so participants may type either case. Codes are
// unique per event among redeemable ones and stored ONLY as an HMAC keyed
// by the server secret. Codes are shown to authorized staff at issuance
// and never logged/exported. Redemption is atomic (single-use), creates an
// event-scoped session + one active device lease per school/judge slot.
// Sessions live until the event access end or explicit revocation — device
// binding is the browser session, not IP.
// -----------------------------------------------------------------------

// R2 (prev-migration P0-1, re-verified still present in this lineage): the
// hard-coded dev fallback let anyone with the source forge or redeem codes.
// FAIL CLOSED: the secret must be provisioned via .env (ACCESS_CODE_SECRET
// or AUTH_SECRET). Checked at call time (not module load) so a build never
// trips on it, but any code-minting/redeeming request fails without it.
function codeSecret(): string {
  const s = process.env.ACCESS_CODE_SECRET || process.env.AUTH_SECRET
  if (!s) {
    throw new Error(
      "QuizSchool is not provisioned: set ACCESS_CODE_SECRET (or AUTH_SECRET) in .env before running. See docs/system-audit/R2_SECURITY_HARDENING.md."
    )
  }
  return s
}

// Batch 07: 8-char uppercase alphanumeric (A-Z, 0-9). Legacy 4-10 digit
// numeric codes still redeem (normalized first) so events created before
// the switch keep working.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no I, O, 0, 1 — avoid look-alikes
const CODE_LENGTH = Number(process.env.ACCESS_CODE_LENGTH || 8)

// 2026-12-02 (owner direction): the login/join window NEVER ends on a timer.
// It opens when codes are issued / devices join and closes when the ADMIN
// ends the event — endCompetition/abort/archive already expire unused codes
// and revoke desks. An explicit ACCESS_CODE_TTL_MINUTES /
// EVENT_ACCESS_TTL_MINUTES env still enables a wall-clock cap for operators
// who want one; unset (the default) = no automatic ending.
function parseTtlMinutes(raw: string | undefined): number | null {
  const s = (raw ?? "").trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : null
}
const CODE_TTL_MINUTES = parseTtlMinutes(process.env.ACCESS_CODE_TTL_MINUTES)
const ACCESS_TTL_MINUTES = parseTtlMinutes(process.env.EVENT_ACCESS_TTL_MINUTES)

/** Normalize any user-typed code: trim, uppercase, strip separators. */
export function normalizeCode(input: string): string {
  return (input || "").trim().toUpperCase().replace(/[\s-]/g, "")
}

function hmac(code: string): string {
  return createHmac("sha256", codeSecret()).update(code).digest("hex")
}

/**
 * Preview an access code WITHOUT redeeming it (Batch 14): the fill board
 * (/join) shows the school identity live while the code is typed, so the
 * participant can confirm the school before submitting. Strictly
 * read-only — never mutates state, never consumes the code — and it
 * reveals nothing beyond what the billboard already shows publicly.
 */
export async function previewCode(params: {
  competitionId?: string | null
  code: string
}): Promise<{
  found: boolean
  schoolName: string | null
  eventCode: string | null
  eventName: string | null
  status: "issued" | "redeemed" | "revoked" | "expired" | "unknown"
}> {
  const code = normalizeCode(params.code || "")
  if (!/^[A-Z0-9]{4,12}$/.test(code)) {
    return { found: false, schoolName: null, eventCode: null, eventName: null, status: "unknown" }
  }

  // resolve the event: explicit id wins, else the CODE itself identifies
  // the event (no event picker on the join screen), else the single joinable
  let competitionId = params.competitionId ?? null
  if (!competitionId) {
    competitionId = await findEventByCode(code)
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
    return { found: false, schoolName: null, eventCode: null, eventName: null, status: "unknown" }
  }

  const comp = await db.competition.findUnique({
    where: { id: competitionId },
    select: { code: true, name: true, nameNp: true },
  })
  const row = await db.accessCode.findFirst({
    where: { competitionId, codeHmac: hmac(code) },
    include: { school: { select: { name: true } } },
  })
  if (!row) {
    return { found: false, schoolName: null, eventCode: comp?.code ?? null, eventName: comp?.name ?? null, status: "unknown" }
  }
  return {
    found: true,
    schoolName: row.school?.name ?? null,
    eventCode: comp?.code ?? null,
    eventName: comp?.name ?? null,
    status: (row.status as "issued" | "redeemed" | "revoked" | "expired") ?? "unknown",
  }
}

function mask(code: string): string {
  return code.length <= 2 ? "**" : code[0] + "*".repeat(code.length - 2) + code[code.length - 1]
}

/** Generate a random 8-char alphanumeric code, collision-checked. */
async function generateUniqueCode(competitionId: string): Promise<string> {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = ""
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)]
    }
    const exists = await db.accessCode.findFirst({
      where: { competitionId, codeHmac: hmac(code), status: { in: ["issued", "redeemed"] } },
      select: { id: true },
    })
    if (!exists) return code
  }
  throw new DomainError(
    "CODE_SPACE_EXHAUSTED",
    `Could not find an unused ${CODE_LENGTH}-character code; raise ACCESS_CODE_LENGTH.`,
    500
  )
}

export interface IssuedCode {
  codeId: string
  code: string // plaintext — shown on the /access-codes big screen (codePlain)
  role: "SCHOOL" | "JUDGE" | "HOST"
  schoolId: string | null
  schoolCode: string | null
  expiresAt: string | null // null = no automatic ending (admin ends the window)
}

/**
 * Host generates a BATCH of generic school codes (the code pool). Schools
 * are created automatically when a code is redeemed — schools join through
 * codes, never manual registration. Codes carry a readable copy (codePlain)
 * so the /access-codes projector screen can render them.
 */
export async function generateCodes(params: {
  competitionId: string
  actorUserId: string
  count: number
  ttlMinutes?: number
}): Promise<{ generated: number; expiresAt: string | null; totalUnused: number }> {
  const { competitionId, actorUserId } = params
  const count = Math.min(200, Math.max(1, Math.round(params.count)))

  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  if (!["draft", "prepared", "lobby", "running", "paused"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "Codes can only be generated while the event is open.", 409)
  }
  // Once the schools-registered approval is ON, registration is closed: no
  // new codes may be created (the imported roster is locked in).
  const approvals = safeApprovals(comp.approvals)
  if (approvals.schoolsRegistered === true) {
    throw new DomainError(
      "REGISTRATION_CLOSED",
      "School registration is closed (schools-registered approval is on). Revoke the approval to generate codes again.",
      409
    )
  }

  // 2026-12-02: no automatic expiry — the join window ends when the admin
  // ends the event; an explicit ttlMinutes (or the env cap) opts back in
  const ttl = params.ttlMinutes ?? CODE_TTL_MINUTES
  const expiresAt = ttl ? new Date(Date.now() + ttl * 60_000) : null

  for (let i = 0; i < count; i++) {
    const code = await generateUniqueCode(competitionId)
    await db.accessCode.create({
      data: {
        competitionId,
        role: "SCHOOL",
        schoolId: null, // generic pool: the school is created on redemption
        codeHmac: hmac(code),
        codePlain: code,
        status: "issued",
        issuedById: actorUserId,
        expiresAt,
      },
    })
  }

  const totalUnused = await db.accessCode.count({
    where: { competitionId, role: "SCHOOL", status: "issued" },
  })

  await audit({
    competitionId,
    actorUserId,
    action: "accessCode.generate",
    detail: { count, expiresAt: expiresAt?.toISOString() ?? null },
  })

  return { generated: count, expiresAt: expiresAt?.toISOString() ?? null, totalUnused }
}

/** Read the approvals JSON defensively (unknown keys are ignored). */
function safeApprovals(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || "{}")
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * Bulk school import (Batch 09): the host pastes/uploads a school list
 * (txt/csv, one name per line, "code,name" pairs allowed). Creates the
 * School rows up-front (S-001 … codes) and optionally one bound access
 * code per school — redeeming such a code maps the participant straight
 * onto the imported school record (registeredAt set).
 */
export async function importSchools(params: {
  competitionId: string
  actorUserId: string
  /** raw text: one school per line; optional "No,Name" or "Name,Location" */
  text?: string
  names?: string[]
}): Promise<{ imported: number; skipped: number; total: number; schools: { code: string; name: string }[] }> {
  const { competitionId, actorUserId } = params

  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  if (!["draft", "prepared"].includes(comp.lifecycle)) {
    throw new DomainError(
      "INVALID_STATE",
      "Schools can only be imported before the event opens (draft/prepared).",
      409
    )
  }

  // parse: explicit names[] wins; else parse the text (csv/txt)
  let entries: { name: string; location?: string }[] = []
  if (params.names?.length) {
    entries = params.names.map((n) => ({ name: n.trim() })).filter((e) => e.name.length >= 2)
  } else if (params.text) {
    for (const rawLine of params.text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line) continue
      // csv header row?
      if (/^(no|s\.?n|sn|school\s*no)[,.;]/i.test(line)) continue
      const cells = line.split(/[,;\t]/).map((c) => c.trim()).filter(Boolean)
      if (cells.length === 0) continue
      // "1,School Name" | "School Name,Kathmandu" | "School Name"
      let name = cells[0]
      let location: string | undefined
      if (cells.length >= 2) {
        if (/^\d+$/.test(cells[0])) name = cells[1]
        else location = cells[1]
        if (cells.length >= 3 && /^\d+$/.test(cells[0])) location = cells[2]
      }
      if (name.length >= 2 && name.length <= 80) entries.push({ name, location })
    }
  }
  // de-dup within the payload (case-insensitive)
  const seen = new Set<string>()
  entries = entries.filter((e) => {
    const k = e.name.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  if (entries.length === 0) {
    throw new DomainError("VALIDATION", "No school names found in the list.", 400)
  }
  if (entries.length > 200) {
    throw new DomainError("VALIDATION", "Import at most 200 schools per batch.", 400)
  }

  // existing schools by name (case-insensitive) — never duplicate
  const existing = await db.school.findMany({ where: { competitionId }, select: { name: true } })
  const existingNames = new Set(existing.map((s) => s.name.toLowerCase()))

  // next school code index
  let next = existing.length + 1
  const created: { code: string; name: string }[] = []
  for (const e of entries) {
    if (existingNames.has(e.name.toLowerCase())) continue
    let schoolCode = ""
    for (let i = next; i < next + 300; i++) {
      const candidate = `S-${String(i).padStart(3, "0")}`
      const clash = await db.school.findUnique({
        where: { competitionId_code: { competitionId, code: candidate } },
      })
      if (!clash) {
        schoolCode = candidate
        next = i + 1
        break
      }
    }
    if (!schoolCode) throw new DomainError("INTERNAL", "Could not allocate a school code.", 500)
    const school = await db.school.create({
      data: {
        competitionId,
        code: schoolCode,
        name: e.name,
        location: e.location ?? null,
        eligible: true,
      },
    })
    await db.schoolLobbyState.create({ data: { schoolId: school.id } })
    created.push({ code: schoolCode, name: school.name })
  }

  const total = await db.school.count({ where: { competitionId } })
  await audit({
    competitionId,
    actorUserId,
    action: "school.import",
    detail: { imported: created.length, skipped: entries.length - created.length, total },
  })
  return { imported: created.length, skipped: entries.length - created.length, total, schools: created }
}

/**
 * One bound access code per imported school that has no live (issued)
 * code yet. Bound codes carry the school's name onto the /access-codes
 * billboard and redemption maps the participant straight to the school.
 */
export async function generateSchoolCodes(params: {
  competitionId: string
  actorUserId: string
}): Promise<{ generated: number; totalUnused: number }> {
  const { competitionId, actorUserId } = params
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  if (!["draft", "prepared", "lobby"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "Codes can only be generated while the event is open.", 409)
  }
  const approvals = safeApprovals(comp.approvals)
  if (approvals.schoolsRegistered === true) {
    throw new DomainError(
      "REGISTRATION_CLOSED",
      "School registration is closed (schools-registered approval is on). Revoke the approval to generate codes again.",
      409
    )
  }

  const schools = await db.school.findMany({
    where: { competitionId },
    orderBy: { code: "asc" },
    include: { issuedAccessCodes: { where: { status: "issued" } } },
  })

  // 2026-12-02: roster-bound codes carry NO automatic expiry either — the
  // window closes when the admin ends the event
  const expiresAt: Date | null = null
  let generated = 0
  for (const s of schools) {
    if (s.issuedAccessCodes.length > 0) continue // already has a live code
    const code = await generateUniqueCode(competitionId)
    await db.accessCode.create({
      data: {
        competitionId,
        role: "SCHOOL",
        schoolId: s.id, // BOUND: redemption maps onto this school
        codeHmac: hmac(code),
        codePlain: code,
        status: "issued",
        issuedById: actorUserId,
        expiresAt,
      },
    })
    generated++
  }

  const totalUnused = await db.accessCode.count({
    where: { competitionId, role: "SCHOOL", status: "issued" },
  })
  await audit({
    competitionId,
    actorUserId,
    action: "accessCode.generateForSchools",
    detail: { generated, totalUnused },
  })
  return { generated, totalUnused }
}

/** The code sheet for the /access-codes projector screen (host/presenter). */
export async function listCodes(competitionId: string) {
  const rows = await db.accessCode.findMany({
    where: { competitionId, role: "SCHOOL" },
    orderBy: { createdAt: "asc" },
    include: { school: { select: { code: true, name: true } } },
  })
  const now = Date.now()
  const codes = rows.map((r) => {
    const expired = !!r.expiresAt && r.expiresAt.getTime() < now
    return {
      id: r.id,
      code: r.codePlain, // readable copy (legacy rows may lack it)
      status: r.status === "issued" && expired ? "expired" : r.status,
      schoolCode: r.school?.code ?? null,
      schoolName: r.school?.name ?? null,
      redeemedAt: r.redeemedAt?.toISOString() ?? null,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }
  })
  return {
    codes,
    totals: {
      total: codes.length,
      redeemed: codes.filter((c) => c.status === "redeemed").length,
      available: codes.filter((c) => c.status === "issued").length,
    },
  }
}

/** Host/owner issues a code for a school slot or the judge slot. */
export async function issueCode(params: {
  competitionId: string
  actorUserId: string
  role: "SCHOOL" | "JUDGE" | "HOST"
  schoolId?: string | null
  ttlMinutes?: number
}): Promise<IssuedCode> {
  const { competitionId, actorUserId, role } = params

  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  if (["archived"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "This event is archived.", 409)
  }

  let school: { id: string; code: string } | null = null
  if (role === "SCHOOL") {
    if (!params.schoolId) throw new DomainError("VALIDATION", "schoolId required for school codes.", 400)
    school = await db.school.findFirst({ where: { id: params.schoolId, competitionId } })
    if (!school) throw new DomainError("NOT_FOUND", "School not in this event.", 404)
  }

  // revoke any prior issued codes for the same slot (replacement semantics)
  await db.accessCode.updateMany({
    where: {
      competitionId,
      role,
      schoolId: role === "SCHOOL" ? params.schoolId : null,
      status: "issued",
    },
    data: { status: "revoked" },
  })

  const code = await generateUniqueCode(competitionId)
  const ttl = params.ttlMinutes ?? CODE_TTL_MINUTES
  const expiresAt = ttl ? new Date(Date.now() + ttl * 60_000) : null

  const row = await db.accessCode.create({
    data: {
      competitionId,
      role,
      schoolId: role === "SCHOOL" ? params.schoolId : null,
      codeHmac: hmac(code),
      status: "issued",
      issuedById: actorUserId,
      expiresAt,
    },
  })

  await audit({
    competitionId,
    actorUserId,
    action: "accessCode.issue",
    entity: `AccessCode:${row.id}`,
    detail: { role, schoolId: school?.id ?? null, expiresAt: expiresAt?.toISOString() ?? null }, // no code value
  })

  return {
    codeId: row.id,
    code, // shown once
    role,
    schoolId: school?.id ?? null,
    schoolCode: school?.code ?? null,
    expiresAt: expiresAt?.toISOString() ?? null,
  }
}

// ------------------------------------------------------------- redemption

export interface RedeemResult {
  sessionToken: string
  competition: { id: string; code: string; name: string; nameNp: string | null }
  role: "SCHOOL" | "JUDGE"
  schoolId: string | null
  displayName: string
  registryId: string
  requiresApproval: boolean
  /** null = the device access window has NO automatic ending — it closes
   *  when the admin ends the event (or extends it explicitly) */
  accessExpiresAt: string | null
}

/** Resolve which joinable event an access code belongs to. The code ALONE
 *  identifies the event — the join screen needs no event picker (that picker
 *  was a bug source: picking the wrong event made valid codes fail). Codes
 *  are 8-char random from a 32-char alphabet, so cross-event clashes are
 *  practically impossible; still, a still-issued match wins when several
 *  events somehow hold the same code. */
export async function findEventByCode(code: string): Promise<string | null> {
  const c = normalizeCode(code || "")
  if (!/^[A-Z0-9]{4,12}$/.test(c)) return null
  const rows = await db.accessCode.findMany({
    where: {
      codeHmac: hmac(c),
      // BUG-09 fix (2026-11-29): codes must resolve from DRAFT too — the
      // host's natural journey (import roster → generate codes → billboard
      // opens) happens while the event is still a draft; participants type
      // the code immediately. Redemption itself stays lifecycle-gated in
      // redeemCode; finished/archived events never resolve.
      competition: { lifecycle: { in: ["draft", "prepared", "lobby", "running", "paused"] } },
    },
    select: { competitionId: true, status: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  })
  if (rows.length === 0) return null
  return (rows.find((r) => r.status === "issued") ?? rows[0]).competitionId
}

export async function redeemCode(params: {
  competitionId: string
  code: string
  schoolName: string
  ip?: string | null
  userAgent?: string | null
}): Promise<RedeemResult> {
  const { competitionId } = params
  // lowercase or mixed-case input works: normalize before validation
  const code = normalizeCode(params.code || "")
  // the desk label: for BOUND codes this may be empty — the school identity
  // comes from the imported roster, the label defaults to the school name
  let schoolName = (params.schoolName || "").trim()

  // 8-char alphanumeric (A-Z 0-9) or legacy 4-10 digit numeric codes
  if (!/^[A-Z0-9]{4,12}$/.test(code) || !/[A-Z]/.test(code) && !/^\d{4,10}$/.test(code)) {
    throw new DomainError("CODE_INVALID", "That code is not valid.", 401)
  }

  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  // BUG-09 fix (2026-11-29): participants may redeem from DRAFT — they land
  // in the waiting lobby while the host finishes setup (prepare/open-lobby/
  // start gates are untouched). The leave flow and the lobby waiting card
  // already support draft-state members. Finished/archived events refuse.
  if (!["draft", "prepared", "lobby", "running", "paused"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "This event is not accepting devices right now.", 409)
  }

  // generic lookup by HMAC; timing-safe compare not needed (lookup by hash)
  const row = await db.accessCode.findFirst({
    where: { competitionId, codeHmac: hmac(code), status: "issued" },
    include: { school: true },
  })
  if (!row) {
    // generic message for invalid/used/expired — no enumeration
    throw new DomainError("CODE_INVALID", "That code is invalid, used or expired.", 401)
  }
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    await db.accessCode.update({ where: { id: row.id }, data: { status: "expired" } })
    throw new DomainError("CODE_INVALID", "That code is invalid, used or expired.", 401)
  }

  // BOUND code (schoolId set at generation from the imported roster): the
  // participant is mapped straight onto the imported school record — the
  // typed name becomes the desk label, the school keeps its imported name.
  let schoolId = row.schoolId
  if (row.role === "SCHOOL" && row.school) {
    if (schoolName.length < 2 || schoolName.length > 80) schoolName = row.school.name
    if (!row.school.registeredAt) {
      await db.school.update({ where: { id: row.school.id }, data: { registeredAt: new Date() } })
    }
  } else if (row.role === "SCHOOL" && !schoolId) {
    // Walk-in pool code redeemed WITHOUT a typed name: the school identity
    // still comes from the code — the roster flow is the primary path and
    // never asks for names; pool codes auto-identify as walk-in schools.
    if (schoolName.length < 2 || schoolName.length > 80) {
      schoolName = `Walk-in School ${code.slice(0, 4)}`
    }
    const existing = await db.school.count({ where: { competitionId } })
    let schoolCode = ""
    for (let i = existing + 1; i < existing + 100; i++) {
      const candidate = `S-${String(i).padStart(3, "0")}`
      const clash = await db.school.findUnique({
        where: { competitionId_code: { competitionId, code: candidate } },
      })
      if (!clash) {
        schoolCode = candidate
        break
      }
    }
    if (!schoolCode) {
      throw new DomainError("INTERNAL", "Could not allocate a school code.", 500)
    }
    const school = await db.school.create({
      data: { competitionId, code: schoolCode, name: schoolName, eligible: true },
    })
    await db.schoolLobbyState.create({ data: { schoolId: school.id } })
    schoolId = school.id
    // link the code to the school so the codes screen shows the name
    await db.accessCode.update({ where: { id: row.id }, data: { schoolId: school.id } })
  }

  // atomic single-use: conditional update — a concurrent redemption loses
  const claimed = await db.accessCode.updateMany({
    where: { id: row.id, status: "issued" },
    data: { status: "redeemed", redeemedAt: new Date() },
  })
  if (claimed.count !== 1) {
    throw new DomainError("CODE_INVALID", "That code is invalid, used or expired.", 401)
  }

  // event access window: NO automatic ending by default (2026-12-02) — the
  // window closes when the admin ends the event; an EVENT_ACCESS_TTL_MINUTES
  // env cap opts back into a wall-clock window
  const accessEnd = ACCESS_TTL_MINUTES
    ? new Date(Date.now() + ACCESS_TTL_MINUTES * 60_000)
    : null

  // ONE active lease per slot: revoke prior lease + registry for this slot
  if (row.role === "SCHOOL") {
    await db.deviceRegistry.updateMany({
      where: { competitionId, role: "SCHOOL", schoolId, approval: { not: "revoked" } },
      data: { approval: "revoked" },
    })
    await db.deviceLease.updateMany({
      where: { competitionId, schoolId: schoolId ?? undefined, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    })
  } else if (row.role === "JUDGE") {
    await db.deviceRegistry.updateMany({
      where: { competitionId, role: "JUDGE", approval: { not: "revoked" } },
      data: { approval: "revoked" },
    })
  } else {
    // HOST (co-host code): session-scoped, no school slot, no lease
    await db.deviceRegistry.updateMany({
      where: { competitionId, role: "HOST", approval: { not: "revoked" } },
      data: { approval: "revoked" },
    })
  }

  // create the underlying event-scoped identity + fresh session + lease.
  // R1 (F-02): the dev-* user row is REUSED for the same slot — revoke its
  // outstanding sessions FIRST so the replaced browser's cookie dies at once
  // (its lease is already revoked above; the new session is issued after).
  const { createEventUser, revokeDeviceUserSessions } = await import("@/lib/server/event-users")
  await revokeDeviceUserSessions(competitionId, row.role as "SCHOOL" | "JUDGE" | "HOST", schoolId ?? null)
  const user = await createEventUser({
    competitionId,
    role: row.role as "SCHOOL" | "JUDGE" | "HOST",
    schoolId,
    displayName: schoolName,
  })

  // DeviceLease.schoolId is a FK to School; judges have no school slot, so
  // school devices get a lease (one per slot) while judge sessions rely on
  // the registry + auth session alone (same revocation semantics).
  // issue the session token BEFORE the lease so the lease is bound to THIS
  // browser session (device binding = session, not IP; reconnects keep it)
  const { createSessionForUser } = await import("@/lib/server/event-users")
  const sessionToken = await createSessionForUser(user.id)
  const { createHash } = await import("crypto")
  const sessionTokenHash = createHash("sha256").update(sessionToken).digest("hex")

  let lease: { id: string } | null = null
  if (row.role === "SCHOOL" && schoolId) {
    lease = await db.deviceLease.create({
      data: {
        competitionId,
        schoolId,
        userId: user.id,
        sessionTokenHash,
        deviceLabel: schoolName.slice(0, 60),
        status: "ACTIVE",
      },
    })
    // BUG-12 (owner direction 2026-11-29): a school that redeemed its code
    // and holds an ACTIVE lease IS present and ready — auto-mark it so the
    // launch checklist never shows "0 ready" against connected desks. The
    // desk can still withdraw with the lobby's "Not ready" button.
    await db.schoolLobbyState.upsert({
      where: { schoolId },
      create: { schoolId, ready: true, readyAt: new Date() },
      update: { ready: true, readyAt: new Date(), lastSeenAt: new Date() },
    })
  }

  // one registry row per (event, role, school slot): replace any prior row
  // (revoked or live) so device substitution reuses the slot. Judge slots
  // (null schoolId) are matched by role instead — Prisma unique keys with
  // null do not match, so we find-then-branch.
  const prior = await db.deviceRegistry.findFirst({
    where: {
      competitionId,
      role: row.role,
      ...(row.role === "SCHOOL" ? { schoolId } : {}),
    },
    orderBy: { joinedAt: "desc" },
  })
  const registry = prior
    ? await db.deviceRegistry.update({
        where: { id: prior.id },
        data: {
          displayName: schoolName,
          lastIp: params.ip ?? null,
          userAgent: params.userAgent?.slice(0, 160) ?? null,
          codeMask: mask(code),
          approval: "waiting",
          accessExpiresAt: accessEnd,
          leaseId: lease?.id ?? null,
          joinedAt: new Date(),
          lastSeenAt: new Date(),
        },
      })
    : await db.deviceRegistry.create({
        data: {
          competitionId,
          role: row.role,
          schoolId,
          displayName: schoolName,
          lastIp: params.ip ?? null,
          userAgent: params.userAgent?.slice(0, 160) ?? null,
          codeMask: mask(code),
          approval: "waiting",
          accessExpiresAt: accessEnd,
          ...(lease ? { leaseId: lease.id } : {}),
        },
      })

  if (lease) {
    await db.accessCode.update({
      where: { id: row.id },
      data: { redeemedByLeaseId: lease.id },
    })
  }

  await audit({
    competitionId,
    actorUserId: user.id,
    action: "accessCode.redeem",
    entity: `DeviceRegistry:${registry.id}`,
    detail: { role: row.role, schoolId, codeMask: mask(code) },
  })

  return {
    sessionToken,
    competition: {
      id: comp.id,
      code: comp.code,
      name: comp.name,
      nameNp: comp.nameNp,
    },
    role: row.role as "SCHOOL" | "JUDGE",
    schoolId,
    displayName: schoolName,
    registryId: registry.id,
    requiresApproval: true, // host approval toggle; lobby entry is immediate
    accessExpiresAt: accessEnd?.toISOString() ?? null,
  }
}

// ------------------------------------------------------------- registry ops

/** Host edits a device's display name (preserves all scores/answers). */
export async function renameDevice(competitionId: string, registryId: string, displayName: string) {
  const name = displayName.trim()
  if (name.length < 2 || name.length > 80) {
    throw new DomainError("VALIDATION", "Name must be 2–80 characters.", 400)
  }
  const row = await db.deviceRegistry.findFirst({ where: { id: registryId, competitionId } })
  if (!row) throw new DomainError("NOT_FOUND", "Device not found.", 404)
  await db.deviceRegistry.update({ where: { id: registryId }, data: { displayName: name } })
  // keep the school's canonical name in sync for display surfaces
  if (row.schoolId) {
    await db.school.update({ where: { id: row.schoolId }, data: { name } })
  }
  return { id: registryId, displayName: name }
}

/** Host approves / revokes a device's access. */
export async function setDeviceApproval(
  competitionId: string,
  registryId: string,
  approval: "waiting" | "approved" | "revoked"
) {
  const row = await db.deviceRegistry.findFirst({ where: { id: registryId, competitionId } })
  if (!row) throw new DomainError("NOT_FOUND", "Device not found.", 404)
  await db.deviceRegistry.update({ where: { id: registryId }, data: { approval } })
  if (approval === "revoked") {
    await db.deviceLease.updateMany({
      where: { id: row.leaseId ?? undefined, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    })
  }
  return { id: registryId, approval }
}

/** Host extends the event access window for active sessions (audited). */
export async function extendAccess(
  competitionId: string,
  actorUserId: string,
  minutes: number
) {
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 24 * 60) {
    throw new DomainError("VALIDATION", "Extension must be 1–1440 minutes.", 400)
  }
  const until = new Date(Date.now() + minutes * 60_000)
  const res = await db.deviceRegistry.updateMany({
    where: { competitionId, approval: { not: "revoked" } },
    data: { accessExpiresAt: until },
  })
  await audit({
    competitionId,
    actorUserId,
    action: "access.extend",
    detail: { minutes, until: until.toISOString(), devices: res.count },
  })
  return { until: until.toISOString(), devices: res.count }
}

/** Is the registry entry's access still valid (not expired/revoked)? */
export function accessValid(r: { approval: string; accessExpiresAt: Date | null }): boolean {
  if (r.approval === "revoked") return false
  if (r.accessExpiresAt && r.accessExpiresAt.getTime() < Date.now()) return false
  return true
}

/** Focus telemetry (best-effort, compact). */
export async function recordFocusEvent(
  competitionId: string,
  registryId: string,
  type: "focus_lost" | "focus_returned" | "hidden" | "visible" | "fullscreen_exited" | "fullscreen_returned"
) {
  const row = await db.deviceRegistry.findFirst({ where: { id: registryId, competitionId } })
  if (!row) return
  const isLost = ["focus_lost", "hidden", "fullscreen_exited"].includes(type)
  await db.deviceRegistry.update({
    where: { id: registryId },
    data: {
      focusLostCount: isLost ? { increment: 1 } : row.focusLostCount,
      focusLastEvent: JSON.stringify({ type, at: new Date().toISOString() }),
      focusLastSeen: new Date(),
    },
  })
}

/** Resolve event access end for a competition (max of device windows). */
export async function eventAccessEnd(competitionId: string): Promise<Date | null> {
  const latest = await db.deviceRegistry.findFirst({
    where: { competitionId, approval: { not: "revoked" } },
    orderBy: { accessExpiresAt: "desc" },
    select: { accessExpiresAt: true },
  })
  return latest?.accessExpiresAt ?? null
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

export { hmac as hmacCode, mask as maskCode, CODE_LENGTH, ACCESS_TTL_MINUTES }
