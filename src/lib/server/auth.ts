import "server-only"
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { SESSION_COOKIE, SESSION_TTL_MS, newSessionToken, sha256 } from "@/lib/auth-crypto"
import type { PublicUser, SessionInfo } from "@/lib/types"

// ---------------------------------------------------------------- session resolution

export async function getSession(req: NextRequest): Promise<SessionInfo | null> {
  const raw = req.cookies.get(SESSION_COOKIE)?.value
  if (!raw) return null
  const tokenHash = sha256(raw)
  const session = await db.authSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  })
  if (!session) return null
  if (session.revokedAt) return null
  if (session.expiresAt.getTime() < Date.now()) return null
  if (!session.user.active) return null
  // sliding expiry, but capped at grant + TTL
  const now = new Date()
  const cap = new Date(session.createdAt.getTime() + SESSION_TTL_MS)
  const nextExpiry = new Date(Math.min(now.getTime() + SESSION_TTL_MS, cap.getTime()))
  await db.authSession.update({
    where: { id: session.id },
    data: { lastSeenAt: now, expiresAt: nextExpiry },
  })
  return {
    user: toPublicUser(session.user),
    expiresAt: nextExpiry.toISOString(),
  }
}

export function toPublicUser(u: {
  id: string
  username: string
  displayName: string
  platformRole: string
  isRehearsal: boolean
}): PublicUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    platformRole: u.platformRole,
    isRehearsal: u.isRehearsal,
  }
}

// ---------------------------------------------------------------- cookies

export function sessionCookie(token: string, secure: boolean) {
  const opts: Record<string, unknown> = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  }
  if (secure) opts.secure = true
  return { name: SESSION_COOKIE, value: token, ...opts }
}

export function clearedSessionCookie() {
  return { name: SESSION_COOKIE, value: "", httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 0 }
}

// ---------------------------------------------------------------- origin / CSRF

export function sameOrigin(req: NextRequest): boolean {
  // CSRF gate for state-changing requests.
  //
  // PRIMARY signal — Sec-Fetch-Site (Fetch Metadata), set by the browser and
  // NOT forgeable by page script: "same-origin"/"same-site" means the
  // browser itself vouches the request came from our own origin. A hostile
  // page can never make a browser send "same-origin" for a cross-site
  // request, so this pass is safe on ANY proxy topology (hosted preview
  // with rewritten Host included) and is what actually fixes login 403s
  // there. "none" covers direct address-bar/navigation requests.
  const fetchSite = req.headers.get("sec-fetch-site")
  if (fetchSite === "same-origin" || fetchSite === "same-site" || fetchSite === "none") {
    return true
  }
  if (fetchSite) {
    // any other value (cross-site, same-origin-ish unknowns) — reject
    return false
  }
  // No Sec-Fetch-Site (older browser or non-browser client): fall through
  // to the Origin/Host comparison below. A missing Origin on a POST means
  // curl/tests — allowed so operational scripts keep working.
  const origin = req.headers.get("origin")
  if (!origin) return true
  // The browser's Origin must match ONE of the hosts this deployment is
  // legitimately served under. Behind one or two reverse proxies (hosted
  // preview, local Caddy) the public host can appear in x-forwarded-host
  // (possibly comma-chained), plain host, or only in PUBLIC_ORIGIN when
  // the proxy rewrites Host entirely. Compare against ALL candidates so
  // a valid same-site login never 403s, while foreign origins still do.
  // NOTE: browsers cannot forge x-forwarded-host (forbidden header) — it
  // is only added by the trusted proxy in front of this server. Spoofing
  // it requires a non-browser client, which CSRF protection does not
  // cover anyway (no ambient credential attachment).
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    return false
  }
  // Normalize default ports (https://x ≡ x:443, http://x ≡ x:80) so a proxy
  // that appends an explicit port never breaks a matching Origin.
  const norm = (h: string) => h.replace(/:80$/, "").replace(/:443$/, "")
  const candidates = new Set<string>()
  const fwd = req.headers.get("x-forwarded-host")
  if (fwd) fwd.split(",").forEach((h) => h.trim() && candidates.add(norm(h.trim())))
  const host = req.headers.get("host")
  if (host) candidates.add(norm(host))
  const publicOrigin = process.env.PUBLIC_ORIGIN
  if (publicOrigin) {
    try {
      candidates.add(norm(new URL(publicOrigin).host))
    } catch {
      // ignore a malformed PUBLIC_ORIGIN
    }
  }
  return candidates.has(norm(originHost))
}

export function isSecureRequest(req: NextRequest): boolean {
  // Caddy in this sandbox terminates TLS; treat x-forwarded-proto as authoritative
  const proto = req.headers.get("x-forwarded-proto")
  return proto ? proto === "https" : req.nextUrl.protocol === "https:"
}

// ---------------------------------------------------------------- login throttling

interface ThrottleEntry {
  count: number
  resetAt: number
}

const globalForThrottle = globalThis as unknown as {
  qsLoginThrottle: Map<string, ThrottleEntry> | undefined
}
const throttle: Map<string, ThrottleEntry> = (globalForThrottle.qsLoginThrottle ??= new Map())

const MAX_FAILURES = 5
const WINDOW_MS = 5 * 60_000

export function checkLoginThrottle(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()
  const entry = throttle.get(key)
  if (!entry || entry.resetAt < now) return { allowed: true, retryAfterSec: 0 }
  if (entry.count < MAX_FAILURES) return { allowed: true, retryAfterSec: 0 }
  return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) }
}

export function registerLoginFailure(key: string) {
  const now = Date.now()
  const entry = throttle.get(key)
  if (!entry || entry.resetAt < now) {
    throttle.set(key, { count: 1, resetAt: now + WINDOW_MS })
  } else {
    entry.count += 1
  }
}

export function clearLoginThrottle(key: string) {
  throttle.delete(key)
}

export function clientKey(req: NextRequest, username: string): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "local"
  return `${ip}|${username.toLowerCase()}`
}

// ---------------------------------------------------------------- helpers

export function jsonError(code: string, message: string, status = 400) {
  return NextResponse.json({ error: { code, message } }, { status })
}

export async function readJson<T>(req: NextRequest): Promise<T | null> {
  try {
    return (await req.json()) as T
  } catch {
    return null
  }
}

/**
 * Read a request body, transparently unwrapping the client CommandEnvelope
 * ({requestId, payload}) that apiPost sends. Plain JSON bodies (curl tests)
 * pass through untouched. Envelope meta is preserved at the top level so
 * handlers that log requestId keep working.
 */
export async function readBody<T>(req: NextRequest): Promise<T | null> {
  const raw = await readJson<Record<string, unknown>>(req)
  if (!raw || typeof raw !== "object") return raw as T | null
  const payload = (raw as { payload?: unknown }).payload
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return { requestId: raw.requestId, expectedRevision: raw.expectedRevision, ...(payload as object) } as T
  }
  return raw as T
}

export async function audit(entry: {
  competitionId?: string | null
  actorUserId?: string | null
  action: string
  entity?: string
  detail?: Record<string, unknown>
  ok?: boolean
}) {
  try {
    await db.auditLog.create({
      data: {
        competitionId: entry.competitionId ?? null,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entity: entry.entity ?? null,
        detail: JSON.stringify(entry.detail ?? {}),
        ok: entry.ok ?? true,
      },
    })
  } catch {
    // audit must never break the request path
  }
}
