# 10 — Test Coverage & Evidence

## 1. Executed on this machine (2026-11-29 baseline, dev server :3000)

| Check | Result |
|---|---|
| `bun test tests/` | **70 pass / 0 fail** (99 expect() calls, 4 files, 89.2 s) |
| `bun run lint` | exit 0, zero output |
| `bun run build` | exit 0, all routes, 73 s |
| standalone boot + smoke | 200s on /, /join, /display, /api/site, /api/auth/door |

## 2. What the 70 tests actually verify (read in full)

**Engine unit (28, `engine-scoring.test.ts`) — pure functions only:**
passAwardFor (ordinals, models, negative floor), attemptSecondsFor (halving
chain, minimums, defaults), RULE_FIELD_KEYS/QUICK_RULE_KEYS inventory,
STANDARD_POLICY invariants, lifecycle canTransition (happy path, no-skip,
terminal, unknown), isPlatformAdmin seat logic, DomainError contract,
TURN_STATES declaration, defaultQuickConfig, csvEscape/resultsCsv layout.
**Not covered (file header admits): inline DB-bound logic** — the
recordVerdict penalty clamp/fallback (F-03 lives here), computeResults
aggregation (F-01 lives here), SIBLING_ROUND_ACTIVE (integration covers it).

**Client unit (6, `poll-rhythm.test.ts`):** cadence math — visible/hidden,
401 backoff, non-401 errors, auth-lost classification.

**Integration (~20, `full-flow.test.ts`, real HTTP + live server, QA-*
events, self-cleaning):** seat lock both directions; event CRUD; roster;
authoring + publish-all; ruleset write→approve (BUG-09-era g8a–d draft
redemption); approvals incl. NOT_ALL_REGISTERED force; prepare→lobby;
code-only joins + duplicate 401 + leave; start gates (APPROVALS_MISSING,
RULES_NOT_APPROVED, CHECKLIST_INCOMPLETE, NOT_ALL_READY); Normal turns
t1–t7 (publish deadline, −2 magnitude, +10, PASS_PENDING +5, timeout
auto-pass chain); SIBLING_ROUND_ACTIVE both directions + sibling snapshot
blanking; Rapid (+10/−1, STALE_QUESTION, post-deadline 409); results exact
ledger math incl. negatives + ties; release rev1; CSV 200; delete + zero
orphan dev-* accounts (l3); admin seat released.

**Realtime (8, `poll-sync.test.ts`):** question/score propagation ≤2 poll
cycles, projector reflects without session, disconnect/reconnect without
loss, rotation continues, heartbeats surface as connected on host health.

## 3. What is NOT verified by the suite (honest list)

1. Wrong-key correction end-to-end (computeResults interplay) — **F-01
   hides exactly here**; no test corrects a key then re-computes.
2. Zero-award pass verdict (F-03) — needs normalCorrect=1.
3. Device revocation/replacement while a run is live (F-02).
4. Question deletion/update after answers exist (F-04/F-05a).
5. Any capacity/load behaviour (suite ≤5 simulated clients; `tests/local-only/`
   harness is MISSING from this export — G-10).
6. Offline golden path, backup/restore, AP interruption (documented drills,
   never executed here).
7. Browser-level UI (agent-browser rounds were executed in GLM; no runnable
   browser suite ships in-tree — `tests/e2e/README.md` documents the manual
   approach).
8. Media upload/Range + pack import live (PNE-07; spot-verified only).

## 4. Test quality observations

- Good: production modules imported (no re-implementations); Origin header
  + cookie jars exercised; seat serialized; QA-* cleanup even on failure
  (`cleanupEvent`, `anyQaEvents` final check); exact-arithmetic assertions.
- Gaps: no property/fuzz on the scoring law; no concurrency test for
  same-school parallel submits (only different-request duplicates); no
  correction test; deterministic-time testing absent (timers use real
  short waits).

## 5. Reproducible commands

```bash
bun run dev            # terminal 1 (server must be running)
bun test tests/        # terminal 2 — gate: zero failures
bun run test:unit      # engine + unit only
bun run test:api       # integration + realtime
bun run lint
```
