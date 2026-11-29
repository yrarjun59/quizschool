# Regression Test Report (post-remediation)

**Date:** 2026-11-29 · **All runs against the isolated production standalone
(127.0.0.1:3100, synthetic DB) unless noted.** The owner's working server on
:3000 was separately smoke-tested (door 200 / landing 200 / site JSON) after
receiving the hardened build.

## Gates (all executed in this remediation)

| Gate | Command | Result |
|---|---|---|
| TypeScript (now also enforced by the build) | `bunx tsc --noEmit` | **0 errors** (tsconfig gained `bun-types`; `examples/` excluded) |
| Lint | `bun run lint` | exit 0, zero output |
| Production build | `bun run build` | exit 0, all routes, typecheck enforced |
| Full regression suite | `QS_TEST_BASE=…3100 bun test tests/` | **80 pass / 0 fail** (114 expect() calls, 5 files, 37–40 s) |
| R1 integrity suite alone | `bun test tests/integration/integrity-remediation.test.ts` | **10 pass / 0 fail, 22/22 named checks** |
| Solo per-file confirmations | full-flow / poll-sync / integrity | 28/28 · 8 files' 39/39 · 22/22 |

## Suite inventory (80 tests = 70 original + 10 new)

| File | Tests | Coverage added by R1 |
|---|---|---|
| `tests/engine/engine-scoring.test.ts` | 28 | (unchanged — pure scoring/state law) |
| `tests/unit/poll-rhythm.test.ts` | 6 | (unchanged — cadence/backoff) |
| `tests/integration/full-flow.test.ts` | 28 | (unchanged — lifecycle regression; re-verified green after R1/R2) |
| `tests/realtime/poll-sync.test.ts` | 8 | (unchanged — propagation/reconnect/presence) |
| **`tests/integration/integrity-remediation.test.ts`** | **10** | **NEW — 22 named checks:** F-01 baseline + double-correction isolation + combined identity; F-03 zero-award pass; F-02 lobby replacement → mid-run revocation (read+submit 403) → end-of-event session retirement + byte-identical rows; F-04 used/unused delete; F-05 used-key edit refusal + authoring audit presence; F-06 replay/reuse/no-bump; G-12 no-500; CLOSED-turn isolation; pack category-id consistency |

## Known-environment notes

1. **Single-admin seat:** the seat lock behaves as specified — my own
   consecutive admin logins 409 for the 120 s freshness window. `loginAdmin`
   serializes; standalone scripts must wait the window out.
2. **Leftover `running` events** block `delete` (by design) AND the global
   sign-out lock — crashed test runs must be aborted/deleted before the
   suite's logout checks pass. A cleanup helper now exists in the R0 script;
   suite files self-clean.
3. bun's default per-test timeout is 5 s — the integrity setup test carries
   an explicit 120 s timeout.
4. Dev-mode caveat (unchanged): same-instant submit storms can head-of-line
   block in dev only; the event-day gate is the production standalone
   (all results above are from the standalone).
5. One flake vector observed once during parallel-suite debugging: two
   simultaneous suite invocations competing for the seat — operator error,
   not a product defect.

## Pre/post summary per repaired defect (details in R1/R2 reports)

| Defect | Before (R0 evidence) | After (this suite) |
|---|---|---|
| F-01 | A normal = +5 after two corrections | normal = 0; quick recomputed vs final key |
| F-02 | replaced desk read+played for 12 h | 403 mid-run; sessions retired at end |
| F-03 | zero-award pass → +1 | +0 (explicit zero honored) |
| F-04 | used question delete erased answers | 409 QUESTION_HAS_HISTORY |
| F-05 | silent key edit, zero audit | 409 QUESTION_USED; audit rows present |
| F-06 | store-after-exec receipts | reserve-before-exec; replay + reuse covered |
| F-10 | replay bumped revision | no bump (version 38 → 38) |
| G-12 | possible P2002→500 | mapped 409; concurrent pair 200/409 |
| CLOSED-turn check | blocked sibling switch | 200 (fix) |
| Secret fallback / ts bypass / no migrations | present | fail-closed; build typechecks; baseline + proven resolve |
