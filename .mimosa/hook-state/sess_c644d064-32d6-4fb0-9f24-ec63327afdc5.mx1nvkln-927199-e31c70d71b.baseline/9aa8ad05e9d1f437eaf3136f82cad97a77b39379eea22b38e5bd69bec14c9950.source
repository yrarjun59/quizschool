import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import {audit, getSession, jsonError, readBody, readJson, sameOrigin} from "@/lib/server/auth"
import { requireRole, resolveCompetition, DomainError } from "@/lib/server/competition"
import { importSchools, generateSchoolCodes } from "@/lib/server/access-codes"

interface SchoolBody {
  code: string
  name: string
  nameNp?: string
  location?: string
  eligible?: boolean
}

interface PatchBody {
  schoolId: string
  eligible: boolean
}

interface ImportBody {
  op: "importSchools" | "generateSchoolCodes"
  /** raw txt/csv payload (one school per line) */
  text?: string
  /** or an explicit name list */
  names?: string[]
}

// POST /api/competitions/[id]/schools — the structured school-registration
// pipeline (Batch 09). Manual per-school registration stays disabled; the
// host instead IMPORTS the school roster (txt/csv paste or upload) and then
// generates one bound access code per school:
//   op=importSchools        { text | names }  → creates S-001… roster rows
//   op=generateSchoolCodes  { }               → one bound code per school
// Redemption of a bound code maps the participant straight onto the school.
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

  const comp = await resolveCompetition(competitionId)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  const role = await requireRole(session.user.id, comp.id, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const body = await readJson<ImportBody & { payload?: ImportBody }>(req)
  const p = body?.payload?.op ? body.payload : body
  if (!p?.op) {
    return jsonError(
      "MANUAL_ADD_DISABLED",
      "Schools join through access codes. Import the roster (op=importSchools) and generate school codes (op=generateSchoolCodes) instead of manual adds.",
      409
    )
  }

  try {
    if (p.op === "importSchools") {
      const r = await importSchools({
        competitionId: comp.id,
        actorUserId: session.user.id,
        text: p.text,
        names: p.names,
      })
      return NextResponse.json({ ok: true, data: r })
    }
    if (p.op === "generateSchoolCodes") {
      const r = await generateSchoolCodes({
        competitionId: comp.id,
        actorUserId: session.user.id,
      })
      return NextResponse.json({ ok: true, data: r })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${p.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("schools op failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}

export async function PATCH(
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

  const body = await readBody<PatchBody>(req)
  if (!body?.schoolId || typeof body.eligible !== "boolean") {
    return jsonError("VALIDATION", "schoolId and eligible are required.", 400)
  }
  const school = await db.school.findFirst({ where: { id: body.schoolId, competitionId } })
  if (!school) return jsonError("NOT_FOUND", "School not in this event.", 404)

  await db.school.update({ where: { id: school.id }, data: { eligible: body.eligible } })
  await db.competition.update({
    where: { id: competitionId },
    data: { version: { increment: 1 } },
  })
  await audit({
    competitionId,
    actorUserId: session.user.id,
    action: "school.setEligible",
    entity: `School:${school.id}`,
    detail: { eligible: body.eligible },
  })
  return NextResponse.json({ ok: true })
}

interface EditBody {
  schoolId: string
  code?: string
  name?: string
  nameNp?: string
  location?: string
}

// PUT — edit a school's registration details (before/during lobby).
// Code changes are allowed while unpaired; once devices joined, only
// names/location change (identity churn would strand device leases).
export async function PUT(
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

  const body = await readBody<EditBody>(req)
  if (!body?.schoolId) return jsonError("VALIDATION", "schoolId is required.", 400)
  const school = await db.school.findFirst({ where: { id: body.schoolId, competitionId } })
  if (!school) return jsonError("NOT_FOUND", "School not in this event.", 404)

  let code = school.code
  if (body.code !== undefined) {
    code = body.code.trim().toUpperCase()
    if (!/^[A-Z0-9-]{3,12}$/.test(code)) {
      return jsonError("VALIDATION", "School code must be 3-12 chars: letters, digits, dashes.", 400)
    }
    if (code !== school.code) {
      const devices = await db.deviceLease.count({ where: { schoolId: school.id, status: "ACTIVE" } })
      if (devices > 0) {
        return jsonError(
          "SCHOOL_HAS_DEVICES",
          "This school has joined devices; code changes are disabled to avoid stranding them.",
          409
        )
      }
      const dup = await db.school.findUnique({
        where: { competitionId_code: { competitionId, code } },
      })
      if (dup) return jsonError("DUPLICATE_CODE", "That school code already exists in this event.", 409)
    }
  }
  if (body.name !== undefined && body.name.trim().length < 3) {
    return jsonError("VALIDATION", "School name must be at least 3 characters.", 400)
  }

  await db.school.update({
    where: { id: school.id },
    data: {
      code,
      name: body.name?.trim() ?? school.name,
      nameNp: body.nameNp !== undefined ? body.nameNp.trim() || null : school.nameNp,
      location: body.location !== undefined ? body.location.trim() || null : school.location,
    },
  })
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  await audit({
    competitionId,
    actorUserId: session.user.id,
    action: "school.edit",
    entity: `School:${school.id}`,
    detail: { code, name: body.name ?? school.name },
  })
  return NextResponse.json({ ok: true })
}

// DELETE — remove a school before the event starts. Blocked once the
// school has score facts (played) or active devices; archival history is
// preserved by the ledger, so deletion is a pre-event registration action.
export async function DELETE(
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

  const comp = await resolveCompetition(competitionId)
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  if (!["draft", "prepared", "lobby"].includes(comp.lifecycle)) {
    return jsonError("INVALID_STATE", "Schools can only be removed before the event runs.", 409)
  }

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const body = await readBody<{ schoolId: string }>(req)
  if (!body?.schoolId) return jsonError("VALIDATION", "schoolId is required.", 400)
  const school = await db.school.findFirst({ where: { id: body.schoolId, competitionId } })
  if (!school) return jsonError("NOT_FOUND", "School not in this event.", 404)

  const played = await db.scoreFact.count({ where: { schoolId: school.id } })
  if (played > 0) {
    return jsonError("SCHOOL_HAS_HISTORY", "This school has played; archive the event instead of deleting it.", 409)
  }

  await db.schoolLobbyState.deleteMany({ where: { schoolId: school.id } })
  await db.accessCode.deleteMany({ where: { schoolId: school.id } })
  await db.school.delete({ where: { id: school.id } })
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  await audit({
    competitionId,
    actorUserId: session.user.id,
    action: "school.delete",
    entity: `School:${school.id}`,
    detail: { code: school.code, name: school.name },
  })
  return NextResponse.json({ ok: true })
}
