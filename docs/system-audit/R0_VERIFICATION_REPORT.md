# R0 — Verification Report (empirical reproduction on an isolated stack)

**Date:** 2026-11-29 · **Executor:** remediation agent
**Environment (per owner directive — fully isolated):**

| Item | Value |
|---|---|
| Server | native production standalone (`bun .next/standalone/server.js`), bound **127.0.0.1:3100** (loopback only), separate process — the owner's live server on :3000 was never touched |
| Database | `/tmp/qs-r0/audit.db` — fresh synthetic schema via `prisma db push`, seeded 3 accounts (`scripts/seed.ts`); the bundled `db/custom.db` was **not read-write touched** by any test |
| Media | `/tmp/qs-r0/media` (temporary dir) |
| Secrets | random per-run `ACCESS_CODE_SECRET`/`AUTH_SECRET` generated into /tmp (not committed anywhere) |
| Script | `/tmp/qs-r0/r0-verify.ts` — reviewed and adapted before execution per directive; every setup step asserts status; independent hand-computed oracles; self-cleaning (event deleted at end) |

**Script review notes (before execution):** the initially queued draft
(`qs-audit-verify.ts`) had three contract errors found during review/dry-runs —
ruleset ops take `patch`/`book` (not `values`/`which`); the start gate needs
≥10+10 published questions (draft created 4+4); `generateSchoolCodes` lives on
the **/schools** route (draft posted to /codes → UNKNOWN_OP). Also fixed: the
desk must submit its *current* question from its own snapshot (per-school
permutation), and event deletion is `DELETE /api/competitions` with `{id}`.
Two script defects were mine, two were undocumented contracts — all recorded.

## Results

### F-01 Quick-key correction leaks into Normal totals — **CONFIRMED (reproduced twice)**

| Step | A quick (expected) | A quick (actual) | A normal (expected) | A normal (actual) |
|---|---:|---:|---:|---:|
| baseline (Q1 correct +10, Q2 wrong −5, 2 passes) | +5 | **+5** | 0 | **0** |
| correction 1 (key b→a: Q2 wrong→correct, +10) | +15 | — | 0 | — |
| correction 2 (key a→c: Q2 correct→wrong, −10) | +5 | **+5** | 0 | **+5** |

After two corrections (net correction delta +10−10 = 0 on Quick, correctly
recomputed against the final key) the **Normal total gained +5** — exactly the
sum of the `correction_replacement` ScoreFact rows (+10, then −5) that
`computeResults` sums into Normal (`kind: { not: "correction_reversal" }`,
`src/lib/server/results.ts:66`), while Quick totals are separately recomputed
from responses + the final key. Combined score double-counts the correction.
Other schools unaffected (B stayed 0/0).

### F-03 Zero-award pass scores full base — **CONFIRMED (reproduced twice)**

Rulebook `normalCorrect: 1`, `passAwardModel: fixed_half` → pass award
floor(1/2) = **0**. Host pass → recipient chosen → recipient mic trigger →
verdict `correct` → **recipient scored +1 (full base), owner 0**. Expected
recipient +0. Cause: `attempt.pointsDelta || basePoints` treats the explicit
0 as missing (`src/lib/server/normal-engine.ts:779`).

### F-02 revoked/replaced device authorization — **partially confirmed (baseline captured)**

Live-replacement scenario (lobby phase): re-issued bound code redeemed by a
new browser session.

- OLD session `participant.setReady` after replacement: **403 NO_LEASE** ✓
  (the one path that IS lease-bound).
- OLD session `GET /quick` while the event plays: **HTTP 200** — the replaced
  desk still reads its school snapshot; the submit path has the same gap
  (membership-only check), so a replaced/revoked desk can keep **answering**
  until its 12 h cookie dies.
- OLD session `GET /quick` **after event end**: **HTTP 200** (sessions are
  not revoked at event end either).

### G-12 concurrent duplicate submit unmapped error — **NOT reproduced; stays a code-level risk**

Two concurrent same-school same-question submits (different requestIds):
observed **200/409** — the in-process mutex plus the current-question guard
resolved cleanly in this run. The unmapped-P2002 window (both pass the
pre-transaction STALE check, then the second insert hits
`@@unique(runId, schoolId, questionId)`) remains possible under tighter
timing; R1 adds the mapping as defense-in-depth.

### NEW finding (R0-discovered): CLOSED turn blocks sibling round switch

After a verdict the turn sits CLOSED until revealed. The launch
mode-isolation check treats any turn `state notIn ["REVEALED"]` as live work
(`src/app/api/competitions/[id]/launch/route.ts:342-349`) and refuses
`startRound` with the misleading message *"A Normal question is still
awaiting a verdict"*. The UI auto-advances (auto-reveal after 1.6 s) so
console users rarely hit it; API/scripts/tests do. Fix in R1: only
PUBLISHED/ANSWERING/ADJUDICATION/PASS_PENDING/SELECTED count as live.

### Operational findings recorded during R0 (no code change yet)

1. **Mid-event device replacement has no API path**: `generateSchoolCodes`
   refuses in `running` lifecycle and after the schoolsRegistered approval
   (REGISTRATION_CLOSED) — contradicting the Operator Guide's "re-issue the
   school's bound code" troubleshooting row. Walk-in pool codes DO work
   mid-event but create a *new* school slot. Owner decision queued
   (REMAINING_GAPS).
2. Leftover `running`-lifecycle test events are undeletable by design
   (delete refuses live events) — abort/finish first. Synthetic leftovers
   (`R0-VERIFY-4/5`) remain in the disposable audit DB, documented here.
3. The single-admin seat lock behaves exactly as documented — including
   blocking *my own* consecutive logins for the 120 s freshness window
   (observed 409s during debugging; worked around by serializing runs).

## Evidence artifacts

- Script (reviewed + final): `/tmp/qs-r0/r0-verify.ts`
- Full console output of the final green run: captured in this session log
  (final run: all `[ok]` setup steps; FAIL rows are the confirmed defects —
  expected pre-fix; post-fix run will flip them to PASS).
- Synthetic DB state after run: 0 competitions except two undeletable
  `running` leftovers from failed early dry-runs (documented above);
  disposable file.

R0 complete. Proceeding to R1 with this evidence as the before-state.
