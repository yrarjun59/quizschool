// ---------------------------------------------------------------------------
// tests/engine/engine-scoring.test.ts — PURE / near-pure unit tests against
// the PRODUCTION engine modules in src/lib/server/. No DB writes, no HTTP.
//
// "server-only" is a React marker package whose default entry throws outside
// a server-component environment; the engine modules import it purely as a
// marker, so we stub it (empty module) BEFORE dynamically importing the real
// production code. Everything under test below is the actual shipped logic —
// nothing is re-implemented here.
//
// Behaviours that live inline inside DB-bound functions (negative-marking
// magnitude clamping in normal-engine recordVerdict / results computeResults,
// ledger aggregation, SIBLING_ROUND_ACTIVE guard in the launch route) have no
// extractable pure function — they are covered end-to-end by
// tests/integration/full-flow.test.ts (see the report).
// ---------------------------------------------------------------------------
import { mock, describe, test, expect } from "bun:test"

mock.module("server-only", () => ({}))

const { passAwardFor, attemptSecondsFor, RULE_FIELD_KEYS, QUICK_RULE_KEYS, STANDARD_POLICY } =
  await import("../../src/lib/server/ruleset")
const { canTransition, isPlatformAdmin, DomainError } = await import("../../src/lib/server/competition")
const { csvEscape, resultsCsv } = await import("../../src/lib/server/results")
const { defaultQuickConfig } = await import("../../src/lib/server/quick-engine")
const { TURN_STATES } = await import("../../src/lib/server/normal-engine")

// ------------------------------------------------------------- pass awards

describe("ruleset.passAwardFor — pass scoring model", () => {
  test("ordinal 0 (the direct attempt) gets the FULL base points + full timer", () => {
    const r = passAwardFor({ passAwardModel: "fixed_half", directSeconds: 30 }, 10, 0)
    expect(r.points).toBe(10)
    expect(r.seconds).toBe(30)
  })

  test("fixed_half: pass recipient earns floor(base/2)", () => {
    expect(passAwardFor({ passAwardModel: "fixed_half" }, 10, 1).points).toBe(5)
    expect(passAwardFor({ passAwardModel: "fixed_half" }, 10, 2).points).toBe(5)
    expect(passAwardFor({ passAwardModel: "fixed_half" }, 7, 1).points).toBe(3) // floor(3.5)
  })

  test("progressive_halving: floor(base / 2^ordinal)", () => {
    const rules = { passAwardModel: "progressive_halving" as const }
    expect(passAwardFor(rules, 10, 1).points).toBe(5)
    expect(passAwardFor(rules, 10, 2).points).toBe(2) // floor(2.5)
    expect(passAwardFor(rules, 10, 3).points).toBe(1) // floor(1.25)
  })

  test("zero model: passes score nothing at any ordinal", () => {
    expect(passAwardFor({ passAwardModel: "zero" }, 10, 1).points).toBe(0)
    expect(passAwardFor({ passAwardModel: "zero" }, 10, 3).points).toBe(0)
  })

  test("pass award can never be NEGATIVE (magnitude floor at 0)", () => {
    // even with a nonsensical negative base, a pass never subtracts points
    expect(passAwardFor({ passAwardModel: "fixed_half" }, -10, 1).points).toBe(0)
    expect(passAwardFor({ passAwardModel: "progressive_halving" }, -10, 2).points).toBe(0)
  })

  test("seconds follow the halving timer chain (30/10 policy: 15 then min 10)", () => {
    const rules = { passAwardModel: "fixed_half" as const, directSeconds: 30, minimumTimerSeconds: 10 }
    expect(passAwardFor(rules, 10, 1).seconds).toBe(15)
    expect(passAwardFor(rules, 10, 2).seconds).toBe(10) // floor(15/2)=7 clamped to min
    expect(passAwardFor(rules, 10, 5).seconds).toBe(10)
  })
})

// ---------------------------------------------------------- timer math

describe("ruleset.attemptSecondsFor — time distribution", () => {
  test("first participant gets the FULL timer (never below minimum)", () => {
    expect(attemptSecondsFor({ directSeconds: 30, minimumTimerSeconds: 10 }, 0)).toBe(30)
    expect(attemptSecondsFor({ directSeconds: 5, minimumTimerSeconds: 40 }, 0)).toBe(40) // min wins
  })

  test("each subsequent participant halves, floored at the minimum (30→15→10)", () => {
    const rules = { directSeconds: 30, minimumTimerSeconds: 10 }
    expect(attemptSecondsFor(rules, 0)).toBe(30)
    expect(attemptSecondsFor(rules, 1)).toBe(15)
    expect(attemptSecondsFor(rules, 2)).toBe(10) // 7 ≤ min
    expect(attemptSecondsFor(rules, 3)).toBe(10)
  })

  test("5s direct / 3s min chain: ordinal 1 collapses to the 3s minimum", () => {
    const rules = { directSeconds: 5, minimumTimerSeconds: 3 }
    expect(attemptSecondsFor(rules, 0)).toBe(5)
    expect(attemptSecondsFor(rules, 1)).toBe(3) // floor(5/2)=2 ≤ 3
    expect(attemptSecondsFor(rules, 4)).toBe(3)
  })

  test("the minimum timer never drops below 3 seconds", () => {
    expect(attemptSecondsFor({ directSeconds: 4, minimumTimerSeconds: 0 }, 2)).toBe(3)
    expect(attemptSecondsFor({ directSeconds: 4, minimumTimerSeconds: -5 }, 1)).toBe(3)
  })

  test("undecided rules fall back to the documented 30s/5s defaults", () => {
    expect(attemptSecondsFor({}, 0)).toBe(30)
    expect(attemptSecondsFor({}, 1)).toBe(15)
    expect(attemptSecondsFor({}, 4)).toBe(5)
  })
})

// ------------------------------------------------- rulebook approval gates

describe("ruleset field inventory (approval gate)", () => {
  test("RULE_FIELD_KEYS names exactly the 10 decided fields (6 Normal + 4 Rapid)", () => {
    expect(RULE_FIELD_KEYS).toEqual([
      "directSeconds",
      "minimumTimerSeconds",
      "passSeconds",
      "normalCorrect",
      "incorrectPenalty",
      "passAwardModel",
      "quickTotalSec",
      "quickQuestions",
      "quickCorrect",
      "quickWrong",
    ])
  })

  test("QUICK_RULE_KEYS are the four Rapid rulebook fields in editor order", () => {
    expect(QUICK_RULE_KEYS).toEqual(["quickTotalSec", "quickQuestions", "quickCorrect", "quickWrong"])
  })

  test("STANDARD_POLICY: penalties default to 0 (never negative awards)", () => {
    expect(STANDARD_POLICY.incorrectPenalty).toBe(0)
    expect(STANDARD_POLICY.timeoutPenalty).toBe(0)
    expect(STANDARD_POLICY.quickWrong).toBe(0)
    expect(STANDARD_POLICY.normalCorrect).toBe(10)
    expect(STANDARD_POLICY.passAwardModel).toBe("fixed_half")
    expect(STANDARD_POLICY.quickTotalSec).toBe(120)
    expect(STANDARD_POLICY.quickQuestions).toBe(20)
  })
})

// ------------------------------------------------------ lifecycle machine

describe("competition.canTransition — lifecycle state machine", () => {
  test("the happy path draft→…→archived is walkable step by step", () => {
    const path = ["draft", "prepared", "lobby", "running", "paused", "running", "finished", "finalized", "released", "archived"]
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i], path[i + 1])).toBeTrue()
    }
  })

  test("a finished event can release directly without the legacy finalize step", () => {
    expect(canTransition("finished", "released")).toBeTrue()
  })

  test("skipping states is refused (draft cannot jump to running)", () => {
    expect(canTransition("draft", "running")).toBeFalse()
    expect(canTransition("lobby", "finished")).toBeFalse()
    expect(canTransition("prepared", "running")).toBeFalse()
  })

  test("terminal states are terminal", () => {
    for (const dead of ["archived", "aborted"]) {
      expect(canTransition(dead, "draft")).toBeFalse()
      expect(canTransition(dead, "running")).toBeFalse()
      expect(canTransition(dead, "released")).toBeFalse()
    }
    expect(canTransition("finished", "running")).toBeFalse()
  })

  test("unknown lifecycle values never transition (safe default)", () => {
    expect(canTransition("bogus", "draft")).toBeFalse()
    expect(canTransition("draft", "bogus")).toBeFalse()
  })
})

describe("competition.isPlatformAdmin — single-admin seat role check", () => {
  test("OWNER only counts with canProvision; STAFF always counts", () => {
    expect(isPlatformAdmin({ platformRole: "OWNER", canProvision: true })).toBeTrue()
    expect(isPlatformAdmin({ platformRole: "OWNER", canProvision: false })).toBeFalse()
    expect(isPlatformAdmin({ platformRole: "OWNER" })).toBeFalse() // canProvision defaults off
    expect(isPlatformAdmin({ platformRole: "STAFF" })).toBeTrue()
    expect(isPlatformAdmin({ platformRole: "STAFF", canProvision: false })).toBeTrue()
  })

  test("participant roles and anonymous callers are never platform admins", () => {
    expect(isPlatformAdmin({ platformRole: "SCHOOL" })).toBeFalse()
    expect(isPlatformAdmin({ platformRole: "JUDGE" })).toBeFalse()
    expect(isPlatformAdmin({ platformRole: "PRESENTER" })).toBeFalse()
    expect(isPlatformAdmin(null)).toBeFalse()
    expect(isPlatformAdmin(undefined)).toBeFalse()
  })
})

describe("competition.DomainError — engine error contract", () => {
  test("carries code + HTTP status for the API layer", () => {
    const e = new DomainError("SIBLING_ROUND_ACTIVE", "busy", 409)
    expect(e.code).toBe("SIBLING_ROUND_ACTIVE")
    expect(e.status).toBe(409)
    expect(e.message).toBe("busy")
    expect(e).toBeInstanceOf(Error)
  })
})

// ------------------------------------------------------- normal turn states

describe("normal-engine.TURN_STATES — state value validation", () => {
  test("declares the full server-authoritative turn lifecycle, in order", () => {
    expect([...TURN_STATES]).toEqual([
      "TURN_PREP",
      "SELECTION_OPEN",
      "SELECTED",
      "PUBLISHED",
      "ANSWERING",
      "ADJUDICATION",
      "PASS_PENDING",
      "CLOSED",
      "REVEALED",
    ])
  })

  test("state values are unique (no aliasing that would break guards)", () => {
    expect(new Set(TURN_STATES).size).toBe(TURN_STATES.length)
  })
})

// ------------------------------------------------------ rapid run defaults

describe("quick-engine.defaultQuickConfig — Rapid run defaults", () => {
  test("stock config: 20 questions, 120s shared timer, 10/0 scoring, no shuffle", () => {
    expect(defaultQuickConfig()).toEqual({
      questionCount: 20,
      durationSec: 120,
      correctPoints: 10,
      wrongPoints: 0,
      shuffleOptions: false,
    })
  })
})

// ------------------------------------------------------------- results CSV

describe("results.csvEscape — CSV formula-injection protection", () => {
  test("neutralizes spreadsheet formula prefixes with a leading quote", () => {
    expect(csvEscape("=1+1")).toBe(`"'=1+1"`)
    expect(csvEscape("+SUM(A1)")).toBe(`"'+SUM(A1)"`)
    expect(csvEscape("-2")).toBe(`"'-2"`)
    expect(csvEscape("@cmd")).toBe(`"'@cmd"`)
    expect(csvEscape("\tTAB")).toBe(`"'\tTAB"`)
    expect(csvEscape("\rCR")).toBe(`"'\rCR"`)
  })

  test("doubles embedded quotes; plain values pass through untouched", () => {
    expect(csvEscape('he said "hi"')).toBe(`"he said ""hi"""`)
    expect(csvEscape("St. Xavier's School")).toBe(`"St. Xavier's School"`)
    expect(csvEscape("S-001")).toBe(`"S-001"`)
  })
})

describe("results.resultsCsv — export layout", () => {
  const rows = [
    { schoolId: "s2", code: "S-002", name: "Green Hill", normal: 15, quick: -1, combined: 14, rank: 1 },
    { schoolId: "s1", code: "S-001", name: "Blue Peak", normal: 2, quick: 10, combined: 12, rank: 2 },
  ]

  test("meta header + rank table, UTF-8 BOM + CRLF line endings", () => {
    const csv = resultsCsv(rows, { event: "QA Cup", date: "2026-01-01", revision: 3, note: "n" })
    expect(csv.startsWith("\uFEFF")).toBeTrue()
    expect(csv).toContain("Event,\"QA Cup\"")
    expect(csv).toContain("Result revision,3")
    expect(csv).toContain("Rank,School code,School name,Normal,Quick,Combined")
    expect(csv).toContain('1,"S-002","Green Hill",15,-1,14')
    expect(csv).toContain('2,"S-001","Blue Peak",2,10,12')
    expect(csv.includes("\r\n")).toBeTrue()
  })

  test("per-category matrix appends attempts/correct and points sections", () => {
    const matrix = {
      categories: ["Science", "Uncategorised"],
      bySchool: {
        s1: [
          { category: "Science", attempts: 2, correct: 1, points: 8 },
          { category: "Uncategorised", attempts: 1, correct: 1, points: 10 },
        ],
      },
    }
    const csv = resultsCsv(rows, { event: "E", date: "d", revision: 1, note: "n" }, matrix as any)
    expect(csv).toContain("Per-category breakdown")
    expect(csv).toContain('School code,"Science","Uncategorised"')
    expect(csv).toContain('"S-001",1/2,1/1') // correct/attempts per category
    expect(csv).toContain("Per-category points")
    expect(csv).toContain('"S-001",8,10')
  })
})
