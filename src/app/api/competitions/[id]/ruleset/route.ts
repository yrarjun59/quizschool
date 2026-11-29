import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import {getSession, jsonError, readBody, sameOrigin} from "@/lib/server/auth"
import { requireRole, DomainError , resolveCompetition, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import {
  readRuleset, writeRuleValues, transitionRuleset, missingRuleFields,
  confirmRulebook, missingRuleFieldsFor,
  TEAM_SOURCE_NOTES, STANDARD_POLICY,
} from "@/lib/server/ruleset"
import { packCatalogue, applyRulePack, getSelectedPack } from "@/lib/server/rule-packs"

// GET /api/competitions/[id]/ruleset — read rules (staff)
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
  const rs = await readRuleset(competitionId)
  const missing = await missingRuleFields(competitionId)
  // per-book gaps (2026-12-02): each Confirm button names only its own
  const missingNormal = await missingRuleFieldsFor(competitionId, "normal")
  const missingQuick = await missingRuleFieldsFor(competitionId, "quick")
  const selected = await getSelectedPack(competitionId)
  return NextResponse.json({
    ...rs,
    missingFields: missing,
    missingNormal,
    missingQuick,
    packs: packCatalogue(),
    selectedPack: selected ? { id: selected.id, name: selected.name } : null,
  })
}

interface Body {
  op: "writeValues" | "transition" | "applyPack" | "confirmBook"
  patch?: Record<string, unknown>
  to?: "validated" | "approved" | "locked"
  packId?: string
  book?: "normal" | "quick"
}

// POST /api/competitions/[id]/ruleset — edit draft values or transition status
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


  const user = await db.user.findUnique({ where: { id: session.user.id } })
  // 2026-12-02 two-type model: the admin AND platform-host accounts hold
  // full rulebook authority (draft → approve/lock is part of running an
  // event); membership-level co-hosts keep the restricted draft-only path
  const isOwner = isPlatformAdmin(user) || isPlatformHost(user)

  // hosts may draft values; only owner transitions to approved/locked
  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const body = await readBody<Body>(req)
  if (!body?.op) return jsonError("VALIDATION", "op is required.", 400)

  try {
    if (body.op === "writeValues") {
      if (!body.patch) return jsonError("VALIDATION", "patch is required.", 400)
      // hosts cannot set these organizer-only fields directly
      const rs = await writeRuleValues(competitionId, isOwner, body.patch as never)
      const missing = await missingRuleFields(competitionId)
      return NextResponse.json({ ...rs, missingFields: missing })
    }
    if (body.op === "applyPack") {
      if (!body.packId) return jsonError("VALIDATION", "packId is required.", 400)
      const r = await applyRulePack(competitionId, body.packId, isOwner)
      const rs2 = await readRuleset(competitionId)
      const missing2 = await missingRuleFields(competitionId)
      const selected = await getSelectedPack(competitionId)
      return NextResponse.json({
        ...rs2,
        missingFields: missing2,
        appliedPack: r.applied,
        packs: packCatalogue(),
        selectedPack: selected ? { id: selected.id, name: selected.name } : null,
      })
    }
    if (body.op === "transition") {
      if (!body.to) return jsonError("VALIDATION", "to is required.", 400)
      const rs = await transitionRuleset(competitionId, body.to, isOwner)
      const missing = await missingRuleFields(competitionId)
      return NextResponse.json({ ...rs, missingFields: missing })
    }
    // 2026-12-02: per-book Confirm — the Normal and Rapid rulebooks each
    // carry their own Confirm button (yellow → green Confirmed)
    if (body.op === "confirmBook") {
      if (body.book !== "normal" && body.book !== "quick") {
        return jsonError("VALIDATION", "book must be normal or quick.", 400)
      }
      const rs = await confirmRulebook(competitionId, body.book, isOwner)
      const missing = await missingRuleFields(competitionId)
      const missingNormal = await missingRuleFieldsFor(competitionId, "normal")
      const missingQuick = await missingRuleFieldsFor(competitionId, "quick")
      return NextResponse.json({ ...rs, missingFields: missing, missingNormal, missingQuick })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${body.op}`, 400)
  } catch (e) {
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("ruleset failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}

// Re-export demo policy + notes for client reference via GET ?meta=1
export async function OPTIONS() {
  return NextResponse.json({ TEAM_SOURCE_NOTES, STANDARD_POLICY })
}
