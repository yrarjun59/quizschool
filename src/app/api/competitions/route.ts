import { NextRequest, NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import { db } from "@/lib/db"
import {audit, getSession, jsonError, readBody, readJson, sameOrigin} from "@/lib/server/auth"
import { competitionSummary, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import { SCREEN_LOCK_ENABLED } from "@/lib/feature-flags"
import type { CompetitionLifecycle } from "@/lib/types"

// GET /api/competitions — all competitions visible to the authenticated user.
// The single admin (OWNER/STAFF) sees every event platform-wide; everyone
// else sees only the events they hold a Membership for.
export async function GET(req: NextRequest) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  let competitions
  if (isPlatformAdmin(user) || isPlatformHost(user)) {
    // 2026-12-02 two-type model: hosts co-manage the event programme — they
    // see every event, exactly like the admin (both hold implicit HOST on
    // every event; listing is the read side of that same authority)
    competitions = await db.competition.findMany({ orderBy: { createdAt: "desc" } })
  } else {
    const memberships = await db.membership.findMany({
      where: { userId: user.id },
      select: { competitionId: true },
    })
    competitions = await db.competition.findMany({
      where: { id: { in: memberships.map((m) => m.competitionId) } },
      orderBy: { createdAt: "desc" },
    })
  }

  const mode = req.nextUrl.searchParams.get("mode") // "REHEARSAL" | "OFFICIAL" filter
  if (mode) competitions = competitions.filter((c) => c.mode === mode)

  const summaries = await Promise.all(competitions.map((c) => competitionSummary(c)))
  return NextResponse.json({ competitions: summaries, serverNow: new Date().toISOString() })
}

interface CreateBody {
  code: string
  name: string
  nameNp?: string
  mode?: "REHEARSAL" | "OFFICIAL"
}

/** Slugify an event name into the code alphabet: uppercase, runs of
 *  non-alphanumerics → single dashes, trimmed, clamped to `max` chars. */
function codeSlug(name: string, max: number): string {
  return (
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+/, "")
      .replace(/-+$/, "")
      .slice(0, max)
      .replace(/-+$/, "")
  ) || "EVENT"
}

/** Auto-generate a short human code (SLUG-n) from the event name when the
 *  creator leaves the code blank. Uniqueness is derived from existing
 *  SLUG / SLUG-n codes and then re-checked with findUnique to guard races. */
async function autoEventCode(name: string): Promise<string> {
  let slug = codeSlug(name, 12)

  // highest already-used index: bare SLUG counts as 0, SLUG-3 counts as 3
  const clashes = await db.competition.findMany({
    where: { OR: [{ code: slug }, { code: { startsWith: slug + "-" } }] },
    select: { code: true },
  })
  let next = 1
  for (const c of clashes) {
    const suffix = c.code.slice(slug.length + 1)
    const n = c.code === slug ? 0 : /^\d+$/.test(suffix) ? parseInt(suffix, 10) : null
    if (n !== null) next = Math.max(next, n + 1)
  }

  // build a unique candidate; if it outgrows 16 chars, shorten the slug and
  // retry the loop (a few attempts, then a safe EVENT-n fallback)
  for (let attempt = 0; attempt < 5; attempt++) {
    let candidate = `${slug}-${next}`
    while (candidate.length <= 16) {
      if (!(await db.competition.findUnique({ where: { code: candidate } }))) return candidate
      next += 1
      candidate = `${slug}-${next}`
    }
    slug = codeSlug(slug.slice(0, Math.max(1, 16 - 1 - String(next).length)), 12)
  }
  return `EVENT-${next}`
}

// POST /api/competitions — HOST or OWNER creates an event. Events are real
// competition records (mode OFFICIAL) — the prepare checklist and launch
// gates protect the start.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  // 2026-12-02 two-type model: platform HOST accounts create and run events
  // too; the admin-only powers (delete, site content, accounts) stay gated.
  const isOwner = user.platformRole === "OWNER" && user.canProvision
  if (user.platformRole !== "STAFF" && user.platformRole !== "HOST" && !isOwner) {
    return jsonError("FORBIDDEN_ROLE", "Only hosts or the admin create events.", 403)
  }

  const body = await readBody<CreateBody>(req)
  const providedCode = body?.code?.trim().toUpperCase() ?? ""
  const name = body?.name?.trim() ?? ""
  const mode = "OFFICIAL" // real events; the old rehearsal mode is retired
  if (providedCode && !/^[A-Z0-9-]{3,16}$/.test(providedCode)) {
    return jsonError(
      "VALIDATION",
      "Code must be 3-16 chars: letters, digits, dashes — or leave blank to auto-generate from the name.",
      400
    )
  }
  if (name.length < 3) return jsonError("VALIDATION", "Name must be at least 3 characters.", 400)

  let code: string
  if (providedCode) {
    const existing = await db.competition.findUnique({ where: { code: providedCode } })
    if (existing) return jsonError("DUPLICATE_CODE", "That event code is already used.", 409)
    code = providedCode
  } else {
    code = await autoEventCode(name)
  }

  const comp = await db.competition.create({
    data: {
      code,
      name,
      nameNp: body?.nameNp?.trim() || null,
      mode,
      lifecycle: "draft",
      // 2026-12-02: the screen-violation freeze-lock arms per event from the
      // master flag (currently OFF — the Launch tab toggle flips it at runtime)
      screenLockEnabled: SCREEN_LOCK_ENABLED,
      createdById: user.id,
    },
  })
  // default modules: Normal first, Quick last
  await db.moduleRun.createMany({
    data: [
      {
        competitionId: comp.id,
        type: "NORMAL",
        order: 1,
        config: JSON.stringify({ secondsDefault: 30, pointsFull: 10, passRule: "reduced" }),
      },
      {
        competitionId: comp.id,
        type: "QUICK",
        order: 2,
        config: JSON.stringify({ questionSeconds: 20, setSeconds: 120 }),
      },
    ],
  })
  // default round skeleton: 7 rounds (Round 1 … Round 7), each with its own
  // question list configured in the Round builder; the host can add more
  // rounds any time — even live during the quiz.
  const normalModId = (
    await db.moduleRun.findFirst({ where: { competitionId: comp.id, type: "NORMAL" } })
  )?.id
  if (normalModId) {
    await db.roundConfig.createMany({
      data: Array.from({ length: 7 }, (_, i) => ({
        competitionId: comp.id,
        moduleId: normalModId,
        logicalId: `round-${String(i + 1).padStart(2, "0")}`,
        title: `Round ${i + 1}`,
        type: "direct",
        ord: i + 1,
        enabled: true,
        selectionMode: "team_selected",
        turnOrder: "rotation",
        config: "{}",
      })),
    })
  }
  await db.membership.create({
    data: { userId: user.id, competitionId: comp.id, role: isOwner ? "OWNER" : "HOST" },
  })
  await audit({
    competitionId: comp.id,
    actorUserId: user.id,
    action: "competition.create",
    detail: { code, mode },
  })
  return NextResponse.json({ ok: true, data: { id: comp.id, code: comp.code } })
}

// PATCH /api/competitions — OWNER/HOST renames an event before it runs.
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const body = await readBody<{ id: string; name?: string; nameNp?: string }>(req)
  if (!body?.id) return jsonError("VALIDATION", "id is required.", 400)

  const isOwner = user.platformRole === "OWNER" && user.canProvision
  const membership = await db.membership.findFirst({
    where: { userId: user.id, competitionId: body.id },
  })
  if (!isOwner && !membership) {
    return jsonError("FORBIDDEN_NOT_MEMBER", "You are not a member of this event.", 403)
  }
  const comp = await db.competition.findUnique({ where: { id: body.id } })
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  if (["running", "paused"].includes(comp.lifecycle)) {
    return jsonError("INVALID_STATE", "Cannot rename an event while it is running.", 409)
  }

  const patch: Record<string, unknown> = {}
  if (body.name !== undefined) {
    const name = body.name.trim()
    if (name.length < 3) return jsonError("VALIDATION", "Name must be at least 3 characters.", 400)
    patch.name = name
  }
  if (body.nameNp !== undefined) patch.nameNp = body.nameNp.trim() || null
  if (Object.keys(patch).length === 0) {
    return jsonError("VALIDATION", "Nothing to update.", 400)
  }
  patch.version = { increment: 1 }

  await db.competition.update({ where: { id: comp.id }, data: patch })
  await audit({
    competitionId: comp.id,
    actorUserId: user.id,
    action: "competition.update",
    detail: { fields: Object.keys(patch).filter((k) => k !== "version") },
  })
  return NextResponse.json({ ok: true, data: { id: comp.id } })
}

// DELETE /api/competitions — admin (OWNER/STAFF) event removal. Any event
// that is not currently live can be deleted; running/paused events must be
// aborted first (an in-flight event cannot vanish under participants' feet).
// Deletion cascades all event data and best-effort removes the media folder;
// audit rows survive (SetNull).
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  if (!isPlatformAdmin(user)) {
    return jsonError("FORBIDDEN_ROLE", "Only the admin deletes events.", 403)
  }

  const body = await readBody<{ id: string }>(req)
  if (!body?.id) return jsonError("VALIDATION", "id is required.", 400)
  const comp = await db.competition.findUnique({ where: { id: body.id } })
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)
  if (["running", "paused"].includes(comp.lifecycle)) {
    return jsonError(
      "INVALID_STATE",
      "This event is live right now — abort or finish it before deleting.",
      409
    )
  }

  // QA 2026-11-28 defect fix: synthetic dev-* participant accounts (and
  // their sessions) used to survive event deletion as orphans. Collect the
  // event's rehearsal users BEFORE the cascade wipes their Memberships,
  // then remove them right after (sessions/leases cascade; audit actor
  // is SetNull so the trail survives untouched).
  const rehearsalUsers = await db.user.findMany({
    where: {
      isRehearsal: true,
      memberships: { some: { competitionId: comp.id } },
    },
    select: { id: true },
  })

  await db.competition.delete({ where: { id: comp.id } }) // cascades all event data
  if (rehearsalUsers.length > 0) {
    await db.user.deleteMany({ where: { id: { in: rehearsalUsers.map((u) => u.id) } } })
  }
  // best-effort cleanup of uploaded media files (rows cascade above)
  try {
    const mediaRoot = process.env.MEDIA_STORAGE_DIR || path.join(process.cwd(), "storage", "media")
    await fs.rm(path.join(mediaRoot, comp.id), { recursive: true, force: true })
  } catch {
    // non-fatal: orphaned files are harmless
  }
  await audit({
    actorUserId: user.id,
    action: "competition.delete",
    detail: { code: comp.code, name: comp.name, lifecycle: comp.lifecycle },
  })
  return NextResponse.json({ ok: true, data: { id: comp.id } })
}
