// ---------------------------------------------------------------------------
// tests/unit/poll-rhythm.test.ts — PURE unit tests for the poll scheduler.
//
// Regression coverage for BUG-08 (QA 2026-11-28): a stale signed-out tab
// kept polling authenticated endpoints at full cadence forever (endless
// `GET /api/competitions 401` in the dev log). The cadence decision was
// extracted from usePolling into src/lib/client/poll-rhythm.ts so it can
// be asserted deterministically — no DOM, no React, no server needed.
//
// Checks:
//   u1  healthy + visible tab → active interval (+0–20% jitter)
//   u2  healthy + hidden tab  → idle interval (thundering-herd guard kept)
//   u3  HTTP 401 (session gone) → hard ~30s backoff even at play cadence
//   u4  HTTP 401 while hidden  → backoff dominates the idle interval
//   u5  non-401 errors (network blip, 409, 5xx) keep the normal rhythm
//   u6  isAuthLost classifies exactly 401 ApiCallError
// ---------------------------------------------------------------------------
import { describe, test, afterAll } from "bun:test"
import { ApiCallError } from "../../src/lib/client/api"
import {
  AUTH_LOST_BACKOFF_MS,
  isAuthLost,
  nextPollDelay,
} from "../../src/lib/client/poll-rhythm"
import { Recorder } from "../helpers"

const rec = new Recorder()
const j = (v: unknown) => JSON.stringify(v)

const authLost = new ApiCallError(
  { error: { code: "UNAUTHENTICATED", message: "Sign in first." } },
  401
)
const networkBlip = new ApiCallError(
  { error: { code: "NETWORK", message: "Network error." } },
  0
)
const staleConflict = new ApiCallError(
  { error: { code: "STALE_QUESTION", message: "That question is closed." } },
  409
)
const forbidden = new ApiCallError(
  { error: { code: "FORBIDDEN_ROLE", message: "Not allowed." } },
  403
)

/** sample the delay `n` times; return the observed [min, max] */
function sample(
  lastError: unknown,
  hidden: boolean,
  intervalMs: number,
  idleIntervalMs: number,
  n = 60
): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < n; i++) {
    const d = nextPollDelay({ lastError, hidden, intervalMs, idleIntervalMs })
    lo = Math.min(lo, d)
    hi = Math.max(hi, d)
  }
  return [lo, hi]
}

describe("poll-rhythm: cadence rules", () => {
  test("u1 healthy visible tab → active interval + ≤20% jitter", () => {
    const [lo, hi] = sample(null, false, 2000, 8000)
    rec.expect("u1 delay within [2000, 2400]",
      lo >= 2000 && hi <= 2400 && lo < hi,
      `observed=[${lo}, ${hi}]`)
  })

  test("u2 healthy hidden tab → idle interval + jitter", () => {
    const [lo, hi] = sample(null, true, 2000, 8000)
    rec.expect("u2 delay within [8000, 9600]",
      lo >= 8000 && hi <= 9600,
      `observed=[${lo}, ${hi}]`)
  })

  test("u3 HTTP 401 → ~30s backoff even at 1s play cadence", () => {
    const [lo, hi] = sample(authLost, false, 1000, 8000)
    rec.expect(`u3 delay within [${AUTH_LOST_BACKOFF_MS}, ${AUTH_LOST_BACKOFF_MS * 1.2}]`,
      lo >= AUTH_LOST_BACKOFF_MS && hi <= AUTH_LOST_BACKOFF_MS * 1.2,
      `observed=[${lo}, ${hi}]`)
  })

  test("u4 HTTP 401 while hidden → backoff dominates idle interval", () => {
    const [lo, hi] = sample(authLost, true, 1000, 8000)
    rec.expect("u4 delay still in the 30s backoff band",
      lo >= AUTH_LOST_BACKOFF_MS && hi <= AUTH_LOST_BACKOFF_MS * 1.2,
      `observed=[${lo}, ${hi}]`)
  })

  test("u5 non-401 errors keep the normal rhythm (no false backoff)", () => {
    for (const [name, err] of [
      ["network blip (status 0)", networkBlip],
      ["stale conflict (409)", staleConflict],
      ["forbidden (403)", forbidden],
      ["plain Error", new Error("boom")],
    ] as const) {
      const [lo, hi] = sample(err, false, 2000, 8000)
      rec.expect(`u5 ${name} → delay within [2000, 2400]`,
        lo >= 2000 && hi <= 2400,
        `observed=[${lo}, ${hi}]`)
    }
  })

  test("u6 isAuthLost classifies exactly 401 ApiCallError", () => {
    rec.expect("u6 classification",
      isAuthLost(authLost) === true &&
      isAuthLost(networkBlip) === false &&
      isAuthLost(staleConflict) === false &&
      isAuthLost(forbidden) === false &&
      isAuthLost(new Error("401-ish")) === false &&
      isAuthLost(null) === false &&
      isAuthLost(undefined) === false,
      `authLost=${j(isAuthLost(authLost))} plain=${j(isAuthLost(new Error("x")))}`)
  })
})

afterAll(() => {
  rec.summary("UNIT poll-rhythm")
})
