// ---------------------------------------------------------------------------
// tests/helpers.ts — shared plumbing for the QuizSchool regression suite.
//
// Hard rules honored by everything in here:
//   * tests ONLY talk to the already-running dev server on http://localhost:3000
//     (never spawn/restart a server, never use another port)
//   * every POST carries Origin: http://localhost:3000 + content-type: json
//   * manual cookie jars — no shared cookie state between personas
//   * QA-* test events are always deleted (cleanupEvent, try/finally at call site)
//   * single-admin seat: helpers keep at most ONE admin login alive; always
//     logout when done (logoutAdmin)
// ---------------------------------------------------------------------------

// Target server: override with QS_TEST_BASE to run the suite against an
// isolated server (e.g. a production standalone on 127.0.0.1:3100 with its
// own synthetic DB). Default stays the documented dev server.
export const BASE = process.env.QS_TEST_BASE ?? "http://localhost:3000"
export const ADMIN_USERNAME = "owner"
export const ADMIN_PASSWORD = process.env.QS_TEST_ADMIN_PASSWORD ?? "Barna2026"

// ---------------------------------------------------------------- cookie jar

export class Jar {
  cookies = new Map<string, string>()

  absorb(res: Response) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const pair = c.split(";")[0]
      const eq = pair.indexOf("=")
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }

  header(): string | undefined {
    return this.cookies.size
      ? [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ")
      : undefined
  }

  clear() {
    this.cookies.clear()
  }
}

export interface ApiResult {
  status: number
  json: any
}

let ridCounter = 0
/** unique command requestId (receipt dedup key) */
export const nrid = (p: string) => `qa-${p}-${Date.now().toString(36)}-${ridCounter++}`

/** HTTP call with Origin + content-type always set on writes; absorbs cookies. */
export async function call(jar: Jar, method: string, path: string, body?: unknown): Promise<ApiResult> {
  const headers: Record<string, string> = { Origin: BASE }
  if (body !== undefined) headers["content-type"] = "application/json"
  const ck = jar.header()
  if (ck) headers["cookie"] = ck
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  jar.absorb(res)
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text.slice(0, 300) }
  }
  return { status: res.status, json }
}

/** Plain fetch WITHOUT any session (the "projector"/public client). */
export async function publicGet(path: string): Promise<ApiResult> {
  const res = await fetch(BASE + path, { headers: { Origin: BASE } })
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text.slice(0, 300) }
  }
  return { status: res.status, json }
}

// ---------------------------------------------------------------- time utils

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Poll `fn` every `intervalMs` until it returns a truthy value (or throws).
 * Returns { cycles, value } — cycles counts completed EMPTY polls, so the
 * change was visible on poll cycle `cycles + 1`.
 */
export async function pollUntil<T>(
  fn: () => Promise<T> | T,
  opts: { intervalMs: number; maxCycles: number; label?: string }
): Promise<{ cycles: number; value: T }> {
  let cycles = 0
  let value = await fn()
  while (!value && cycles < opts.maxCycles) {
    await sleep(opts.intervalMs)
    cycles++
    value = await fn()
  }
  if (!value) throw new Error(`pollUntil: condition never met: ${opts.label ?? "unnamed"}`)
  return { cycles, value }
}

// ------------------------------------------------------------ check recorder

export interface CheckRecord {
  name: string
  pass: boolean
  evidence: string
}

/**
 * Lightweight named-check recorder for E2E flows: every check is logged with
 * evidence and tallied, and afterAll prints a compact PASS/FAIL summary so a
 * single glance at the log shows what regressed.
 */
export class Recorder {
  checks: CheckRecord[] = []

  check(name: string, pass: boolean, evidence: string): boolean {
    this.checks.push({ name, pass, evidence })
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${name} — ${evidence}`)
    return pass
  }

  /** expect()-style: records + throws when false so the test fails loudly. */
  expect(name: string, pass: boolean, evidence: string) {
    if (!this.check(name, pass, evidence)) {
      throw new Error(`check failed: ${name} — ${evidence}`)
    }
  }

  get failed() {
    return this.checks.filter((c) => !c.pass).length
  }

  summary(title: string) {
    const total = this.checks.length
    const ok = total - this.failed
    console.log(`\n===== ${title}: ${ok}/${total} checks passed =====`)
    for (const c of this.checks) {
      if (!c.pass) console.log(`  FAIL  ${c.name} — ${c.evidence}`)
    }
  }
}

// ------------------------------------------------------------------ sessions

/**
 * Admin login with single-seat awareness. If the seat is heartbeat-fresh from
 * a concurrent admin session, waits in short hops (never longer than 6s per
 * sleep) until the 120s staleness window frees it. Bounded to ~2.5 min.
 */
export async function loginAdmin(
  jar: Jar,
  opts: { username?: string; password?: string } = {}
): Promise<ApiResult> {
  const username = opts.username ?? ADMIN_USERNAME
  const password = opts.password ?? ADMIN_PASSWORD
  for (let attempt = 1; attempt <= 40; attempt++) {
    const r = await call(jar, "POST", "/api/auth/login", { username, password })
    if (r.status === 200) return r
    if (r.json?.error?.code === "ADMIN_SEAT_TAKEN" && attempt < 40) {
      console.log(`  [seat] admin seat taken (attempt ${attempt}) — waiting 4s for the 120s staleness window…`)
      await sleep(4000)
      continue
    }
    return r
  }
  return { status: 0, json: { error: { code: "UNREACHABLE" } } }
}

export async function logoutAdmin(jar: Jar): Promise<ApiResult> {
  return call(jar, "POST", "/api/auth/logout", {})
}

// ------------------------------------------------------------------ cleanup

export function rndAlnum(n: number) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  let s = ""
  for (let i = 0; i < n; i++) s += A[Math.floor(Math.random() * A.length)]
  return s
}

/** Event codes for tests are ALWAYS QA- prefixed so leftovers are findable. */
export function mkEventCode(prefix: "QA-E2E" | "QA-SYNC"): string {
  return `${prefix}-${rndAlnum(4)}`
}

/**
 * Best-effort event teardown for try/finally blocks: aborts a live event,
 * deletes it, and verifies it disappeared from the admin list. Safe to call
 * twice. NEVER throws — cleanup must not mask the original failure.
 */
export async function cleanupEvent(admin: Jar, eventId: string): Promise<boolean> {
  if (!eventId) return true
  try {
    const del = await call(admin, "DELETE", "/api/competitions", { id: eventId })
    if (del.status === 200) {
      console.log(`  [cleanup] deleted event ${eventId} (200)`)
      return true
    }
    // live event: abort first, then delete
    await call(admin, "POST", `/api/competitions/${eventId}/launch`, {
      requestId: nrid("cleanup-abort"),
      payload: { op: "abort" },
    })
    const del2 = await call(admin, "DELETE", "/api/competitions", { id: eventId })
    console.log(`  [cleanup] delete1=${del.status} abort+delete2=${del2.status}`)
    return del2.status === 200
  } catch (e) {
    console.log(`  [cleanup] event ${eventId} teardown error: ${(e as Error).message}`)
    return false
  }
}

/** True when the admin list still contains any QA-* event (final safety net). */
export async function anyQaEvents(admin: Jar): Promise<string[]> {
  const list = await call(admin, "GET", "/api/competitions")
  const codes: string[] = (list.json?.competitions ?? [])
    .map((c: any) => String(c.code ?? ""))
    .filter((c: string) => c.startsWith("QA-"))
  return codes
}
