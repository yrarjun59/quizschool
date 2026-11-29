// ---------------------------------------------------------------------------
// tests/realtime/poll-sync.test.ts — Phase E minimal sync test.
//
// One admin + 2 HTTP "participant" clients + 1 "projector" (plain fetch, no
// cookies) against the running dev server on http://localhost:3000:
//   * a Normal round's active question surfaces on the participant poll
//     endpoint within ≤ 2 poll cycles (1s poll, ≤ 6s)
//   * the scoreboard propagates to participants after a verdict
//   * a participant that "disconnects" (skips 2 polls) and reconnects sees
//     the current state without loss
//   * the projector endpoint (unauthenticated) reflects question + scores
//
// Cleanup: the QA-SYNC-* event is deleted and the admin seat released.
// ---------------------------------------------------------------------------
import { describe, test, expect, afterAll } from "bun:test"
import {
  Jar,
  call,
  publicGet,
  nrid,
  sleep,
  pollUntil,
  Recorder,
  loginAdmin,
  logoutAdmin,
  cleanupEvent,
  anyQaEvents,
  mkEventCode,
} from "../helpers"

const rec = new Recorder()
const j = (v: unknown) => JSON.stringify(v)

const admin = new Jar()
const eventCode = mkEventCode("QA-SYNC")
let eventId = ""
let normalModuleId = ""
let quickModuleId = ""

const schoolJars: { code: string; jar: Jar; schoolId: string }[] = []
const codeBySchoolCode = new Map<string, string>()

const RULES = {
  directSeconds: 30, // long enough that nothing times out during the test
  minimumTimerSeconds: 10,
  passSeconds: 15,
  normalCorrect: 10,
  incorrectPenalty: 2,
  passAwardModel: "fixed_half",
  quickTotalSec: 60,
  quickQuestions: 5,
  quickCorrect: 10,
  quickWrong: 0,
  passTriggers: ["host_pass", "timeout"],
}

const launch = (op: string, extra: Record<string, unknown> = {}) =>
  call(admin, "POST", `/api/competitions/${eventId}/launch`, {
    requestId: nrid(op),
    payload: { op, ...extra },
  })

const normalCmd = (command: string, extra: Record<string, unknown> = {}) =>
  call(admin, "POST", `/api/competitions/${eventId}/normal`, {
    requestId: nrid(command),
    payload: { command, ...extra },
  })

const command = (payload: Record<string, unknown>, jar: Jar = admin) =>
  call(jar, "POST", `/api/competitions/${eventId}/commands`, {
    requestId: nrid(String(payload.command)),
    payload,
  })

const totalsOf = (snap: any) =>
  Object.fromEntries((snap?.scoreboard ?? []).map((s: any) => [s.code, s.total]))

// ============================================================ setup
describe("poll-sync: setup", () => {
  test(
    "admin login + event + banks + rules + approvals",
    async () => {
      const login = await loginAdmin(admin)
      rec.expect("s1 admin login", login.status === 200, `status=${login.status}`)

      const create = await call(admin, "POST", "/api/competitions", {
        code: eventCode,
        name: `QA Sync Event ${eventCode}`,
      })
      eventId = create.json?.data?.id ?? ""
      rec.expect("s2 event created", create.status === 200 && !!eventId, `status=${create.status}`)

      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      normalModuleId = lg.json?.modules?.normal?.id ?? ""
      quickModuleId = lg.json?.modules?.quick?.id ?? ""

      const imp = await call(admin, "POST", `/api/competitions/${eventId}/schools`, {
        op: "importSchools",
        names: ["QA Sync Amber School", "QA Sync Cobalt School"],
      })
      rec.expect("s3 roster of 2 imported", imp.status === 200 && imp.json?.data?.imported === 2, `data=${j(imp.json?.data)}`)

      const gen = await call(admin, "POST", `/api/competitions/${eventId}/schools`, {
        op: "generateSchoolCodes",
      })
      rec.expect("s4 bound codes generated", gen.status === 200 && gen.json?.data?.generated === 2, `data=${j(gen.json?.data)}`)
      const sheet = await call(admin, "GET", `/api/competitions/${eventId}/codes`)
      for (const c of sheet.json?.codes ?? []) if (c.schoolCode) codeBySchoolCode.set(c.schoolCode, c.code)

      let n = 0
      for (let i = 1; i <= 12; i++) {
        const r = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
          op: "createQuestion",
          question: {
            moduleId: normalModuleId, roundId: null, type: "NORMAL", format: "text",
            prompt: `QA sync normal Q${i}?`, answer: `${i}`, points: 10,
          },
        })
        if (r.status === 200) n++
      }
      rec.expect("s5 12 normal questions", n === 12, `created=${n}/12`)

      let k = 0
      for (let i = 1; i <= 12; i++) {
        const r = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
          op: "createQuestion",
          question: {
            moduleId: quickModuleId, type: "QUICK", format: "text",
            prompt: `QA sync rapid Q${i}?`,
            options: ["Alpha", "Beta", "Gamma", "Delta"], correctIndex: i % 4,
          },
        })
        if (r.status === 200) k++
      }
      rec.expect("s6 12 rapid questions", k === 12, `created=${k}/12`)

      const pubN = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
        op: "publishAllQuestions", moduleId: normalModuleId,
      })
      const pubQ = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
        op: "publishAllQuestions", moduleId: quickModuleId,
      })
      rec.expect("s7 banks published 12/12",
        pubN.json?.data?.published === 12 && pubQ.json?.data?.published === 12,
        `normal=${j(pubN.json?.data)} quick=${j(pubQ.json?.data)}`)

      // BUG-14: rounds mode requires every enabled round to own its
      // questions; configure this fixture explicitly instead of relying on
      // the removed shared-pool fallback.
      const authoring = (await call(admin, "GET", `/api/competitions/${eventId}/authoring`)).json
      const normalQuestions = (authoring?.questions ?? []).filter(
        (q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published"
      )
      const enabledRounds = (authoring?.rounds ?? []).filter((r: any) => r.enabled)
      const mainRound = enabledRounds[0]
      rec.expect("s7a Normal round exists", !!mainRound, `rounds=${enabledRounds.length}`)
      for (const q of normalQuestions) {
        const assigned = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
          op: "assignQuestionRound", questionId: q.id, roundId: mainRound?.id,
        })
        rec.expect(`s7a assign ${q.id}`, assigned.status === 200, `status=${assigned.status}`)
      }
      for (const round of enabledRounds.slice(1)) {
        const disabled = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
          op: "updateRound", roundId: round.id, patch: { enabled: false },
        })
        rec.expect(`s7a disable ${round.id}`, disabled.status === 200, `status=${disabled.status}`)
      }

      const write = await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, {
        op: "writeValues", patch: RULES,
      })
      rec.expect("s8 rules complete", write.status === 200 && (write.json?.missingFields ?? []).length === 0,
        `missing=${j(write.json?.missingFields)}`)
      const tr = await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, {
        op: "transition", to: "approved",
      })
      rec.expect("s9 rules approved", tr.status === 200 && tr.json?.status === "approved", `status=${tr.json?.status}`)

      const appr = await command({
        command: "competition.setApprovals",
        approvals: { normalEngine: true, quickEngine: true, rules: true, schoolsRegistered: true },
        force: true, // approvals happen before the schools redeem their codes
      })
      rec.expect("s10 approvals granted", appr.status === 200, `status=${appr.status} ${j(appr.json?.error ?? "")}`)
    },
    180000
  )

  test(
    "join both schools code-only, ready, launch, open the first turn",
    async () => {
      // codes only resolve for JOINABLE lifecycles — prepare + open the
      // lobby FIRST (approvals were force-granted in s10), then redeem.
      const prep = await launch("prepareEvent")
      rec.expect("s11a prepared", prep.status === 200 && prep.json?.data?.lifecycle === "prepared", ``)
      const lobby = await launch("openLobby")
      rec.expect("s11b lobby open (codes redeemable)", lobby.status === 200 && lobby.json?.data?.lifecycle === "lobby", ``)

      for (const sc of ["S-001", "S-002"]) {
        const jar = new Jar()
        const r = await call(jar, "POST", "/api/join", { code: codeBySchoolCode.get(sc) })
        const d = r.json?.data
        rec.expect(`s11 ${sc} joined via code only`,
          r.status === 200 && d?.role === "SCHOOL" && d?.competition?.code === eventCode,
          `status=${r.status}`)
        if (r.status === 200) schoolJars.push({ code: sc, jar, schoolId: d.schoolId })
      }

      let ready = 0
      for (const s of schoolJars) {
        const r = await command({ command: "participant.setReady", ready: true }, s.jar)
        if (r.status === 200) ready++
      }
      rec.expect("s12 both ready", ready === 2, `ready=${ready}/2`)

      const start = await launch("startCompetition")
      rec.expect("s15 running", start.status === 200 && start.json?.data?.lifecycle === "running", ``)
      const sr = await launch("startRound", { moduleType: "NORMAL" })
      rec.expect("s16 normal module active", sr.status === 200 && sr.json?.data?.moduleState === "active", ``)
      const nsr = await normalCmd("normal.startRound", { roundId: null })
      rec.expect("s17 round pointer set", nsr.status === 200 && !!nsr.json?.data?.currentRoundId, ``)

      const open = await normalCmd("normal.openTurn")
      const owner = schoolJars.find((s) => s.schoolId === open.json?.data?.ownerSchoolId)?.code
      rec.expect("s18 turn 1 open for S-001", open.status === 200 && owner === "S-001", `owner=${owner}`)
    },
    90000
  )
})

// ============================================================ sync behavior
describe("poll-sync: participant/projector synchronization", () => {
  test(
    "active question reaches the participant poll within ≤ 2 poll cycles",
    async () => {
      const p1 = schoolJars[0]
      // start polling BEFORE publish so the transition itself is measured
      const pollP = pollUntil(
        async () => {
          const snap = await call(p1.jar, "GET", `/api/competitions/${eventId}/normal`)
          return snap.json?.questionPublic?.prompt ?? null
        },
        { intervalMs: 1000, maxCycles: 6, label: "questionPublic appears for participant" }
      )
      await sleep(300) // first (empty) poll lands while the turn is still SELECTED
      const pub = await normalCmd("normal.publish")
      rec.expect("p1 publish ok", pub.status === 200 && !!pub.json?.data?.deadline, `status=${pub.status}`)

      const { cycles, value } = await pollP
      rec.expect("p2 participant sees the question within ≤ 2 cycles (≤ 6s)",
        cycles <= 2 && typeof value === "string" && value.length > 0,
        `cycles=${cycles} prompt="${String(value).slice(0, 40)}"`)

      const snap = await call(p1.jar, "GET", `/api/competitions/${eventId}/normal`)
      rec.expect("p3 school viewer never sees the private answer",
        snap.json?.questionPrivate === null && snap.json?.viewer?.isStaffView === false,
        `questionPrivate=${j(snap.json?.questionPrivate)} isStaffView=${snap.json?.viewer?.isStaffView}`)
    },
    30000
  )

  test(
    "projector (plain fetch, no session) reflects question + scores",
    async () => {
      const proj = await publicGet(`/api/competitions/${eventId}/normal`)
      const prompt = proj.json?.questionPublic?.prompt
      const board = proj.json?.scoreboard ?? []
      rec.expect("p4 projector sees the live question", !!prompt, `prompt="${String(prompt).slice(0, 40)}"`)
      rec.expect("p5 projector sees the scoreboard (2 schools)",
        proj.status === 200 && board.length === 2 && board.every((s: any) => typeof s.total === "number"),
        `board=${j(board.map((s: any) => `${s.code}:${s.total}`))}`)
      rec.expect("p6 projector gets no private answer", proj.json?.questionPrivate === undefined || proj.json?.questionPrivate === null,
        `questionPrivate=${j(proj.json?.questionPrivate)}`)
    },
    20000
  )

  test(
    "scoreboard propagates to participants after a verdict (≤ 2 cycles)",
    async () => {
      const p2 = schoolJars[1]
      const v = await normalCmd("normal.verdict", { verdict: "incorrect" })
      rec.expect("p7 verdict incorrect accepted", v.status === 200, `status=${v.status}`)

      const { cycles, value } = await pollUntil(
        async () => {
          const snap = await call(p2.jar, "GET", `/api/competitions/${eventId}/normal`)
          return totalsOf(snap.json)["S-001"] === -2 ? snap.json : null
        },
        { intervalMs: 1000, maxCycles: 6, label: "scoreboard shows S-001 at -2" }
      )
      rec.expect("p8 S-001 −2 visible to the other participant within ≤ 2 cycles",
        cycles <= 2 && totalsOf(value)["S-001"] === -2,
        `cycles=${cycles} totals=${j(totalsOf(value))}`)
      await normalCmd("normal.reveal")
    },
    30000
  )

  test(
    "participant disconnect (2 skipped polls) → reconnect sees current state without loss",
    async () => {
      const p1 = schoolJars[0]
      const open = await normalCmd("normal.openTurn")
      const owner = schoolJars.find((s) => s.schoolId === open.json?.data?.ownerSchoolId)?.code
      rec.expect("p9 turn 2 open for S-002 (rotation)", owner === "S-002", `owner=${owner}`)
      await normalCmd("normal.publish")

      // participant 1 goes quiet for 2 poll cycles…
      await sleep(2000)

      const snap = await call(p1.jar, "GET", `/api/competitions/${eventId}/normal`)
      const totals = totalsOf(snap.json)
      rec.expect("p10 reconnect sees the CURRENT question (turn 2, no loss)",
        !!snap.json?.questionPublic?.prompt && snap.json?.turn?.state === "ANSWERING",
        `prompt="${String(snap.json?.questionPublic?.prompt).slice(0, 36)}" turn=${snap.json?.turn?.state}`)
      rec.expect("p11 reconnect sees the persisted scoreboard",
        totals["S-001"] === -2 && totals["S-002"] === 0, `totals=${j(totals)}`)

      // answer + verify the projector picks the new score up too
      const v = await normalCmd("normal.verdict", { verdict: "correct" })
      rec.expect("p12 verdict correct accepted", v.status === 200, `status=${v.status}`)
      const { value } = await pollUntil(
        async () => {
          const proj = await publicGet(`/api/competitions/${eventId}/normal`)
          return totalsOf(proj.json)["S-002"] === 10 ? proj.json : null
        },
        { intervalMs: 1000, maxCycles: 6, label: "projector shows S-002 +10" }
      )
      rec.expect("p13 projector reflects the answered score",
        totalsOf(value)["S-002"] === 10 && totalsOf(value)["S-001"] === -2, `totals=${j(totalsOf(value))}`)
      await normalCmd("normal.reveal")
    },
    45000
  )

  test(
    "participant heartbeats surface as live connections on the host health poll",
    async () => {
      for (const s of schoolJars) {
        const r = await command({ command: "participant.heartbeat" }, s.jar)
        rec.expect(`p14 heartbeat ${s.code}`, r.status === 200, `status=${r.status}`)
      }
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      rec.expect("p15 host health shows both schools connected",
        lg.json?.health?.connected === 2, `health=${j(lg.json?.health)}`)
    },
    30000
  )
})

// ============================================================ teardown
describe("poll-sync: teardown", () => {
  test(
    "end + delete the QA-SYNC event",
    async () => {
      const end = await launch("endCompetition")
      rec.expect("x1 event finished", end.status === 200 && end.json?.data?.lifecycle === "finished",
        `status=${end.status}`)
      const del = await call(admin, "DELETE", "/api/competitions", { id: eventId })
      rec.expect("x2 event deleted", del.status === 200, `status=${del.status} ${j(del.json?.error ?? "")}`)
      if (del.status === 200) eventId = ""
    },
    45000
  )
})

afterAll(async () => {
  if (eventId) {
    await cleanupEvent(admin, eventId)
    eventId = ""
  }
  const leftovers = await anyQaEvents(admin).catch(() => [])
  rec.check("final: no QA-* events remain", leftovers.length === 0, `leftovers=${j(leftovers)}`)
  const out = await logoutAdmin(admin)
  rec.check("final: admin seat released (logout 200)", out.status === 200, `status=${out.status} ${j(out.json?.error ?? "")}`)
  rec.summary("REALTIME poll-sync")
}, 120000)
