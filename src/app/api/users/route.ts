import { NextRequest, NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { db } from "@/lib/db"
import { hashPassword } from "@/lib/auth-crypto"
import { audit, getSession, jsonError, readBody, sameOrigin } from "@/lib/server/auth"
import { isPlatformAdmin } from "@/lib/server/competition"

interface CreateAccountBody {
  username: string
  displayName: string
  password: string
  // 2026-12-02 two-type model: HOST is the account type the admin creates
  // for event runners; STAFF remains the (legacy alias of) the admin seat
  platformRole: "STAFF" | "HOST" | "SCHOOL" | "PRESENTER"
  competitionId?: string
  schoolId?: string
}

interface UpdateAccountBody {
  userId: string
  displayName?: string
  platformRole?: "STAFF" | "HOST" | "SCHOOL" | "PRESENTER"
  active?: boolean
  password?: string
  /** rotate the direct-login link token (/login?via=…) */
  rotateLoginToken?: boolean
}

function genPassword() {
  const words = ["Himal", "Sherpa", "Laliguras", "Kathmandu", "Annapurna", "Sagarmatha", "Pokhara", "Chitwan"]
  const w1 = words[Math.floor(Math.random() * words.length)]
  const w2 = words[Math.floor(Math.random() * words.length)]
  return `${w1}-${w2}-${100 + Math.floor(Math.random() * 900)}`
}

async function requireOwner(req: NextRequest) {
  const session = await getSession(req)
  if (!session) return { error: jsonError("UNAUTHENTICATED", "Sign in first.", 401) }
  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return { error: jsonError("UNAUTHENTICATED", "Sign in first.", 401) }
  if (!isPlatformAdmin(user)) {
    return { error: jsonError("FORBIDDEN_ROLE", "Only the admin manages accounts.", 403) }
  }
  return { user }
}

// POST /api/users — OWNER-only account provisioning.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const { user, error } = await requireOwner(req)
  if (error || !user) return error!

  const body = await readBody<CreateAccountBody>(req)
  const username = body?.username?.trim().toLowerCase() ?? ""
  const displayName = body?.displayName?.trim() ?? ""
  const password = body?.password?.trim() || genPassword()
  const platformRole = body?.platformRole ?? "SCHOOL"
  if (!/^[a-z0-9-]{3,24}$/.test(username)) {
    return jsonError("VALIDATION", "Username must be 3-24 chars: lowercase letters, digits, dashes.", 400)
  }
  if (displayName.length < 3) return jsonError("VALIDATION", "Display name too short.", 400)
  if (password.length < 8) return jsonError("VALIDATION", "Password must be at least 8 characters.", 400)

  const dup = await db.user.findUnique({ where: { username } })
  if (dup) return jsonError("DUPLICATE", "That username already exists.", 409)

  const created = await db.user.create({
    data: {
      username,
      displayName,
      passwordHash: hashPassword(password),
      platformRole,
      isRehearsal: false,
      canProvision: false,
    },
  })
  if (body?.competitionId) {
    await db.membership.create({
      data: {
        userId: created.id,
        competitionId: body.competitionId,
        role: platformRole,
        schoolId: body.schoolId ?? null,
      },
    })
  }
  await audit({
    actorUserId: user.id,
    action: "user.create",
    entity: `User:${created.id}`,
    detail: { username, platformRole },
  })
  return NextResponse.json({ ok: true, data: { username, password } })
}

// PATCH /api/users — OWNER-only account update (name, role, active, password).
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const { user, error } = await requireOwner(req)
  if (error || !user) return error!

  const body = await readBody<UpdateAccountBody>(req)
  if (!body?.userId) return jsonError("VALIDATION", "userId is required.", 400)

  const target = await db.user.findUnique({ where: { id: body.userId } })
  if (!target) return jsonError("NOT_FOUND", "Account not found.", 404)
  if (target.id === user.id) {
    return jsonError("FORBIDDEN", "You cannot edit your own owner account here.", 403)
  }
  if (target.platformRole === "OWNER") {
    return jsonError("FORBIDDEN", "Other owner accounts are managed directly in the database.", 403)
  }

  const patch: Record<string, unknown> = {}
  if (body.displayName !== undefined) {
    const name = body.displayName.trim()
    if (name.length < 3) return jsonError("VALIDATION", "Display name too short.", 400)
    patch.displayName = name
  }
  if (body.platformRole !== undefined) patch.platformRole = body.platformRole
  if (body.active !== undefined) patch.active = !!body.active
  if (body.password !== undefined && body.password !== "") {
    if (body.password.length < 8) {
      return jsonError("VALIDATION", "Password must be at least 8 characters.", 400)
    }
    patch.passwordHash = hashPassword(body.password)
  }
  // direct-login link token: rotate → new secret, old link stops working
  let newToken: string | null = null
  if (body.rotateLoginToken) {
    newToken = randomBytes(18).toString("base64url")
    patch.loginToken = newToken
  }
  if (Object.keys(patch).length === 0) {
    return jsonError("VALIDATION", "Nothing to update.", 400)
  }

  await db.user.update({ where: { id: target.id }, data: patch })
  // deactivating also revokes the account's sessions
  if (patch.active === false) {
    await db.authSession.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }
  await audit({
    actorUserId: user.id,
    action: "user.update",
    entity: `User:${target.id}`,
    detail: {
      username: target.username,
      fields: Object.keys(patch).filter((k) => k !== "passwordHash"),
      passwordReset: patch.passwordHash !== undefined,
      loginLinkRotated: patch.loginToken !== undefined,
    },
  })
  return NextResponse.json({ ok: true, data: { id: target.id, loginToken: newToken ?? undefined } })
}

// DELETE /api/users — OWNER-only account removal. Blocks the account that
// created events still in progress (reassign or finish those first).
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const { user, error } = await requireOwner(req)
  if (error || !user) return error!

  const body = await readBody<{ userId: string }>(req)
  if (!body?.userId) return jsonError("VALIDATION", "userId is required.", 400)

  const target = await db.user.findUnique({ where: { id: body.userId } })
  if (!target) return jsonError("NOT_FOUND", "Account not found.", 404)
  if (target.id === user.id) {
    return jsonError("FORBIDDEN", "You cannot delete your own account.", 403)
  }
  if (target.platformRole === "OWNER") {
    return jsonError("FORBIDDEN", "Owner accounts cannot be deleted here.", 403)
  }
  const liveEvents = await db.competition.count({
    where: { createdById: target.id, lifecycle: { in: ["lobby", "running", "paused"] } },
  })
  if (liveEvents > 0) {
    return jsonError(
      "USER_HAS_EVENTS",
      "This account still runs live events. Finish or abort them first.",
      409
    )
  }

  await db.user.delete({ where: { id: target.id } }) // cascades sessions/memberships
  await audit({
    actorUserId: user.id,
    action: "user.delete",
    entity: `User:${target.id}`,
    detail: { username: target.username },
  })
  return NextResponse.json({ ok: true, data: { id: target.id } })
}

// GET /api/users — list accounts (owner only), passwords never included
export async function GET(req: NextRequest) {
  const { error } = await requireOwner(req)
  if (error) return error
  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      username: true,
      displayName: true,
      platformRole: true,
      isRehearsal: true,
      active: true,
      note: true,
      createdAt: true,
      loginToken: true,
    },
  })
  return NextResponse.json({ users })
}
