// ---------------------------------------------------------------------------
// tests/integration/host-role-and-window.test.ts — the 2026-12-02 two-type
// role model + the admin-controlled join window.
//
//   * HOST is a platform account type the ADMIN creates — hosts create and
//     run events (implicit HOST membership on every event) but hold none of
//     the admin-only powers: site content/branding, account management,
//     health/audit, event deletion. Host logins also never hit the single
//     ADMIN seat lock.
//   * The login/join window NEVER ends on a timer: codes are issued with
//     expiresAt=null and redeemed desks carry accessExpiresAt=null until
//     the ADMIN ends the event (or explicitly extends the window).
//
// Runs strictly against the already-running server (QS_TEST_BASE or
// localhost:3000). One admin session; QA-E2E-* event and the QA host
// account are always cleaned up.
// ---------------------------------------------------------------------------
import { describe, test, expect, afterAll } from "bun:test"
import {
  Jar,
  call,
  publicGet,
  nrid,
  Recorder,
  loginAdmin,
  logoutAdmin,
  cleanupEvent,
  mkEventCode,
  rndAlnum,
} from "../helpers"

const rec = new Recorder()

const admin = new Jar()
const host = new Jar()
const school = new Jar()

const eventCode = mkEventCode("QA-E2E")
let eventId = ""
let hostUsername = ""
let hostPassword = ""
let issuedCode = ""

// ---------------------------------------------------------------- shared
const hostCommand = (command: string, extra: Record<string, unknown> = {}) =>
  call(host, "POST", `/api/competitions/${eventId}/commands`, {
    requestId: nrid(command),
    payload: { command, ...extra },
  })

afterAll(async () => {
  await cleanupEvent(admin, eventId)
  if (hostUsername) {
    // best-effort: remove the QA host account (event already deleted above)
    const list = await call(admin, "GET", "/api/users")
    const row = (list.json?.users ?? []).find((u: { username: string }) => u.username === hostUsername)
    if (row) {
      const del = await call(admin, "DELETE", "/api/users", { userId: row.id })
      console.log(`  [cleanup] host account ${hostUsername} delete=${del.status}`)
    }
  }
  await logoutAdmin(admin)
  await logoutAdmin(host)
  await logoutAdmin(school)
  rec.summary("host-role-and-window")
})

// ---------------------------------------------------------------- host accounts

describe("two-type role model: host + admin", () => {
  test("h1. admin creates a HOST account; host logs in while the admin seat is held", async () => {
    // long timeout: loginAdmin may wait out the 120s seat-staleness window
    const login = await loginAdmin(admin)
    expect(login.status).toBe(200)

    hostUsername = `qa-host-${rndAlnum(4).toLowerCase()}`
    const created = await call(admin, "POST", "/api/users", {
      username: hostUsername,
      displayName: "QA Host Account",
      platformRole: "HOST",
    })
    rec.expect("h1a admin creates a HOST account via POST /api/users", created.status === 200,
      `POST /api/users → ${created.status}`)
    expect(created.status).toBe(200)
    hostPassword = created.json?.data?.password
    expect(!!hostPassword).toBe(true)

    // the single ADMIN seat is HELD by `admin` right now — a host login
    // must still succeed (hosts do not sit in the admin seat)
    const hlogin = await call(host, "POST", "/api/auth/login", { username: hostUsername, password: hostPassword })
    rec.expect("h1b host signs in while the admin seat is held (no ADMIN_SEAT_TAKEN)",
      hlogin.status === 200 && hlogin.json?.user?.platformRole === "HOST",
      `host login → ${hlogin.status} role=${hlogin.json?.user?.platformRole}`)
    expect(hlogin.status).toBe(200)
  }, 240_000)

  test("h2. host creates and runs an event (implicit HOST on every event)", async () => {
    const created = await call(host, "POST", "/api/competitions", { name: "QA Host Run Event", code: eventCode })
    rec.expect("h2a host creates an event", created.status === 200, `POST /api/competitions → ${created.status}`)
    expect(created.status).toBe(200)
    eventId = created.json?.data?.id ?? created.json?.data?.competition?.id ?? ""
    expect(!!eventId).toBe(true)

    const list = await call(host, "GET", "/api/competitions")
    rec.expect("h2b host lists every event (co-managed programme)",
      list.status === 200 && (list.json?.competitions ?? []).some((c: { code: string }) => c.code === eventCode),
      `GET /api/competitions → ${list.status}`)

    const codes = await call(host, "POST", `/api/competitions/${eventId}/codes`, { op: "generate", count: 3 })
    rec.expect("h2c host generates codes (host-gated route, no membership row)",
      codes.status === 200, `codes generate → ${codes.status}`)
    issuedCode = codes.json?.data?.codes?.[0]?.code ?? ""

    const snap = await call(host, "GET", `/api/competitions/${eventId}`)
    rec.expect("h2d host reads the event snapshot with staff view",
      snap.status === 200 && snap.json?.viewer?.isStaffView === true,
      `snapshot → ${snap.status} isStaffView=${snap.json?.viewer?.isStaffView}`)
  })

  test("h3. host holds NO admin-only power", async () => {
    const sitePut = await call(host, "PUT", "/api/site", { adLine: { en: "hijack", ne: "" } })
    rec.expect("h3a host cannot edit site content/branding", sitePut.status === 403, `PUT /api/site → ${sitePut.status}`)
    const health = await publicGet("/api/admin/health")
    // (publicGet carries no cookies; redo with the host jar via call)
    const healthH = await call(host, "GET", "/api/admin/health")
    const auditH = await call(host, "GET", "/api/admin/audit")
    rec.expect("h3b host cannot read health/audit", healthH.status === 403 && auditH.status === 403,
      `health → ${healthH.status}, audit → ${auditH.status}`)

    const usersPost = await call(host, "POST", "/api/users", {
      username: "nope-host-made", displayName: "Nope", platformRole: "HOST",
    })
    rec.expect("h3c host cannot create accounts (admin creates hosts — that's it)",
      usersPost.status === 403, `POST /api/users → ${usersPost.status}`)

    const del = await call(host, "DELETE", "/api/competitions", { id: eventId })
    rec.expect("h3d host cannot delete events (destructive = admin-only)",
      del.status === 403, `DELETE /api/competitions → ${del.status}`)

    // approvals ARE part of running an event — hosts must be able to grant them
    const approvals = await hostCommand("competition.setApprovals", {
      approvals: { normalEngine: false, quickEngine: false, rules: false, schoolsRegistered: false },
    })
    rec.expect("h3e host CAN grant start-readiness approvals (part of running events)",
      approvals.status === 200, `setApprovals → ${approvals.status}`)
  })
})

// ---------------------------------------------------------------- join window

describe("join window: ends only when the admin ends it", () => {
  test("w1. codes carry NO automatic expiry (expiresAt=null)", async () => {
    const codes = await call(admin, "POST", `/api/competitions/${eventId}/codes`, { op: "generate", count: 5 })
    expect(codes.status).toBe(200)
    const expiresAt = codes.json?.data?.expiresAt
    rec.expect("w1a generated codes have expiresAt=null (no timer)", expiresAt === null || expiresAt === undefined,
      `expiresAt=${JSON.stringify(expiresAt)}`)

    // grab a readable code off the public sheet (issued SCHOOL codes only)
    const sheet = await publicGet(`/api/competitions/${eventId}/codes?public=1`)
    issuedCode = sheet.json?.codes?.[0]?.code ?? ""
    rec.expect("w1b the public code sheet shows the issued codes", !!issuedCode,
      `sheet → ${sheet.status}, first code present=${!!issuedCode}`)
    expect(!!issuedCode).toBe(true)
  })

  test("w2. redemption opens a window that never ends on a timer", async () => {
    const join = await call(school, "POST", "/api/join", { eventCode, code: issuedCode, schoolName: "QA Window School" })
    rec.expect("w2a code redeems while the event is in draft (no TTL gate)",
      join.status === 200, `POST /api/join → ${join.status} ${JSON.stringify(join.json?.error ?? "")}`)
    expect(join.status).toBe(200)
    rec.expect("w2b the redeemed desk has accessExpiresAt=null",
      join.json?.accessExpiresAt === null || join.json?.accessExpiresAt === undefined,
      `accessExpiresAt=${JSON.stringify(join.json?.accessExpiresAt)}`)

    const beat = await call(school, "POST", `/api/competitions/${eventId}/commands`, {
      requestId: nrid("participant.heartbeat"),
      payload: { command: "participant.heartbeat" },
    })
    rec.expect("w2c the desk keeps working (no ACCESS_EXPIRED, lease healthy)",
      beat.status === 200, `participant.heartbeat → ${beat.status}`)
    expect(beat.status).toBe(200)
  })

  test("w3. an explicit extension is still available (admin-controlled)", async () => {
    const ext = await call(admin, "POST", `/api/competitions/${eventId}/codes`, { op: "extend", minutes: 60 })
    rec.expect("w3a explicit extension sets a future window for every desk",
      ext.status === 200 && typeof ext.json?.data?.until === "string" && (ext.json?.data?.devices ?? 0) >= 1,
      `extend → ${ext.status} until=${ext.json?.data?.until} devices=${ext.json?.data?.devices}`)
  })

  test("w4. the admin ends the event — the window closes", async () => {
    // grab a second code, then the admin closes the event (draft → aborted
    // via the lifecycle command; the full running→endCompetition path with
    // desk retirement is covered by integrity-remediation.test.ts)
    const sheet = await publicGet(`/api/competitions/${eventId}/codes?public=1`)
    const lateCode = sheet.json?.codes?.[1]?.code ?? ""

    const end = await call(admin, "POST", `/api/competitions/${eventId}/commands`, {
      requestId: nrid("setLifecycle-aborted"),
      payload: { command: "competition.setLifecycle", to: "aborted" },
    })
    rec.expect("w4a the admin ends the event (lifecycle → aborted, unused codes expire)",
      end.status === 200, `setLifecycle → ${end.status} ${JSON.stringify(end.json?.error ?? "")}`)
    expect(end.status).toBe(200)

    const rejoin = await call(new Jar(), "POST", "/api/join", { eventCode, code: lateCode, schoolName: "Too Late School" })
    rec.expect("w4b after the admin ends the event, codes no longer redeem",
      rejoin.status !== 200, `late redemption → ${rejoin.status}`)
  })
})

// ---------------------------------------------------------------- site content fields

describe("site content: branding + ending screens (admin-only)", () => {
  test("s1. the admin edits header/footer logos and the thank-you line", async () => {
    const put = await call(admin, "PUT", "/api/site", {
      headerLogoUrl: "/brand/welcome-hero.png",
      footerLogoUrl: "https://sponsor.example.np/footer.png",
      thankYouLine: {
        en: "QA thank-you — see you at the next event!",
        ne: "क्यूए धन्यवाद — फेरि भेटौंला!",
      },
    })
    rec.expect("s1a PUT /api/site accepts the new branding fields", put.status === 200, `PUT → ${put.status}`)
    expect(put.status).toBe(200)

    const get = await publicGet("/api/site")
    const c = get.json?.content
    rec.expect("s1b the public read returns headerLogoUrl/footerLogoUrl/thankYouLine",
      get.status === 200 && c?.headerLogoUrl === "/brand/welcome-hero.png"
        && c?.footerLogoUrl === "https://sponsor.example.np/footer.png"
        && c?.thankYouLine?.en === "QA thank-you — see you at the next event!",
      `header=${c?.headerLogoUrl} footer=${c?.footerLogoUrl} thanks=${c?.thankYouLine?.en}`)
  })

  test("s2. logo URLs are validated (fail closed)", async () => {
    const bad = await call(admin, "PUT", "/api/site", { headerLogoUrl: "javascript:alert(1)" })
    rec.expect("s2a a javascript: URL is rejected", bad.status === 400, `PUT → ${bad.status}`)
    expect(bad.status).toBe(400)
  })

  test("s3. restore the defaults so the eval DB stays clean", async () => {
    const put = await call(admin, "PUT", "/api/site", {
      headerLogoUrl: "",
      footerLogoUrl: "",
      thankYouLine: {
        en: "This event has ended — thank you for being part of it.",
        ne: "कार्यक्रम सम्पन्न भयो — सहभागिताका लागि धन्यवाद।",
      },
    })
    expect(put.status).toBe(200)
  })
})
