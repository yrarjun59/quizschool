import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto"

export const SESSION_COOKIE = "qs_session"
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12h event-day session

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex")
  const hash = scryptSync(password, salt, 64).toString("hex")
  return `${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, hash] = stored.split("$")
    if (!salt || !hash) return false
    const candidate = scryptSync(password, salt, 64)
    const expected = Buffer.from(hash, "hex")
    if (candidate.length !== expected.length) return false
    return timingSafeEqual(candidate, expected)
  } catch {
    return false
  }
}

export function newSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url")
  return { token, tokenHash: sha256(token) }
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex")
}

export function newPairSecret(): string {
  // 8-char readable one-time pairing code, e.g. 7KD2-QM4T
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
  const pick = (n: number) =>
    Array.from(randomBytes(n))
      .map((b) => alphabet[b % alphabet.length])
      .join("")
  return `${pick(4)}-${pick(4)}`
}
