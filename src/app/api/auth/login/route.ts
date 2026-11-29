import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyPassword, newSessionToken } from "@/lib/auth-crypto"
import {
  audit,
  checkLoginThrottle,
  clearLoginThrottle,
  clientKey,
  getSession,
  isSecureRequest,
  jsonError,
  readJson,
  registerLoginFailure,
  sameOrigin,
  sessionCookie,
} from "@/lib/server/auth"

interface LoginBody {
  username: string
  password: string
  /** direct-login link token (owner-issued, /login?via=…) */
  via?: string
}

/** Single-seat admin lock (user request 2025-11-28): while one admin
 * (OWNER/STAFF) is signed in and actively polling, no other admin login
 * is accepted. "Active" = session heartbeat (lastSeenAt) within this
 * window — closing the tab stops the heartbeat and frees the seat. */
const ADMIN_SEAT_FRESH_MS = 120_000

async function adminSeatTaken(): Promise<boolean> {
  const cutoff = new Date(Date.now() - ADMIN_SEAT_FRESH_MS)
  const active = await db.authSession.count({
    where: {
      revokedAt: null,
      expiresAt: { gt: new Date() },
      lastSeenAt: { gt: cutoff },
      user: { active: true, platformRole: { in: ["OWNER", "STAFF"] } },
    },
  })
  return active > 0
}

function seatTakenError() {
  return jsonError(
    "ADMIN_SEAT_TAKEN",
    "An admin is already signed in on another device. The admin seat is single — ask them to sign out first, or wait a couple of minutes after their tab closes.",
    409
  )
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)

  const body = await readJson<LoginBody & { payload?: LoginBody }>(req)
  // accept both a plain {username,password} body and the standard command
  // envelope {payload:{...}} used by the shared client helper
  const raw: LoginBody | null = body?.payload ?? body

  // ---- direct-login link (/login?via=TOKEN) — LAN convenience, Batch 16.
  // The token is a per-user secret the owner generates in the accounts
  // panel; opening the link signs the user in without typing credentials.
  if (raw?.via) {
    const user = await db.user.findUnique({ where: { loginToken: raw.via } })
    if (!user || !user.active || !user.loginToken) {
      await audit({ action: "auth.login", ok: false, detail: { reason: "bad_link_token" } })
      return jsonError("BAD_LINK", "This sign-in link is no longer valid — ask the owner for a new one.", 401)
    }
    if (user.platformRole === "SCHOOL" || user.platformRole === "JUDGE" || user.username.startsWith("dev-")) {
      return jsonError("PASSWORD_LOGIN_DISABLED", "Schools and judges join with the event access code on the Join screen.", 403)
    }
    if (user.platformRole === "OWNER" || user.platformRole === "STAFF") {
      if (await adminSeatTaken()) {
        await audit({ actorUserId: user.id, action: "auth.login", ok: false, detail: { reason: "admin_seat_taken" } })
        return seatTakenError()
      }
    }
    const { token, tokenHash } = newSessionToken()
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000)
    await db.authSession.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt,
        userAgent: req.headers.get("user-agent")?.slice(0, 120) ?? null,
      },
    })
    await audit({ actorUserId: user.id, action: "auth.login", ok: true, detail: { via: "link" } })
    const secure = isSecureRequest(req)
    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        platformRole: user.platformRole,
        isRehearsal: user.isRehearsal,
      },
    })
    res.cookies.set(sessionCookie(token, secure))
    return res
  }

  const username = raw?.username?.trim().toLowerCase() ?? ""
  const password = raw?.password ?? ""
  if (!username || !password) {
    return jsonError("VALIDATION", "Username and password are required.", 400)
  }

  const tKey = clientKey(req, username)
  const throttle = checkLoginThrottle(tKey)
  if (!throttle.allowed) {
    return jsonError(
      "THROTTLED",
      `Too many attempts. Try again in ${throttle.retryAfterSec} seconds.`,
      429
    )
  }

  const user = await db.user.findUnique({ where: { username } })
  // generic error: never reveal whether the username exists
  if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
    registerLoginFailure(tKey)
    await audit({
      action: "auth.login",
      ok: false,
      detail: { username },
    })
    return jsonError("BAD_CREDENTIALS", "Invalid username or password.", 401)
  }

  // Batch 03 §0.1: only OWNER/STAFF (admin/host) use password login.
  // School and judge devices join with event access codes; legacy school/
  // judge password accounts are disabled (non-destructive — rows retained).
  if (user.platformRole === "SCHOOL" || user.platformRole === "JUDGE") {
    await audit({
      actorUserId: user.id,
      action: "auth.login",
      ok: false,
      detail: { reason: "role_uses_access_codes" },
    })
    return jsonError(
      "PASSWORD_LOGIN_DISABLED",
      "Schools and judges join with the event access code on the Join screen — password login is disabled.",
      403
    )
  }

  // device identities created by code redemption never password-login
  if (user.username.startsWith("dev-")) {
    return jsonError("PASSWORD_LOGIN_DISABLED", "Use the event access code to join.", 403)
  }

  // single-seat admin lock: only one signed-in admin at a time
  if (user.platformRole === "OWNER" || user.platformRole === "STAFF") {
    if (await adminSeatTaken()) {
      await audit({ actorUserId: user.id, action: "auth.login", ok: false, detail: { reason: "admin_seat_taken" } })
      return seatTakenError()
    }
  }

  clearLoginThrottle(tKey)
  const { token, tokenHash } = newSessionToken()
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000)
  await db.authSession.create({
    data: {
      tokenHash,
      userId: user.id,
      expiresAt,
      userAgent: req.headers.get("user-agent")?.slice(0, 120) ?? null,
    },
  })
  await audit({ actorUserId: user.id, action: "auth.login", ok: true })
  const secure = isSecureRequest(req)
  const res = NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      platformRole: user.platformRole,
      isRehearsal: user.isRehearsal,
    },
  })
  res.cookies.set(sessionCookie(token, secure))
  return res
}

export async function GET(req: NextRequest) {
  // convenience: current session info
  const session = await getSession(req)
  if (!session) return NextResponse.json({ user: null })
  return NextResponse.json(session)
}
