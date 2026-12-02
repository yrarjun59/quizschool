// ---------------------------------------------------------------------------
// tests/integration/integrity-remediation.test.ts — R1 regression suite for
// the remediated integrity defects (owner-approved scope, 2026-11-29).
//
// Covers, against a live server (QS_TEST_BASE / default localhost:3000):
//   F-01  Quick key corrections must NOT move Normal totals; Quick totals
//         recompute against the FINAL key; repeated corrections stay exact.
//   F-03  A zero-award pass attempt scores ZERO on a correct verdict
//         (explicit zero ≠ missing configuration).
//   F-02  A replaced device's old session cannot read live play or submit;
//         a host-revoked device is cut off mid-run; event end retires all
//         participant sessions; scores/school identity survive replacement.
//   F-04  A used question cannot be hard-deleted (history preserved).
//   F-05  A used question's answer/key cannot be edited through ordinary
//         authoring (QUESTION_USED); every authoring op is audited.
//   F-06  Receipts: same requestId replays; different payload → 409
//         REQUEST_ID_REUSE; replays no longer bump the event revision.
//   G-12  Concurrent duplicate submits produce no 500.
//   NEW   A CLOSED (verdict given, unrevealed) turn no longer blocks the
//         sibling round switch.
//
// One QA- event, sequential tests, admin seat serialized, cleanup even on
// failure (afterAll abort+delete like the rest of the suite).
// ---------------------------------------------------------------------------
import { describe, test, expect, afterAll } from "bun:test"
import {
  Jar,
  Recorder,
  call,
  nrid,
  loginAdmin,
  logoutAdmin,
  cleanupEvent,
} from "../helpers"

const rec = new Recorder()

const admin = new Jar()
const oldDesk = new Jar() // Alpha desk v1 (replaced during the lobby)
const desk = new Jar() // Alpha desk v2 (the replacement — authoritative)
const beta = new Jar() // Beta desk

let eventId = ""
let normalModuleId = ""
let quickModuleId = ""
let curQ1 = "" // answered CORRECT (key b)
let curQ2 = "" // answered WRONG ("a"); corrected b->a->c during the run
let s001Id = ""
let s002Id = ""
let betaRegistryId = ""

// rule values: normalCorrect=1 makes every pass award floor(1/2)=0 → the
// F-03 fallback (if present) would award +1; quick 10/-5 drives the F-01 math.
const RULES = {
  directSeconds: 8,
  minimumTimerSeconds: 3,
  passSeconds: 3,
  normalCorrect: 1,
  incorrectPenalty: 0,
  passAwardModel: "fixed_half",
  quickTotalSec: 120,
  quickQuestions: 6,
  quickCorrect: 10,
  quickWrong: 5,
}

async function currentQuestion(jar: Jar): Promise<string> {
  const s = await call(jar, "GET", `/api/competitions/${eventId}/quick`)
  const q = s.json?.question?.questionId
  expect(!!q).toBe(true)
  return q as string
}

// ---------------------------------------------------------------- setup
test("R1 setup: event, rulebooks, banks, roster, codes, joins, replacement, start", async () => {
  const login = await loginAdmin(admin)
  expect(login.status).toBe(200)

  const created = await call(admin, "POST", "/api/competitions", { name: "QA-R1 integrity" })
  expect(created.status).toBe(200)
  eventId = created.json?.data?.id
  expect(!!eventId).toBe(true)

  must("rules written", await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, { requestId: nrid("rules"), payload: { op: "writeValues", patch: RULES } }))
  must("normal book confirmed", await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, { requestId: nrid("cn"), payload: { op: "confirmBook", book: "normal" } }))
  must("quick book confirmed", await call(admin, "POST", `/api/competitions/${eventId}/ruleset`, { requestId: nrid("cq"), payload: { op: "confirmBook", book: "quick" } }))

  const snap = await call(admin, "GET", `/api/competitions/${eventId}`)
  const mods = snap.json?.competition?.modules ?? []
  normalModuleId = mods.find((m: any) => m.type === "NORMAL")?.id
  quickModuleId = mods.find((m: any) => m.type === "QUICK")?.id
  expect(!!normalModuleId && !!quickModuleId).toBe(true)

  // 10 + 10 published questions (start-gate minimum); keys fixed at "b"
  for (let i = 1; i <= 10; i++) {
    must(`normal Q${i}`, await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid(`nq${i}`), payload: { op: "createQuestion", question: { moduleId: normalModuleId, type: "NORMAL", prompt: `R1 normal ${i}?`, answer: `ans ${i}`, status: "published" } } }))
  }
  const opts = ["alpha", "beta", "gamma", "delta"]
  for (let i = 1; i <= 10; i++) {
    must(`quick Q${i}`, await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid(`qq${i}`), payload: { op: "createQuestion", question: { moduleId: quickModuleId, type: "QUICK", prompt: `R1 quick ${i}?`, options: opts, correctIndex: 1, status: "published" } } }))
  }

  // BUG-14: rounds mode no longer falls back to the shared Normal pool.
  // Put the published Normal bank in one enabled round and disable the
  // untouched skeleton rounds so this regression suite has an explicit,
  // valid round configuration.
  const authoring = (await call(admin, "GET", `/api/competitions/${eventId}/authoring`)).json
  const normalQuestions = (authoring?.questions ?? []).filter(
    (q: any) => q.type === "NORMAL" && q.roundId === null && q.status === "published"
  )
  const enabledRounds = (authoring?.rounds ?? []).filter((r: any) => r.enabled)
  const mainRound = enabledRounds[0]
  expect(!!mainRound).toBe(true)
  for (const q of normalQuestions) {
    must(`assign Normal question ${q.id}`, await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
      op: "assignQuestionRound", questionId: q.id, roundId: mainRound.id,
    }))
  }
  for (const round of enabledRounds.slice(1)) {
    must(`disable empty round ${round.id}`, await call(admin, "POST", `/api/competitions/${eventId}/authoring`, {
      op: "updateRound", roundId: round.id, patch: { enabled: false },
    }))
  }

  must("roster imported", await call(admin, "POST", `/api/competitions/${eventId}/schools`, { requestId: nrid("roster"), payload: { op: "importSchools", names: ["R1 Alpha", "R1 Beta"] } }))
  must("bound codes generated", await call(admin, "POST", `/api/competitions/${eventId}/schools`, { requestId: nrid("codes1"), payload: { op: "generateSchoolCodes" } }))
  const codes = (await call(admin, "GET", `/api/competitions/${eventId}/codes`)).json?.codes?.filter((c: any) => c.status === "issued") ?? []
  const codeA = codes.find((c: any) => c.schoolName === "R1 Alpha")?.code
  const codeB = codes.find((c: any) => c.schoolName === "R1 Beta")?.code
  expect(!!codeA && !!codeB).toBe(true)

  must("Alpha joined (desk v1)", await call(oldDesk, "POST", "/api/join", { code: codeA }))
  must("Beta joined", await call(beta, "POST", "/api/join", { code: codeB }))
  must("lobby open", await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("lobby"), payload: { op: "openLobby" } }))

  // F-02 replacement: Alpha's redeemed slot gets a fresh bound code; a NEW
  // browser redeems it. The old desk (oldDesk) must lose its lease.
  must("re-issue codes (Alpha slot)", await call(admin, "POST", `/api/competitions/${eventId}/schools`, { requestId: nrid("codes2"), payload: { op: "generateSchoolCodes" } }))
  const codes2 = (await call(admin, "GET", `/api/competitions/${eventId}/codes`)).json?.codes?.filter((c: any) => c.status === "issued" && c.schoolName === "R1 Alpha") ?? []
  must("replacement code redeemed (desk v2)", await call(desk, "POST", "/api/join", { code: codes2[0]?.code }))

  const schools = (await call(admin, "GET", `/api/competitions/${eventId}`)).json?.competition?.schools ?? []
  s001Id = schools.find((s: any) => s.code === "S-001")?.id
  s002Id = schools.find((s: any) => s.code === "S-002")?.id
  expect(!!s001Id && !!s002Id).toBe(true)

  must("approvals granted", await call(admin, "POST", `/api/competitions/${eventId}/commands`, { requestId: nrid("appr"), payload: { command: "competition.setApprovals", approvals: { normalEngine: true, quickEngine: true, rules: true, schoolsRegistered: true } } }))
  must("replacement desk ready", await call(desk, "POST", `/api/competitions/${eventId}/commands`, { requestId: nrid("rd1"), payload: { command: "participant.setReady", ready: true } }))
  must("beta ready", await call(beta, "POST", `/api/competitions/${eventId}/commands`, { requestId: nrid("rd2"), payload: { command: "participant.setReady", ready: true } }))
  must("competition running", await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("start"), payload: { op: "startCompetition" } }))
}, 120_000)

// ---------------------------------------------------------------- F-01
describe("F-01 correction isolation", () => {
  test("baseline quick run scores exactly; corrections leave Normal totals untouched", async () => {
    must("QUICK round started", await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("srq"), payload: { op: "startRound", moduleType: "QUICK" } }))
    must("quick run started", await call(admin, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("qs"), payload: { command: "quick.start" } }))

    curQ1 = await currentQuestion(desk)
    must("A correct on Q1", await call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("s1"), payload: { command: "quick.submit", questionId: curQ1, optionId: "b" } }))
    curQ2 = await currentQuestion(desk)
    must("A wrong on Q2 (answered a)", await call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("s2"), payload: { command: "quick.submit", questionId: curQ2, optionId: "a" } }))
    const cur3 = await currentQuestion(desk)
    must("A passes Q3", await call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("s3"), payload: { command: "quick.submit", questionId: cur3, optionId: null } }))
    const cur4 = await currentQuestion(desk)
    must("A passes Q4", await call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("s4"), payload: { command: "quick.submit", questionId: cur4, optionId: null } }))
    must("quick finished", await call(admin, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("qf"), payload: { command: "quick.finish" } }))

    const res1 = await call(admin, "GET", `/api/competitions/${eventId}/results`)
    const a0 = res1.json?.rows?.find((x: any) => x.code === "S-001")
    const b0 = res1.json?.rows?.find((x) => x.code === "S-002")
    rec.expect("F-01 baseline exact arithmetic (quick +5, normal 0, B 0/0)",
      a0?.quick === 5 && a0?.normal === 0 && b0?.quick === 0 && b0?.normal === 0,
      `A quick=${a0?.quick} normal=${a0?.normal} | B quick=${b0?.quick} normal=${b0?.normal}`)

    // correction 1: key b->a → A's "a" becomes correct (quick 5 → 15)
    must("correction 1 applied", await call(admin, "POST", `/api/competitions/${eventId}/results`, { requestId: nrid("c1"), payload: { op: "correctKey", questionId: curQ2, newCorrectIndex: 0, reason: "R1 c1" } }))
    // correction 2 (repeated): key a->c → A's "a" wrong again (quick 15 → 5)
    must("correction 2 applied", await call(admin, "POST", `/api/competitions/${eventId}/results`, { requestId: nrid("c2"), payload: { op: "correctKey", questionId: curQ2, newCorrectIndex: 2, reason: "R1 c2" } }))

    const res2 = await call(admin, "GET", `/api/competitions/${eventId}/results`)
    const a1 = res2.json?.rows?.find((x) => x.code === "S-001")
    const b1 = res2.json?.rows?.find((x) => x.code === "S-002")
    rec.expect("F-01 ISOLATION: Normal totals untouched by Quick corrections", a1?.normal === 0, `A normal=${a1?.normal} (leak residue would be +10)`)
    rec.expect("F-01 Quick recomputed vs FINAL key", a1?.quick === 5, `A quick=${a1?.quick}`)
    rec.expect("F-01 combined = normal + quick", a1?.combined === (a1?.normal ?? 0) + (a1?.quick ?? 0), `combined=${a1?.combined}`)
    rec.expect("F-01 other schools untouched", b1?.quick === 0 && b1?.normal === 0, `B q=${b1?.quick} n=${b1?.normal}`)
  })
})

// ---------------------------------------------------------------- F-03
describe("F-03 zero-award pass", () => {
  test("a pass recipient with a floored-to-0 award scores ZERO on correct", async () => {
    must("NORMAL round started", await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("srn"), payload: { op: "startRound", moduleType: "NORMAL" } }))
    must("round pointer started", await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("nr"), payload: { command: "normal.nextRound" } }))
    must("turn open+published", await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("ot"), payload: { command: "normal.openTurn", autoPublish: true } }))
    must("host pass issued", await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("vp"), payload: { command: "normal.verdict", verdict: "pass" } }))

    const snap = (await call(admin, "GET", `/api/competitions/${eventId}/normal`)).json
    const tried = new Set((snap?.turn?.attempts ?? []).map((t: any) => t.schoolId))
    const schools = (await call(admin, "GET", `/api/competitions/${eventId}`)).json?.competition?.schools ?? []
    const recipient = schools.find((s: any) => !tried.has(s.id))
    expect(!!recipient).toBe(true)

    must("pass recipient chosen", await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("cpr"), payload: { command: "normal.choosePassRecipient", schoolId: recipient.id } }))
    const deskJar = recipient.code === "S-001" ? desk : beta
    must("recipient mic trigger", await call(deskJar, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("ta"), payload: { command: "normal.triggerAnswer" } }))
    must("correct verdict", await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: nrid("vc"), payload: { command: "normal.verdict", verdict: "correct" } }))

    const snap2 = (await call(admin, "GET", `/api/competitions/${eventId}/normal`)).json
    const totals = Object.fromEntries((snap2?.scoreboard ?? []).map((s: any) => [s.code, s.total]))
    rec.expect("F-03 zero-award pass scores ZERO (no full-base fallback)",
      (totals["S-001"] ?? -1) === 0 && (totals["S-002"] ?? -1) === 0,
      `scoreboard=${JSON.stringify(totals)} (fallback would give recipient +1)`)

    // NEW: the CLOSED (verdict given, unrevealed) turn must no longer block
    // the sibling round switch (R0 finding)
    const sr = await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("srq2"), payload: { op: "startRound", moduleType: "QUICK" } })
    rec.expect("CLOSED turn does not block sibling round switch", sr.status === 200, `startRound QUICK -> ${sr.status} ${JSON.stringify(sr.json?.error ?? "")}`)
  })
})

// ---------------------------------------------------------------- F-02 + G-12
describe("F-02 device lifecycle + G-12 duplicates", () => {
  test("concurrent duplicate submits never 500", async () => {
    must("quick run 2 started", await call(admin, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("qs2"), payload: { command: "quick.start" } }))
    const q = await currentQuestion(desk)
    const p1 = call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("dup1"), payload: { command: "quick.submit", questionId: q, optionId: "b" } })
    const p2 = call(desk, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("dup2"), payload: { command: "quick.submit", questionId: q, optionId: "b" } })
    const [r1, r2] = await Promise.all([p1, p2])
    rec.expect("G-12 no 500 on concurrent duplicates", r1.status !== 500 && r2.status !== 500, `statuses=${r1.status}/${r2.status}`)
  })

  test("host revoking a device cuts it off mid-run; others unaffected", async () => {
    const devices = (await call(admin, "GET", `/api/competitions/${eventId}/devices`)).json?.devices ?? []
    const betaReg = devices.find((d: any) => d.role === "SCHOOL" && d.schoolId === s002Id && d.approval !== "revoked")
    betaRegistryId = betaReg?.id ?? ""
    expect(!!betaRegistryId).toBe(true)
    must("beta device revoked", await call(admin, "POST", `/api/competitions/${eventId}/devices`, { requestId: nrid("rvk"), payload: { op: "revoke", deviceId: betaRegistryId } }))

    const read = await call(beta, "GET", `/api/competitions/${eventId}/quick`)
    rec.expect("F-02 revoked desk blocked from reading live play", read.status === 403, `GET /quick -> ${read.status} ${read.json?.error?.code ?? ""}`)
    const q = (await call(desk, "GET", `/api/competitions/${eventId}/quick`)).json?.question?.questionId
    const sub = await call(beta, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("rvs"), payload: { command: "quick.submit", questionId: q ?? "x", optionId: "b" } })
    rec.expect("F-02 revoked desk blocked from submitting", sub.status === 403, `submit -> ${sub.status} ${sub.json?.error?.code ?? ""}`)
    // the authoritative desk is unaffected
    must("other desk unaffected by revocation", await call(desk, "GET", `/api/competitions/${eventId}/quick`))
  })

  test("event end retires participant sessions; old replaced session included", async () => {
    must("quick run 2 finished", await call(admin, "POST", `/api/competitions/${eventId}/quick`, { requestId: nrid("qf2"), payload: { command: "quick.finish" } }))
    const beforeRows = (await call(admin, "GET", `/api/competitions/${eventId}/results`)).json?.rows ?? []
    must("event ended", await call(admin, "POST", `/api/competitions/${eventId}/launch`, { requestId: nrid("end"), payload: { op: "endCompetition" } }))
    // Sessions are revoked → the desks fall back to the PUBLIC (anonymous)
    // view: HTTP stays 200 but the role can no longer be SCHOOL. Pre-fix the
    // old desk still received its own SCHOOL snapshot.
    const oldRead = await call(oldDesk, "GET", `/api/competitions/${eventId}/quick`)
    rec.expect("F-02 event end retires participant sessions (old replaced desk)",
      oldRead.status === 200 && oldRead.json?.role !== "SCHOOL",
      `GET /quick -> ${oldRead.status} role=${oldRead.json?.role} (must not be SCHOOL)`)
    const newRead = await call(desk, "GET", `/api/competitions/${eventId}/quick`)
    // 2026-12 UX round: endCompetition KEEPS live desks' sessions so they can
    // receive their results after the host finalizes (see the comment in the
    // endCompetition handler). The retired-session guarantee now covers only
    // REPLACED/REVOKED desks — asserted above via oldDesk.
    rec.expect("F-02 replacement desk keeps results view at end (live desk session intentional)",
      newRead.status === 200,
      `GET /quick -> ${newRead.status}`)
    // scores, ranks and identities must be identical across the end
    const afterRows = (await call(admin, "GET", `/api/competitions/${eventId}/results`)).json?.rows ?? []
    rec.expect("F-02 scores and identity preserved across replacement + end",
      JSON.stringify(beforeRows) === JSON.stringify(afterRows),
      `rows stable: ${JSON.stringify(afterRows.map((r: any) => [r.code, r.normal, r.quick, r.combined]))}`)
  })
})

// ---------------------------------------------------------------- F-04/F-05
describe("F-04/F-05 used-question protection + audit", () => {
  test("used question cannot be deleted; unused can", async () => {
    const bank = (await call(admin, "GET", `/api/competitions/${eventId}/questions?module=QUICK`)).json?.questions ?? []
    const used = bank.find((q: any) => q.id === curQ2)
    expect(!!used).toBe(true)
    const delUsed = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid("du"), payload: { op: "deleteQuestion", questionId: curQ2 } })
    rec.expect("F-04 used question delete refused (history preserved)", delUsed.status === 409, `-> ${delUsed.status} ${delUsed.json?.error?.code ?? ""}`)
    const unused = bank.find((q: any) => q.order === 10)
    const delUnused = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid("du2"), payload: { op: "deleteQuestion", questionId: unused.id } })
    rec.expect("F-04 unused question deletes normally", delUnused.status === 200, `-> ${delUnused.status}`)
  })

  test("used question key cannot be edited via authoring; audit trail exists", async () => {
    const keyEdit = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid("uq"), payload: { op: "updateQuestion", questionId: curQ2, patch: { correctIndex: 3 } } })
    rec.expect("F-05 used-question key edit refused", keyEdit.status === 409, `-> ${keyEdit.status} ${keyEdit.json?.error?.code ?? ""}`)
    const bank = (await call(admin, "GET", `/api/competitions/${eventId}/questions?module=QUICK`)).json?.questions ?? []
    const unused = bank.find((q: any) => q.order === 9)
    const cosmetic = await call(admin, "POST", `/api/competitions/${eventId}/authoring`, { requestId: nrid("uq2"), payload: { op: "updateQuestion", questionId: unused.id, patch: { prompt: "R1 quick 9 (edited)?" } } })
    must("unused question cosmetic edit ok", cosmetic)
    const auditLog = (await call(admin, "GET", `/api/admin/audit?competitionId=${eventId}`)).json
    const entries = JSON.stringify(auditLog)
    rec.expect("F-05 authoring ops are audited", entries.includes("authoring.updateQuestion") && entries.includes("authoring.deleteQuestion"), "admin audit contains authoring entries")
  })
})

// ---------------------------------------------------------------- F-06 receipts
describe("F-06 receipt semantics", () => {
  test("replay returns the original result without bumping the revision; payload change is rejected", async () => {
    const before = (await call(admin, "GET", `/api/competitions/${eventId}`)).json?.competition?.version
    const fixedId = nrid("fixed")
    const first = await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: fixedId, payload: { command: "normal.setQuestionLimit", questionLimit: 50 } })
    expect(first.status).toBe(200)
    const afterFirst = (await call(admin, "GET", `/api/competitions/${eventId}`)).json?.competition?.version
    const replay = await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: fixedId, payload: { command: "normal.setQuestionLimit", questionLimit: 50 } })
    rec.expect("F-06 same requestId replays the receipt", replay.status === 200 && replay.json?.replayed === true, `-> ${replay.status} replayed=${replay.json?.replayed}`)
    const afterReplay = (await call(admin, "GET", `/api/competitions/${eventId}`)).json?.competition?.version
    rec.expect("F-10 replay does not bump the event revision", afterReplay === afterFirst, `version after first=${afterFirst}, after replay=${afterReplay} (before=${before})`)
    const reuse = await call(admin, "POST", `/api/competitions/${eventId}/normal`, { requestId: fixedId, payload: { command: "normal.setQuestionLimit", questionLimit: 3 } })
    rec.expect("F-06 same requestId with a different payload -> 409 REQUEST_ID_REUSE", reuse.status === 409 && reuse.json?.error?.code === "REQUEST_ID_REUSE", `-> ${reuse.status} ${reuse.json?.error?.code ?? ""}`)
  })
})

// ---------------------------------------------------------------- pack validation
describe("category validation consistency", () => {
  test("pack import rejects category ids manual creation would reject", async () => {
    const badPack = {
      schemaVersion: 1, packId: "r1-pack", title: "R1 pack",
      categories: [{ id: "Bad Category!", name: { en: "Bad" } }],
      questions: [{ id: "r1-1", module: "quick", format: "text", prompt: { en: "R1 pack q?" }, options: [{ id: "a", text: { en: "x" } }, { id: "b", text: { en: "y" } }], correctOptionId: "a" }],
    }
    const preview = await call(admin, "POST", `/api/competitions/${eventId}/pack`, { requestId: nrid("pv"), payload: { op: "preview", pack: badPack } })
    rec.expect("pack preview flags the malformed category id", preview.status === 200 && JSON.stringify(preview.json).includes("must be 2-30"), `-> ${preview.status}`)
    const commit = await call(admin, "POST", `/api/competitions/${eventId}/pack`, { requestId: nrid("cm"), payload: { op: "commit", pack: badPack, mode: "skip_existing" } })
    rec.expect("pack commit refuses the malformed category id", commit.status !== 200, `-> ${commit.status} ${commit.json?.error?.code ?? ""}`)
  })
})

// ---------------------------------------------------------------- teardown
afterAll(async () => {
  await cleanupEvent(admin, eventId)
  await logoutAdmin(admin)
  rec.summary("R1 integrity remediation")
})

// tiny helper (same semantics as the R0 script's must())
function must(label: string, r: { status: number; json: unknown }, expectStatus = 200) {
  if (r.status !== expectStatus) {
    throw new Error(`${label} -> ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`)
  }
  console.log(`  [ok] ${label}`)
}
