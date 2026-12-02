// ---------------------------------------------------------------------------
// tests/integration/full-flow.test.ts — the PERMANENT end-to-end API regression
// for QuizSchool (QA Batches 2–3). Adapted from the proven tmp-scripts/
// qa2-retry.mts flow into bun:test.
//
// Runs strictly against the dev server at http://localhost:3000 (never spawns
// a server). ONE admin session at a time (single-admin seat lock); the admin
// is logged out in afterAll. The QA-E2E-* event is deleted in afterAll even
// on failure.
//
// Scoring rule values are chosen NEGATIVE on purpose (incorrectPenalty −2,
// timeoutPenalty −1, quickWrong −1): the engines must treat penalties as
// MAGNITUDES (Math.abs) — a wrong answer may never ADD points. Exact score
// arithmetic is asserted after every scoring step.
// ---------------------------------------------------------------------------
import { describe, test, expect, afterAll } from "bun:test"
import {
  BASE,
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
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
} from "../helpers"

const rec = new Recorder()
const j = (v: unknown) => JSON.stringify(v)

// ------------------------------------------------------------------ state
const admin = new Jar()
const secondAdmin = new Jar()
const schoolJars: { code: string; jar: Jar; schoolId: string }[] = []
const quickKeyByQuestion = new Map<string, number>() // questionId -> correctIndex
const codeBySchoolCode = new Map<string, string>() // S-001 -> plain code

const eventCode = mkEventCode("QA-E2E")
let eventId = ""
let normalModuleId = ""
let quickModuleId = ""
let categoryId = ""
let qaRoundId = ""
let walkInCode = ""

// rule values (NEGATIVE penalties on purpose — see header)
const RULES = {
  directSeconds: 5,
  minimumTimerSeconds: 3,
  passSeconds: 3,
  normalCorrect: 10,
  incorrectPenalty: -2,
  passAwardModel: "fixed_half",
  quickTotalSec: 10,
  quickQuestions: 5,
  quickCorrect: 10,
  quickWrong: -1,
  timeoutPenalty: -1,
  quickPass: 0,
  passTriggers: ["host_pass", "timeout"],
}

// ---------------------------------------------------------------- helpers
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

const quickCmd = (command: string, extra: Record<string, unknown> = {}, jar: Jar = admin) =>
  call(jar, "POST", `/api/competitions/${eventId}/quick`, {
    requestId: nrid(command),
    payload: { command, ...extra },
  })

const command = (payload: Record<string, unknown>, jar: Jar = admin) =>
  call(jar, "POST", `/api/competitions/${eventId}/commands`, {
    requestId: nrid(String(payload.command)),
    payload,
  })

const normalSnap = () => call(admin, "GET", `/api/competitions/${eventId}/normal`)
const scoreboardTotals = (snap: any) =>
  Object.fromEntries((snap?.scoreboard ?? []).map((s: any) => [s.code, s.total]))

async function authoring(op: string, body: Record<string, unknown>) {
  return call(admin, "POST", `/api/competitions/${eventId}/authoring`, { op, ...body })
}

// ============================================================ (a) auth
describe("full-flow: admin auth + single-admin seat lock", () => {
  test(
    "a. wrong password → 401 BAD_CREDENTIALS",
    async () => {
      const r = await call(new Jar(), "POST", "/api/auth/login", {
        username: "owner",
        password: "definitely-wrong",
      })
      rec.expect("a1 wrong password rejected", r.status === 401 && r.json?.error?.code === "BAD_CREDENTIALS",
        `status=${r.status} code=${r.json?.error?.code}`)
    },
    20000
  )

  test(
    "a. correct owner login → 200 + qs_session cookie",
    async () => {
      const r = await loginAdmin(admin)
      rec.expect("a2 owner login 200", r.status === 200, `status=${r.status} user=${j(r.json?.user)}`)
      rec.expect("a2 session cookie set", !!admin.header()?.includes("qs_session"), `cookie=${admin.header()?.slice(0, 24)}…`)
      expect(r.json?.user?.platformRole).toBe("OWNER")
    },
    240000
  )

  test(
    "b. second concurrent admin login → 409 ADMIN_SEAT_TAKEN",
    async () => {
      const r = await call(secondAdmin, "POST", "/api/auth/login", {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD,
      })
      rec.expect("b1 seat lock refuses the 2nd admin", r.status === 409 && r.json?.error?.code === "ADMIN_SEAT_TAKEN",
        `status=${r.status} code=${r.json?.error?.code}`)
    },
    20000
  )

  test(
    "b. after logout of the first, the second admin can sign in (then hands the seat back)",
    async () => {
      const out = await logoutAdmin(admin)
      rec.expect("b2 logout of first admin 200", out.status === 200, `status=${out.status}`)
      const second = await loginAdmin(secondAdmin)
      rec.expect("b3 second admin can now log in", second.status === 200, `status=${second.status}`)
      const out2 = await logoutAdmin(secondAdmin)
      rec.expect("b4 second admin logs out", out2.status === 200, `status=${out2.status}`)
      const again = await loginAdmin(admin)
      rec.expect("b5 main admin session re-established", again.status === 200, `status=${again.status}`)
    },
    240000
  )
})

// ============================================================ (c) event
describe("full-flow: event create / fetch / rename", () => {
  test(
    "c. create QA event → 200, listed with lifecycle draft",
    async () => {
      const create = await call(admin, "POST", "/api/competitions", {
        code: eventCode,
        name: `QA E2E Regression ${eventCode}`,
        nameNp: "QA ई२ई",
      })
      eventId = create.json?.data?.id ?? ""
      rec.expect("c1 event created", create.status === 200 && !!eventId,
        `status=${create.status} data=${j(create.json?.data)}`)
      const list = await call(admin, "GET", "/api/competitions")
      const mine = (list.json?.competitions ?? []).find((c: any) => c.code === eventCode)
      rec.expect("c2 event listed", !!mine, `lifecycle=${mine?.lifecycle}`)
      expect(mine?.lifecycle).toBe("draft")
    },
    30000
  )

  test(
    "c. rename event via PATCH → name updated",
    async () => {
      const newName = `QA E2E Renamed ${eventCode}`
      const patch = await call(admin, "PATCH", "/api/competitions", { id: eventId, name: newName })
      rec.expect("c3 rename 200", patch.status === 200, `status=${patch.status} ${j(patch.json?.error ?? "")}`)
      const detail = await call(admin, "GET", `/api/competitions/${eventId}`)
      rec.expect("c4 detail shows new name", detail.json?.competition?.name === newName,
        `name=${detail.json?.competition?.name}`)
    },
    30000
  )
})

// ============================================================ (d) schools
describe("full-flow: schools CRUD + bulk import", () => {
  test(
    "d. importSchools bulk roster of 4 (S-001…S-004)",
    async () => {
      const imp = await call(admin, "POST", `/api/competitions/${eventId}/schools`, {
        op: "importSchools",
        names: [
          "QA Blue Peak School",
          "QA Green Hill School",
          "QA Red Valley School",
          "QA Extra School",
        ],
      })
      rec.expect("d1 imported 4 schools", imp.status === 200 && imp.json?.data?.imported === 4,
        `status=${imp.status} data=${j(imp.json?.data)}`)
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      const codes = (lg.json?.schools ?? []).map((s: any) => s.code).sort()
      rec.expect("d2 roster S-001..S-004", j(codes) === j(["S-001", "S-002", "S-003", "S-004"]), `codes=${j(codes)}`)
    },
    30000
  )

  test(
    "d. school CRUD: rename (PUT), eligibility toggle (PATCH), delete extra (DELETE)",
    async () => {
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      const extra = (lg.json?.schools ?? []).find((s: any) => s.code === "S-004")
      rec.expect("d3 found S-004", !!extra, `schools=${j((lg.json?.schools ?? []).map((s: any) => s.code))}`)
      if (!extra) return

      const put = await call(admin, "PUT", `/api/competitions/${eventId}/schools`, {
        schoolId: extra.id,
        name: "QA Extra Renamed",
        location: "QA-town",
      })
      rec.expect("d4 rename school 200", put.status === 200, `status=${put.status} ${j(put.json?.error ?? "")}`)

      const off = await call(admin, "PATCH", `/api/competitions/${eventId}/schools`, {
        schoolId: extra.id,
        eligible: false,
      })
      rec.expect("d5 eligible=false 200", off.status === 200, `status=${off.status}`)
      const lg2 = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      const extra2 = (lg2.json?.schools ?? []).find((s: any) => s.code === "S-004")
      rec.expect("d6 S-004 now ineligible", extra2?.eligible === false, `eligible=${extra2?.eligible}`)

      const on = await call(admin, "PATCH", `/api/competitions/${eventId}/schools`, {
        schoolId: extra.id,
        eligible: true,
      })
      rec.expect("d7 eligible=true restored", on.status === 200, `status=${on.status}`)

      const del = await call(admin, "DELETE", `/api/competitions/${eventId}/schools`, { schoolId: extra.id })
      rec.expect("d8 DELETE extra school 200", del.status === 200, `status=${del.status} ${j(del.json?.error ?? "")}`)
      const lg3 = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      rec.expect("d9 roster back to 3", (lg3.json?.schools ?? []).length === 3,
        `schools=${j((lg3.json?.schools ?? []).map((s: any) => s.code))}`)
    },
    45000
  )
})

// ============================================== (e) categories/questions/rounds
describe("full-flow: authoring — categories, questions, rounds, assignment", () => {
  test(
    "e. create category + 12 pool + 2 category + 12 rapid questions + 1 throwaway",
    async () => {
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      normalModuleId = lg.json?.modules?.normal?.id ?? ""
      quickModuleId = lg.json?.modules?.quick?.id ?? ""
      rec.expect("e1 modules resolved", !!normalModuleId && !!quickModuleId,
        `normal=${normalModuleId?.slice(0, 8)}… quick=${quickModuleId?.slice(0, 8)}…`)

      const cat = await authoring("createCategory", { logicalId: "qa-science", name: "QA Science" })
      categoryId = cat.json?.data?.id ?? ""
      rec.expect("e2 category created", cat.status === 200 && !!categoryId, `status=${cat.status} data=${j(cat.json?.data)}`)

      let ok = 0
      for (let i = 1; i <= 12; i++) {
        const r = await authoring("createQuestion", {
          question: {
            moduleId: normalModuleId, roundId: null, type: "NORMAL", format: "text",
            prompt: `QA pool Q${i}: what is ${i} + 1?`, answer: `${i + 1}`, points: 10,
          },
        })
        if (r.status === 200) ok++
        else console.log(`    pool Q${i} -> ${r.status} ${j(r.json)}`)
      }
      rec.expect("e3 12 pool NORMAL questions", ok === 12, `created=${ok}/12`)

      let catOk = 0
      for (let i = 1; i <= 2; i++) {
        const r = await authoring("createQuestion", {
          question: {
            moduleId: normalModuleId, roundId: null, type: "NORMAL", format: "text",
            prompt: `QA science Q${i}: force equals?`, answer: "mass times acceleration",
            points: 10, categoryId,
          },
        })
        if (r.status === 200) catOk++
      }
      rec.expect("e4 2 category questions", catOk === 2, `created=${catOk}/2`)

      const throwaway = await authoring("createQuestion", {
        question: {
          moduleId: normalModuleId, roundId: null, type: "NORMAL", format: "text",
          prompt: "QA throwaway (will be deleted)", answer: "x", points: 1,
        },
      })
      const throwawayId = throwaway.json?.data?.id ?? ""
      rec.expect("e5 throwaway question created", throwaway.status === 200 && !!throwawayId, `status=${throwaway.status}`)

      const upd = await authoring("updateQuestion", {
        questionId: throwawayId,
        patch: { prompt: "QA throwaway (edited)" },
      })
      rec.expect("e6 updateQuestion bumps revision", upd.status === 200 && (upd.json?.data?.revision ?? 0) >= 1,
        `status=${upd.status} revision=${upd.json?.data?.revision}`)

      const del = await authoring("deleteQuestion", { questionId: throwawayId })
      rec.expect("e7 deleteQuestion removes it", del.status === 200 && !!del.json?.data?.deleted,
        `status=${del.status} data=${j(del.json?.data)}`)

      let quickOk = 0
      for (let i = 1; i <= 12; i++) {
        const r = await authoring("createQuestion", {
          question: {
            moduleId: quickModuleId, type: "QUICK", format: "text",
            prompt: `QA rapid Q${i}: pick the right option`,
            options: ["Alpha", "Beta", "Gamma", "Delta"], correctIndex: i % 4,
          },
        })
        if (r.status === 200) quickOk++
      }
      rec.expect("e8 12 QUICK questions with options+key", quickOk === 12, `created=${quickOk}/12`)
    },
    120000
  )

  test(
    "e. publishAllQuestions both modules (14 NORMAL, 12 QUICK)",
    async () => {
      const pubN = await authoring("publishAllQuestions", { moduleId: normalModuleId })
      const pubQ = await authoring("publishAllQuestions", { moduleId: quickModuleId })
      rec.expect("e9 publish NORMAL 14/0", pubN.status === 200 && pubN.json?.data?.published === 14 && pubN.json?.data?.skipped === 0,
        `data=${j(pubN.json?.data)}`)
      rec.expect("e10 publish QUICK 12/0", pubQ.status === 200 && pubQ.json?.data?.published === 12 && pubQ.json?.data?.skipped === 0,
        `data=${j(pubQ.json?.data)}`)

      const auth = await call(admin, "GET", `/api/competitions/${eventId}/authoring`)
      const qs = auth.json?.questions ?? []
      for (const q of qs) if (q.type === "QUICK") quickKeyByQuestion.set(q.id, q.correctIndex)
      const pool = qs.filter((q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published").length
      rec.expect("e11 authoring GET inventory",
        qs.length === 26 && pool === 14 && quickKeyByQuestion.size === 12,
        `total=${qs.length} pool=${pool} quick=${quickKeyByQuestion.size}`)
    },
    60000
  )

  test(
    "e. round CRUD + assign questions to round (drag-equivalent API)",
    async () => {
      const created = await authoring("createRound", {
        moduleId: normalModuleId,
        round: { title: "QA Assign Round", type: "direct", config: { questionCount: 2 } },
      })
      qaRoundId = created.json?.data?.id ?? ""
      rec.expect("e12 round created", created.status === 200 && !!qaRoundId, `status=${created.status} data=${j(created.json?.data)}`)

      const upd = await authoring("updateRound", {
        roundId: qaRoundId,
        patch: { title: "QA Assign Round (edited)", config: { desc: "QA assignment round" } },
      })
      rec.expect("e13 updateRound 200", upd.status === 200, `status=${upd.status}`)

      const auth1 = await call(admin, "GET", `/api/competitions/${eventId}/authoring`)
      const catQs = (auth1.json?.questions ?? []).filter((q: any) => q.categoryId === categoryId)
      rec.expect("e14 two category questions found", catQs.length === 2, `found=${catQs.length}`)
      for (const q of catQs) {
        const r = await authoring("assignQuestionRound", { questionId: q.id, roundId: qaRoundId })
        rec.expect(`e15 assign ${q.logicalId} -> round`, r.status === 200 && r.json?.data?.roundId === qaRoundId,
          `status=${r.status} data=${j(r.json?.data)}`)
      }

      const auth2 = await call(admin, "GET", `/api/competitions/${eventId}/authoring`)
      const round = (auth2.json?.rounds ?? []).find((r: any) => r.id === qaRoundId)
      const assignedNow = (auth2.json?.questions ?? []).filter((q: any) => q.roundId === qaRoundId).length
      const poolNow = (auth2.json?.questions ?? []).filter(
        (q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published"
      ).length
      rec.expect("e16 round shows 2 assigned + edited title",
        round?.questionCount === 2 && round?.title === "QA Assign Round (edited)",
        `round=${j(round)}`)
      rec.expect("e17 pool untouched (12 published)", assignedNow === 2 && poolNow === 12,
        `assigned=${assignedNow} pool=${poolNow}`)

      const delRound = await authoring("deleteRound", { roundId: qaRoundId })
      const auth3 = await call(admin, "GET", `/api/competitions/${eventId}/authoring`)
      const poolAfterDelete = (auth3.json?.questions ?? []).filter(
        (q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published"
      ).length
      const roundGone = !(auth3.json?.rounds ?? []).some((r: any) => r.id === qaRoundId)
      rec.expect("e18 deleteRound returns its questions to the pool",
        delRound.status === 200 && roundGone && poolAfterDelete === 14,
        `status=${delRound.status} roundGone=${roundGone} pool=${poolAfterDelete}`)
    },
    60000
  )
})

// ============================================================ (f) rules
describe("full-flow: rulebook draft → complete → approve", () => {
  test(
    "f. fresh ruleset seeded with the standard policy; writeValues overrides; approve",
    async () => {
      // UX 2026-11-29: new events seed the STANDARD_POLICY as the visible
      // draft (replaces the removed rule-pack presets card) — the engine
      // already ran on these exact defaults, so nothing changes at runtime.
      const before = await call(admin, "GET", `/api/competitions/${eventId}/ruleset`)
      rec.expect("f1 starts seeded with the standard policy (0 missing)",
        before.status === 200 && (before.json?.missingFields ?? []).length === 0 &&
          before.json?.values?.directSeconds === 30 && before.json?.values?.passAwardModel === "fixed_half" &&
          before.json?.values?.quickTotalSec === 120 && before.json?.values?.quickWrong === 0,
        `missing=${j(before.json?.missingFields)} values=${j(before.json?.values)}`)

      const write = await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, {
        op: "writeValues",
        patch: RULES,
      })
      rec.expect("f2 writeValues completes every field", write.status === 200 && (write.json?.missingFields ?? []).length === 0,
        `status=${write.status} missing=${j(write.json?.missingFields)}`)
      const eff = write.json?.effective ?? {}
      rec.expect("f3 negative penalties stored as configured",
        eff.incorrectPenalty === -2 && eff.timeoutPenalty === -1 && eff.quickWrong === -1,
        `incorrectPenalty=${eff.incorrectPenalty} timeoutPenalty=${eff.timeoutPenalty} quickWrong=${eff.quickWrong}`)

      const tr = await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, {
        op: "transition",
        to: "approved",
      })
      rec.expect("f4 ruleset approved", tr.status === 200 && tr.json?.status === "approved",
        `status=${tr.status} status=${tr.json?.status}`)
    },
    45000
  )
})

// ============================================================ (g) codes + join
// NOTE (flow order): since the BUG-09 fix (2026-11-29) codes resolve and
// redeem from DRAFT too — the host's natural journey (roster → codes →
// billboard) happens before prepare, and participants land in the waiting
// lobby. prepareEvent still requires the four approvals, so we force-accept
// them (roster check-in happens via codes), prepare and open the lobby
// before the main join flow. Step (h) then re-grants schoolsRegistered
// WITHOUT force once all schools are in.
describe("full-flow: access codes — generate, code-only join, duplicate, leave", () => {
  test(
    "g. generic pool code: generate → redeem (code alone) → duplicate 401 → leave",
    async () => {
      // generate BOTH code kinds while still draft — code generation is
      // blocked (REGISTRATION_CLOSED) once schoolsRegistered is approved
      const gen = await call(admin, "POST", `/api/competitions/${eventId}/codes`, {
        op: "generate",
        count: 1,
      })
      rec.expect("g1 generic code generated", gen.status === 200 && gen.json?.data?.generated === 1,
        `status=${gen.status} data=${j(gen.json?.data)}`)
      const sheet = await call(admin, "GET", `/api/competitions/${eventId}/codes`)
      const row = (sheet.json?.codes ?? []).find((c: any) => c.schoolCode === null && c.status === "issued")
      walkInCode = row?.code ?? ""
      rec.expect("g2 plain code visible on sheet", !!walkInCode, `code=${walkInCode}`)

      const genB = await call(admin, "POST", `/api/competitions/${eventId}/schools`, {
        op: "generateSchoolCodes",
      })
      rec.expect("g7 one bound code per school", genB.status === 200 && genB.json?.data?.generated === 3,
        `status=${genB.status} data=${j(genB.json?.data)}`)
      const codes = await call(admin, "GET", `/api/competitions/${eventId}/codes`)
      for (const c of codes.json?.codes ?? []) {
        if (c.schoolCode) codeBySchoolCode.set(c.schoolCode, c.code)
      }
      rec.expect("g8 3 bound codes noted", codeBySchoolCode.size === 3, `map=${j([...codeBySchoolCode.entries()])}`)

      // ---- BUG-09 regression: redeem a valid code while the event is
      // still a DRAFT (the host just generated codes on the billboard;
      // prepare hasn't happened). Must join, be single-use, and be able
      // to leave — without breaking the later main flow.
      const gen2 = await call(admin, "POST", `/api/competitions/${eventId}/codes`, {
        op: "generate",
        count: 1,
      })
      rec.expect("g8a second pool code generated at draft", gen2.status === 200 && gen2.json?.data?.generated === 1,
        `status=${gen2.status} data=${j(gen2.json?.data)}`)
      const sheet2 = await call(admin, "GET", `/api/competitions/${eventId}/codes`)
      const draftCode = (sheet2.json?.codes ?? []).find(
        (c: any) => c.schoolCode === null && c.status === "issued" && c.code !== walkInCode
      )?.code ?? ""

      // ---- public billboard read (?public=1, no session): issued codes
      // are served to the room while the event is PRE-START (DRAFT here);
      // rows carry ONLY code + school name — never hashes, statuses or
      // schoolCodes; anonymous read WITHOUT the flag stays locked.
      const pubSheet = await call(new Jar(), "GET", `/api/competitions/${eventId}/codes?public=1`)
      const pubCodes = pubSheet.json?.codes ?? []
      rec.expect("g8e public codes read serves issued codes at draft (no session)",
        pubSheet.status === 200
        && pubSheet.json?.public === true
        && pubSheet.json?.totals?.available === 5
        && pubCodes.length === 5
        && pubCodes.every((c: any) =>
          typeof c.code === "string"
          && c.status === undefined && c.schoolCode === undefined && c.redeemedAt === undefined),
        `status=${pubSheet.status} public=${j(pubSheet.json?.public)} codes=${pubCodes.length} totals=${j(pubSheet.json?.totals)}`)
      const pubLocked = await call(new Jar(), "GET", `/api/competitions/${eventId}/codes`)
      rec.expect("g8f anonymous codes read WITHOUT ?public=1 stays 401",
        pubLocked.status === 401 && pubLocked.json?.error?.code === "UNAUTHENTICATED",
        `status=${pubLocked.status} code=${j(pubLocked.json?.error?.code)}`)
      const earlyBird = new Jar()
      const dj = await call(earlyBird, "POST", "/api/join", { code: draftCode })
      rec.expect("g8b valid code redeems at DRAFT lifecycle (BUG-09 fix)",
        dj.status === 200 && dj.json?.data?.role === "SCHOOL" && !!dj.json?.data?.schoolId,
        `status=${dj.status} data=${j(dj.json?.data)}`)
      const ddup = await call(new Jar(), "POST", "/api/join", { code: draftCode })
      rec.expect("g8c draft redemption is still single-use (401 CODE_INVALID)",
        ddup.status === 401 && ddup.json?.error?.code === "CODE_INVALID",
        `status=${ddup.status} code=${ddup.json?.error?.code}`)
      const dleave = await call(earlyBird, "POST", "/api/join", { op: "leave", competitionId: eventId })
      rec.expect("g8d early joiner can leave before the event opens",
        dleave.status === 200 && dleave.json?.data?.left === true,
        `status=${dleave.status} data=${j(dleave.json?.data)}`)

      const appr = await command({
        command: "competition.setApprovals",
        approvals: { normalEngine: true, quickEngine: true, rules: true, schoolsRegistered: true },
        force: true, // roster has not redeemed yet — audited force-accept
      })
      rec.expect("g0 approvals force-accepted (pre-registration)", appr.status === 200,
        `status=${appr.status} ${j(appr.json?.error ?? "")}`)
      const prep = await launch("prepareEvent")
      rec.expect("g0a prepareEvent → prepared", prep.status === 200 && prep.json?.data?.lifecycle === "prepared",
        `status=${prep.status} data=${j(prep.json?.data)}`)
      const lobby = await launch("openLobby")
      rec.expect("g0b openLobby → lobby (codes now redeemable)", lobby.status === 200 && lobby.json?.data?.lifecycle === "lobby",
        `status=${lobby.status} data=${j(lobby.json?.data)}`)

      const walkIn = new Jar()
      const join = await call(walkIn, "POST", "/api/join", { code: walkInCode })
      rec.expect("g3 walk-in joins via code only (no event picker)",
        join.status === 200 && join.json?.data?.role === "SCHOOL" && !!join.json?.data?.schoolId,
        `status=${join.status} data=${j(join.json?.data)}`)

      const dup = await call(new Jar(), "POST", "/api/join", { code: walkInCode })
      rec.expect("g4 duplicate redemption rejected 401 CODE_INVALID",
        dup.status === 401 && dup.json?.error?.code === "CODE_INVALID",
        `status=${dup.status} code=${dup.json?.error?.code}`)

      const leave = await call(walkIn, "POST", "/api/join", { op: "leave", competitionId: eventId })
      rec.expect("g5 leave flow removes the school", leave.status === 200 && leave.json?.data?.left === true,
        `status=${leave.status} data=${j(leave.json?.data)}`)
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      rec.expect("g6 roster back to 3 after leave", (lg.json?.schools ?? []).length === 3,
        `schools=${j((lg.json?.schools ?? []).map((s: any) => s.code))}`)
    },
    60000
  )

  test(
    "g. bound school codes: join S-001…S-003 code-only, duplicate bound join 401",
    async () => {
      // bound codes were generated in the previous test (registration closes
      // once schoolsRegistered is approved) — now the schools redeem them
      for (const sc of ["S-001", "S-002", "S-003"]) {
        const jar = new Jar() // fresh jar — the CODE alone must resolve the event
        const r = await call(jar, "POST", "/api/join", { code: codeBySchoolCode.get(sc) })
        const d = r.json?.data
        rec.expect(`g9 ${sc} joins with code only`,
          r.status === 200 && d?.role === "SCHOOL" && !!d?.schoolId && d?.competition?.code === eventCode,
          `status=${r.status} comp=${d?.competition?.code}`)
        if (r.status === 200) schoolJars.push({ code: sc, jar, schoolId: d.schoolId })
      }

      const dup = await call(new Jar(), "POST", "/api/join", { code: codeBySchoolCode.get("S-003") })
      rec.expect("g10 duplicate bound-code join rejected 401",
        dup.status === 401 && dup.json?.error?.code === "CODE_INVALID",
        `status=${dup.status} code=${dup.json?.error?.code}`)
    },
    60000
  )
})

// ============================================================ (h) launch
describe("full-flow: launch — readiness, approvals, prepare, lobby, start", () => {
  test(
    "h. ready 3/3 → re-approve registration (no force) → running → NORMAL round",
    async () => {
      let readyOk = 0
      for (const s of schoolJars) {
        const r = await command({ command: "participant.setReady", ready: true }, s.jar)
        if (r.status === 200) readyOk++
      }
      const lg = await call(admin, "GET", `/api/competitions/${eventId}/launch`)
      rec.expect("h1 all 3 schools ready", readyOk === 3 && lg.json?.health?.ready === 3,
        `readyOk=${readyOk}/3 health.ready=${lg.json?.health?.ready}`)

      // all 3 schools registered → the count-gated approval now passes
      // WITHOUT force (proves the gate opens on a fully-checked-in roster)
      const appr = await command({
        command: "competition.setApprovals",
        approvals: { schoolsRegistered: true },
      })
      rec.expect("h2 schoolsRegistered re-granted WITHOUT force (full roster in)",
        appr.status === 200, `status=${appr.status} ${j(appr.json?.error ?? "")}`)

      const detail = await call(admin, "GET", `/api/competitions/${eventId}`)
      rec.expect("h3 lifecycle lobby on detail GET (prepared in step g)", detail.json?.competition?.lifecycle === "lobby",
        `lifecycle=${detail.json?.competition?.lifecycle}`)

      const start = await launch("startCompetition")
      rec.expect("h4 startCompetition → running", start.status === 200 && start.json?.data?.lifecycle === "running",
        `status=${start.status} data=${j(start.json?.data)}`)

      // billboard phase is over once the event starts: the public codes
      // read serves an EMPTY sheet mid-quiz — nothing leaks (g8 guard)
      const pubAfterStart = await call(new Jar(), "GET", `/api/competitions/${eventId}/codes?public=1`)
      rec.expect("h4a public codes read is empty once the event is running",
        pubAfterStart.status === 200
        && pubAfterStart.json?.public === true
        && pubAfterStart.json?.codes?.length === 0
        && pubAfterStart.json?.totals?.available === 0,
        `status=${pubAfterStart.status} codes=${pubAfterStart.json?.codes?.length} totals=${j(pubAfterStart.json?.totals)}`)

      // BUG-14 rule (owner direction): every ENABLED round must carry its own
      // question list — empty rounds refuse to start. Load the whole Normal
      // pool into Round 1 and disable the other skeleton rounds first, and
      // prove the guard rejects an empty-round start before that.
      const guard = await launch("startRound", { moduleType: "NORMAL" })
      rec.expect("h4b startRound with empty skeleton rounds → 409 ROUNDS_WITHOUT_QUESTIONS",
        guard.status === 409 && guard.json?.error?.code === "ROUNDS_WITHOUT_QUESTIONS",
        `status=${guard.status} code=${guard.json?.error?.code}`)

      const authPre = await call(admin, "GET", `/api/competitions/${eventId}/authoring`)
      const poolQs = (authPre.json?.questions ?? []).filter(
        (q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published"
      )
      const allRounds = (authPre.json?.rounds ?? []).filter((r: any) => r.enabled)
      const mainRound = allRounds[0]
      for (const q of poolQs) {
        await authoring("assignQuestionRound", { questionId: q.id, roundId: mainRound.id })
      }
      for (const r of allRounds.slice(1)) {
        await authoring("updateRound", { roundId: r.id, patch: { enabled: false } })
      }

      const sr = await launch("startRound", { moduleType: "NORMAL" })
      rec.expect("h5 startRound NORMAL → module active", sr.status === 200 && sr.json?.data?.moduleState === "active",
        `status=${sr.status} data=${j(sr.json?.data)}`)

      const snap = await normalSnap()
      const rounds = snap.json?.rounds ?? []
      rec.expect("h6 rounds[] carries asked/target", rounds.length > 0 && rounds.every((r: any) => typeof r.asked === "number" && typeof r.target === "number"),
        `rounds=${rounds.length} first=${j(rounds[0])}`)
      rec.expect("h7 no question public yet", snap.json?.questionPublic === null && snap.json?.turn === null,
        `turn=${j(snap.json?.turn)}`)

      const nsr = await normalCmd("normal.startRound", { roundId: null })
      rec.expect("h8 round pointer set (Round 1)", nsr.status === 200 && !!nsr.json?.data?.currentRoundId,
        `status=${nsr.status} data=${j(nsr.json?.data)}`)
    },
    90000
  )
})

// ============================================================ scoring flow
describe("full-flow: Normal round scoring (exact arithmetic)", () => {
  test(
    "turn 1 — wrong answer applies incorrectPenalty as a MAGNITUDE (S-001 → −2)",
    async () => {
      const open = await normalCmd("normal.openTurn")
      const t = open.json?.data
      const owner = schoolJars.find((s) => s.schoolId === t?.ownerSchoolId)?.code
      rec.expect("t1 openTurn SELECTED for S-001",
        open.status === 200 && t?.state === "SELECTED" && owner === "S-001" && !!t?.questionId,
        `status=${open.status} state=${t?.state} owner=${owner}`)
      const pub = await normalCmd("normal.publish")
      rec.expect("t2 publish → ANSWERING with deadline", pub.status === 200 && !!pub.json?.data?.deadline,
        `status=${pub.status} deadline=${pub.json?.data?.deadline}`)

      const activeDesk = schoolJars.find((s) => s.schoolId === t?.ownerSchoolId)
      const help = activeDesk
        ? await call(activeDesk.jar, "POST", `/api/competitions/${eventId}/normal`, {
            requestId: nrid("normal.requestHelp"), payload: { command: "normal.requestHelp" },
          })
        : { status: 0, json: null }
      const helpedSnap = await normalSnap()
      rec.expect("t2a active school help request pauses its timer", help.status === 200 && !!helpedSnap.json?.turn?.pausedAt,
        `status=${help.status} pausedAt=${helpedSnap.json?.turn?.pausedAt}`)
      rec.expect("t2b host snapshot identifies the requesting school", helpedSnap.json?.turn?.helpRequest?.schoolId === t?.ownerSchoolId,
        `helpRequest=${j(helpedSnap.json?.turn?.helpRequest)}`)
      const resumed = await normalCmd("normal.resumeTimer")
      const resumedSnap = await normalSnap()
      rec.expect("t2c host resume clears the help request", resumed.status === 200 && !resumedSnap.json?.turn?.helpRequest && !resumedSnap.json?.turn?.pausedAt,
        `status=${resumed.status} turn=${j(resumedSnap.json?.turn)}`)

      const v = await normalCmd("normal.verdict", { verdict: "incorrect" })
      rec.expect("t3 verdict incorrect accepted", v.status === 200, `status=${v.status} ${j(v.json?.error ?? "")}`)

      const snap = await normalSnap()
      const totals = scoreboardTotals(snap.json)
      rec.expect("t4 S-001 at −2 (penalty −2 must NOT become +2)",
        totals["S-001"] === -2, `totals=${j(totals)}`)

      const rev = await normalCmd("normal.reveal")
      rec.expect("t5 reveal closes the turn", rev.status === 200 && !!rev.json?.data?.turnId, `status=${rev.status}`)
      const postRev = await normalSnap()
      rec.expect("t5b revealed turn state", ["CLOSED", "REVEALED"].includes(postRev.json?.turn?.state), `state=${j(postRev.json?.turn?.state)} turn=${j(postRev.json?.turn ? { state: postRev.json.turn.state, questionId: postRev.json.turn.questionId } : null)}`)
    },
    45000
  )

  test(
    "turn 2 — correct answer +10 (S-002)",
    async () => {
      const open = await normalCmd("normal.openTurn")
      const owner = schoolJars.find((s) => s.schoolId === open.json?.data?.ownerSchoolId)?.code
      rec.expect("t6 rotation advanced to S-002", owner === "S-002", `owner=${owner} err=${j(open.json?.error)}`)
      await normalCmd("normal.publish")
      const v = await normalCmd("normal.verdict", { verdict: "correct" })
      rec.expect("t7 verdict correct accepted", v.status === 200, `status=${v.status}`)

      const snap = await normalSnap()
      const totals = scoreboardTotals(snap.json)
      rec.expect("t8 S-002 +10, S-001 still −2",
        totals["S-002"] === 10 && totals["S-001"] === -2, `totals=${j(totals)}`)
      await normalCmd("normal.reveal")
    },
    45000
  )

  test(
    "turn 3 — host pass → PASS_PENDING → recipient correct earns the half award (+5)",
    async () => {
      const open = await normalCmd("normal.openTurn")
      const owner = schoolJars.find((s) => s.schoolId === open.json?.data?.ownerSchoolId)?.code
      rec.expect("t9 rotation advanced to S-003", owner === "S-003", `owner=${owner}`)
      await normalCmd("normal.publish")

      const pass = await normalCmd("normal.verdict", { verdict: "pass" })
      rec.expect("t10 host pass parks the turn in PASS_PENDING",
        pass.status === 200 && pass.json?.data?.pendingHostChoice === true, `status=${pass.status} data=${j(pass.json?.data)}`)

      const s1 = schoolJars.find((s) => s.code === "S-001")!
      const choose = await normalCmd("normal.choosePassRecipient", { schoolId: s1.schoolId })
      rec.expect("t11 recipient S-001 gets the half award (5 pts, 3 s)",
        choose.status === 200 && choose.json?.data?.points === 5 && choose.json?.data?.seconds === 3,
        `status=${choose.status} data=${j(choose.json?.data)}`)

      const v = await normalCmd("normal.verdict", { verdict: "correct" })
      rec.expect("t12 pass recipient correct accepted", v.status === 200, `status=${v.status}`)

      const snap = await normalSnap()
      const totals = scoreboardTotals(snap.json)
      rec.expect("t13 S-001 −2 +5 = 3", totals["S-001"] === 3, `totals=${j(totals)}`)
      await normalCmd("normal.reveal")
    },
    45000
  )

  test(
    "turn 4 — timeout sweep applies timeoutPenalty and AUTO-PASSES to the next school",
    async () => {
      const open = await normalCmd("normal.openTurn")
      const owner = schoolJars.find((s) => s.schoolId === open.json?.data?.ownerSchoolId)?.code
      rec.expect("t14 rotation back to S-001", owner === "S-001", `owner=${owner}`)
      const pub = await normalCmd("normal.publish")
      rec.expect("t15 5s deadline armed", !!pub.json?.data?.deadline, `deadline=${pub.json?.data?.deadline}`)

      await sleep(6000) // let the 5s direct timer expire (max allowed sleep)

      // staff GET sweeps the expired attempt
      const snap = await normalSnap()
      const totals = scoreboardTotals(snap.json)
      const s2 = schoolJars.find((s) => s.code === "S-002")!
      rec.expect("t16 timeout subtracted 1 (magnitude of −1): S-001 = 2",
        totals["S-001"] === 2, `totals=${j(totals)}`)
      rec.expect("t17 turn auto-passed to S-002 (ANSWERING, passOrdinal 1)",
        snap.json?.turn?.state === "ANSWERING" && snap.json?.turn?.activeSchoolId === s2.schoolId && snap.json?.turn?.passOrdinal === 1,
        `turn=${j(snap.json?.turn ? { state: snap.json.turn.state, passOrdinal: snap.json.turn.passOrdinal } : null)}`)
      const att = snap.json?.turn?.attempts ?? []
      rec.expect("t18 ledger attempt shows timeout with −1 delta",
        att.some((a: any) => a.outcome === "timeout" && a.pointsDelta === -1), `attempts=${j(att)}`)
    },
    45000
  )

  test(
    "isolation — starting Rapid while the Normal question is open → 409 SIBLING_ROUND_ACTIVE",
    async () => {
      const r = await launch("startRound", { moduleType: "QUICK" })
      rec.expect("i1 SIBLING_ROUND_ACTIVE guard fires",
        r.status === 409 && r.json?.error?.code === "SIBLING_ROUND_ACTIVE",
        `status=${r.status} code=${r.json?.error?.code}`)
    },
    30000
  )

  test(
    "turn 4 (cont) — pass recipient correct on the reduced award (S-002 +5 → 15)",
    async () => {
      const v = await normalCmd("normal.verdict", { verdict: "correct" })
      rec.expect("t19 verdict correct on pass attempt", v.status === 200, `status=${v.status}`)
      const snap = await normalSnap()
      const totals = scoreboardTotals(snap.json)
      rec.expect("t20 S-002 = 15, S-001 = 2, S-003 = 0",
        totals["S-002"] === 15 && totals["S-001"] === 2 && totals["S-003"] === 0, `totals=${j(totals)}`)
      await normalCmd("normal.reveal")
    },
    45000
  )
})

// ============================================================ (i/j) rapid
describe("full-flow: mode isolation + Rapid round", () => {
  test(
    "i. Rapid starts once Normal parks; normalSnapshot shows NOTHING while Rapid is live",
    async () => {
      const r = await launch("startRound", { moduleType: "QUICK" })
      rec.expect("i2 startRound QUICK succeeds", r.status === 200 && r.json?.data?.moduleState === "active",
        `status=${r.status} data=${j(r.json?.data)}`)

      const snap = await normalSnap()
      rec.expect("i3 CRITICAL leak guard: normal turn AND questionPublic null while Rapid live",
        snap.json?.turn === null && snap.json?.questionPublic === null && snap.json?.moduleState === "paused",
        `turn=${snap.json?.turn ? "LEAKED" : "null"} questionPublic=${snap.json?.questionPublic ? "LEAKED" : "null"} moduleState=${snap.json?.moduleState}`)

      const q = await call(admin, "GET", `/api/competitions/${eventId}/quick`)
      rec.expect("i4 quick snapshot shows the prepared run (5 questions / 10s)",
        q.status === 200 && q.json?.state === "pending" && q.json?.questionCount === 5 && q.json?.durationSec === 10,
        `state=${q.json?.state} count=${q.json?.questionCount} dur=${q.json?.durationSec}`)
    },
    45000
  )

  test(
    "j. rapid submits: correct +10, wrong −1 (magnitude of quickWrong −1)",
    async () => {
      const st = await quickCmd("quick.start")
      rec.expect("j1 quick.start → active run", st.status === 200 && !!st.json?.data?.runId,
        `status=${st.status} data=${j(st.json?.data)}`)

      const s1 = schoolJars.find((s) => s.code === "S-001")!
      const s2 = schoolJars.find((s) => s.code === "S-002")!

      const snap1 = await call(s1.jar, "GET", `/api/competitions/${eventId}/quick`)
      const q1 = snap1.json?.question
      rec.expect("j2 S-001 sees exactly one current question (never the set)",
        !!q1?.questionId && q1?.options?.length === 4 && !("answer" in (q1 ?? {})),
        `questionId=${q1?.questionId?.slice(0, 8)}… options=${q1?.options?.length}`)
      const correctLetter = String.fromCharCode(97 + quickKeyByQuestion.get(q1.questionId)!)
      const sub1 = await quickCmd("quick.submit", { questionId: q1.questionId, optionId: correctLetter }, s1.jar)
      rec.expect("j3 S-001 CORRECT submit accepted", sub1.status === 200 && sub1.json?.data?.accepted === true,
        `status=${sub1.status} data=${j(sub1.json?.data)}`)

      const snap2 = await call(s2.jar, "GET", `/api/competitions/${eventId}/quick`)
      const q2 = snap2.json?.question
      const key2 = quickKeyByQuestion.get(q2?.questionId)
      const wrongLetter = String.fromCharCode(97 + ((key2! + 1) % 4))
      const sub2 = await quickCmd("quick.submit", { questionId: q2.questionId, optionId: wrongLetter }, s2.jar)
      rec.expect("j4 S-002 WRONG submit accepted", sub2.status === 200 && sub2.json?.data?.accepted === true,
        `status=${sub2.status} key=${key2}->chose=${wrongLetter}`)
    },
    45000
  )

  test(
    "j. duplicate submission of an already-answered question → 409 STALE_QUESTION",
    async () => {
      const s1 = schoolJars.find((s) => s.code === "S-001")!
      const snap = await call(s1.jar, "GET", `/api/competitions/${eventId}/quick`)
      const cur = snap.json?.question?.questionId
      rec.expect("j5 S-001 advanced to a NEW question", !!cur, `current=${cur?.slice(0, 8)}… myIndex=${snap.json?.myIndex}`)
      // replay the PREVIOUS (already answered) question id with a fresh requestId
      const prev = [...quickKeyByQuestion.keys()].find((id) => id !== cur)!
      const dup = await quickCmd("quick.submit", { questionId: prev, optionId: "a" }, s1.jar)
      rec.expect("j6 stale/duplicate submission rejected",
        dup.status === 409 && dup.json?.error?.code === "STALE_QUESTION",
        `status=${dup.status} code=${dup.json?.error?.code}`)
    },
    30000
  )

  test(
    "j. submission after the shared deadline → 409; staff read finalizes the run",
    async () => {
      const s1 = schoolJars.find((s) => s.code === "S-001")!
      // poll the school snapshot (school reads never finalize the run) until
      // the 10s shared deadline passes
      let lastQuestionId: string | null = null
      const { cycles } = await pollUntil(
        async () => {
          const snap = await call(s1.jar, "GET", `/api/competitions/${eventId}/quick`)
          if (snap.json?.question?.questionId) lastQuestionId = snap.json.question.questionId
          return snap.json?.finished === true
        },
        { intervalMs: 1000, maxCycles: 14, label: "rapid run finished by deadline" }
      )
      rec.expect("j7 run reported finished within the deadline window (+grace)", cycles <= 13, `cycles=${cycles}`)

      const late = await quickCmd("quick.submit", { questionId: lastQuestionId, optionId: "a" }, s1.jar)
      rec.expect("j8 after-timeout submission rejected 409",
        late.status === 409 && ["DEADLINE_PASSED", "RUN_NOT_ACTIVE"].includes(late.json?.error?.code),
        `status=${late.status} code=${late.json?.error?.code}`)

      const host = await call(admin, "GET", `/api/competitions/${eventId}/quick`)
      rec.expect("j9 staff read finalizes the run", host.json?.state === "finished", `state=${host.json?.state}`)
    },
    60000
  )
})

// ============================================================ (k/l) results
describe("full-flow: results — exact scores, release, public view, delete", () => {
  test(
    "k. endCompetition → finished; computed results match the exact ledger math",
    async () => {
      const end = await launch("endCompetition")
      rec.expect("k1 endCompetition → finished",
        end.status === 200 && end.json?.data?.lifecycle === "finished",
        `status=${end.status} summary=${j(end.json?.data?.summary)}`)
      rec.expect("k2 finish summary counts 4 normal questions / 3 schools",
        end.json?.data?.summary?.normalQuestions === 4 && end.json?.data?.summary?.schools === 3,
        `summary=${j(end.json?.data?.summary)}`)

      const res = await call(admin, "GET", `/api/competitions/${eventId}/results`)
      const rows = res.json?.rows ?? []
      const by = Object.fromEntries(rows.map((r: any) => [r.code, r]))
      rec.expect("k3 results computed for all 3 schools", rows.length === 3, `rows=${j(rows.map((r: any) => r.code))}`)
      rec.expect("k4 S-001 normal 2 / quick +10 / combined 12",
        by["S-001"]?.normal === 2 && by["S-001"]?.quick === 10 && by["S-001"]?.combined === 12,
        `S-001=${j(by["S-001"])}`)
      rec.expect("k5 S-002 normal 15 / quick −1 / combined 14",
        by["S-002"]?.normal === 15 && by["S-002"]?.quick === -1 && by["S-002"]?.combined === 14,
        `S-002=${j(by["S-002"])}`)
      rec.expect("k6 S-003 all zeros", by["S-003"]?.combined === 0, `S-003=${j(by["S-003"])}`)
      rec.expect("k7 combined = normal + quick for every school",
        rows.every((r: any) => r.combined === r.normal + r.quick), `rows=${j(rows.map((r: any) => ({ c: r.code, n: r.normal, q: r.quick, t: r.combined })))}`)
      rec.expect("k8 ranks: S-002=1, S-001=2, S-003=3",
        by["S-002"]?.rank === 1 && by["S-001"]?.rank === 2 && by["S-003"]?.rank === 3,
        `ranks=${j(rows.map((r: any) => `${r.code}:#${r.rank}`))}`)
    },
    45000
  )

  test(
    "k. finalize → release (revision 1) → public endpoint shows the released rows",
    async () => {
      const fin = await launch("finalize")
      rec.expect("k9 finalize → finalized", fin.status === 200 && fin.json?.data?.lifecycle === "finalized",
        `status=${fin.status} data=${j(fin.json?.data)}`)

      const rel = await call(admin, "POST", `/api/competitions/${eventId}/results`, {
        op: "release",
        note: "QA E2E release",
      })
      rec.expect("k10 release bumps revision", rel.status === 200 && rel.json?.data?.revision === 1,
        `status=${rel.status} data=${j(rel.json?.data)}`)

      const pub = await publicGet(`/api/competitions/${eventId}/results?public=1`)
      const rows = pub.json?.released?.rows ?? []
      const by = Object.fromEntries(rows.map((r: any) => [r.code, r.combined]))
      rec.expect("k11 public results show released rows",
        pub.status === 200 && pub.json?.released?.revision === 1 && rows.length === 3,
        `status=${pub.status} revision=${pub.json?.released?.revision} rows=${rows.length}`)
      rec.expect("k12 public standings 14/12/0",
        by["S-002"] === 14 && by["S-001"] === 12 && by["S-003"] === 0, `by=${j(by)}`)
    },
    45000
  )

  test(
    "l. DELETE the event → 200, gone from the list",
    async () => {
      const del = await call(admin, "DELETE", "/api/competitions", { id: eventId })
      rec.expect("l1 DELETE event 200", del.status === 200 && del.json?.ok === true,
        `status=${del.status} ${j(del.json?.error ?? "")}`)
      const list = await call(admin, "GET", "/api/competitions")
      const still = (list.json?.competitions ?? []).some((c: any) => c.code === eventCode)
      rec.expect("l2 event gone from list", !still, `stillListed=${still}`)

      // QA 2026-11-28 regression (orphaned dev-* accounts): deleting an
      // event must also remove the synthetic participant users + sessions
      const orphanProbe = await fetch(`${BASE}/api/users`, {
        headers: { Origin: BASE, cookie: admin.header() ?? "" },
      })
      const usersJson = await orphanProbe.json().catch(() => null)
      const leftoverRehearsal = (usersJson?.users ?? []).filter(
        (u: any) => u.isRehearsal === true
      )
      rec.expect("l3 no orphaned dev-* participant accounts after delete",
        leftoverRehearsal.length === 0, `orphans=${j(leftoverRehearsal.map((u: any) => u.username))}`)
      if (del.status === 200) eventId = "" // cleanup already done
    },
    30000
  )
})

// ============================================================ teardown
afterAll(async () => {
  if (eventId) {
    await cleanupEvent(admin, eventId)
    eventId = ""
  }
  const leftovers = await anyQaEvents(admin).catch(() => [])
  rec.check("final: no QA-* events remain", leftovers.length === 0, `leftovers=${j(leftovers)}`)
  const out = await logoutAdmin(admin)
  rec.check("final: admin seat released (logout 200)", out.status === 200, `status=${out.status} ${j(out.json?.error ?? "")}`)
  rec.summary("INTEGRATION full-flow")
}, 120000)
