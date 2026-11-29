// ---------------------------------------------------------------------------
// src/lib/client/poll-rhythm.ts — scheduling decision for usePolling.
//
// Extracted as a pure function so the cadence rules are unit-testable
// (tests/unit/poll-rhythm.test.ts) without a DOM/React environment.
//
// Rules:
//   * healthy + visible tab → intervalMs (+0–20% jitter)
//   * healthy + hidden tab  → idleIntervalMs (+ jitter)  [thundering-herd guard]
//   * auth lost (HTTP 401)  → hard backoff (AUTH_LOST_BACKOFF_MS + jitter),
//     regardless of cadence. A 401 means the session cookie is gone:
//     retrying an authenticated endpoint at play cadence (1–10s) from a
//     stale tab is pure traffic (QA 2026-11-28 BUG-08: endless
//     `GET /api/competitions 401` from signed-out tabs). Any later success
//     (re-auth in this tab) restores the normal rhythm on the next tick.
//   * any other error (network blip, 5xx, 409…) → normal cadence; the
//     disconnected pill / error states remain the user-facing signal.
// ---------------------------------------------------------------------------

import { ApiCallError } from "./api"

export const AUTH_LOST_BACKOFF_MS = 30_000

/** True when the poll error is an authentication failure (HTTP 401). */
export function isAuthLost(e: unknown): boolean {
  return e instanceof ApiCallError && e.status === 401
}

/** Milliseconds until the next poll tick. Pure; random jitter only. */
export function nextPollDelay(args: {
  lastError: unknown
  hidden: boolean
  intervalMs: number
  idleIntervalMs: number
}): number {
  const { lastError, hidden, intervalMs, idleIntervalMs } = args
  const base = isAuthLost(lastError)
    ? AUTH_LOST_BACKOFF_MS
    : hidden
      ? idleIntervalMs
      : intervalMs
  return base + Math.random() * base * 0.2
}
