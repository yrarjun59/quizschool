import "server-only"
import { randomBytes } from "crypto"
import { db } from "@/lib/db"

// -----------------------------------------------------------------------
// Event-scoped identities for code-redeemed devices (Batch 03 §0.2).
// Reuses the existing User + AuthSession infrastructure — NO second
// authentication framework. A device user is a normal User row flagged
// `accessVia: "code"`, created per (competition, role, school slot) and
// linked to a Membership so all existing RBAC checks keep working.
// Legacy school/judge password accounts stay for history; their password
// login is disabled at the login route, rows are never deleted.
// -----------------------------------------------------------------------

export async function createEventUser(params: {
  competitionId: string
  role: "SCHOOL" | "JUDGE" | "HOST"
  schoolId?: string | null
  displayName: string
}) {
  const { competitionId, role, displayName } = params
  const uname = `dev-${role.toLowerCase()}-${competitionId.slice(-8)}-${params.schoolId?.slice(-6) ?? (role === "HOST" ? "cohost" : "judge")}`
  const existing = await db.user.findUnique({ where: { username: uname } })
  let user = existing
  if (!user) {
    user = await db.user.create({
      data: {
        username: uname,
        displayName: displayName.slice(0, 80),
        // random unusable password hash placeholder — password login never
        // succeeds for device users (login route rejects accessVia=code)
        passwordHash: `!code-${randomBytes(16).toString("hex")}`,
        platformRole: role,
        isRehearsal: true,
        note: "Device identity created by access-code redemption",
        active: true,
      },
    })
  } else {
    user = await db.user.update({
      where: { id: user.id },
      data: { displayName: displayName.slice(0, 80), active: true },
    })
  }

  // membership so requireRole/resolveRoles keep working unchanged
  const membership = await db.membership.findFirst({
    where: { userId: user.id, competitionId },
  })
  if (!membership) {
    await db.membership.create({
      data: { userId: user.id, competitionId, role, schoolId: params.schoolId ?? null },
    })
  } else if (membership.schoolId !== (params.schoolId ?? null)) {
    // device replaced onto a different slot — keep membership aligned
    await db.membership.update({
      where: { id: membership.id },
      data: { schoolId: params.schoolId ?? null },
    })
  }

  return user
}

/** Issue a fresh opaque session token (AuthSession row) for a device user. */
export async function createSessionForUser(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url")
  const { createHash } = await import("crypto")
  const tokenHash = createHash("sha256").update(token).digest("hex")
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12) // session lifetime; access window enforced per request
  await db.authSession.create({
    data: { userId, tokenHash, expiresAt },
  })
  return token
}
