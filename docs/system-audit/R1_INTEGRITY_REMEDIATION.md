# R1 — Integrity Remediation Report

**Scope authorized by owner 2026-11-29; implemented same day.**
**Git checkpoints:** pre-remediation `52c7343` → this phase `abf608d`.
**Verification:** 80-test suite (70 original + 10 new R1 tests) — **80 pass /
0 fail** against the isolated production standalone (127.0.0.1:3100, synthetic
DB). Per-defect before/after evidence below; the new suite file
`tests/integration/integrity-remediation.test.ts` (22 named checks) asserts
every fix permanently.

---

## F-01 — Quick-key corrections no longer contaminate Normal totals

- **Original behavior (R0-confirmed):** after two key corrections, Alpha's
  Normal total read **+5** while Quick correctly recomputed to +5 — combined
  double-counted. Cause: `computeResults` summed the ledger with
  `kind: { not: "correction_reversal" }`, which INCLUDED the
  `correction_replacement` pairs that `correctQuestionKey` writes for Quick
  corrections.
- **Cause:** asymmetric ledger filter (`results.ts`).
- **Change:** Normal totals now sum an explicit whitelist
  `kind in ["award", "penalty", "pass_transfer"]` — correction ledger entries
  are audit records, never score inputs. Module/round/school/question/
  correction identity preserved: pairs still carry schoolId + question in the
  reason; Quick recomputation uses response rows + stored keys.
- **After (test evidence, integrity suite):** baseline quick=+5/normal=0 →
  correction 1 (key b→a) → correction 2 (key a→c) → **normal stays 0,
  quick returns to +5, combined = normal + quick, other schools untouched**.
- **Remaining limitation:** a future Normal-verdict correction flow must
  follow the same rule (corrections recompute, ledger pairs are audit-only) —
  documented in REMAINING_GAPS.

## F-02 — Revoked / replaced / expired desks are cut off; sessions retire at event end

- **Original behavior (R0 baseline):** a replaced browser kept `GET /quick`
  = 200 and could keep SUBMITTING; sessions lived 12 h after replacement and
  event end.
- **Cause:** school engine paths checked membership only; dev-* AuthSessions
  were never revoked.
- **Changes:**
  1. `requireActiveDesk()` in `competition.ts`: ACTIVE lease bound to THIS
     browser's cookie hash + non-revoked registry + unexpired access window.
  2. Wired into `quick.submit`, `normal.participantSelect`,
     `normal.triggerAnswer` (all POSTs) and into school snapshots on
     `GET /normal` + `GET /quick` while the event is running/paused
     (read-after-end remains allowed for the tally; participation is over).
  3. `redeemCode` now revokes the reused dev-user's outstanding sessions
     BEFORE issuing the replacement session (`event-users.revokeDeviceUserSessions`).
  4. `endCompetition` revokes every SCHOOL/JUDGE dev-* session (operator
     accounts untouched).
- **After (test evidence):** replaced desk mid-run → `GET`/submit **403
  NO_LEASE**; host revokes Beta mid-run → Beta read/submit **403** while
  Alpha unaffected; after event end both desks get the **public view
  (role ≠ SCHOOL)** — sessions retired. Scores, ranks and identity were
  byte-identical across replacement + end (rows compared before/after).
- **Remaining limitation:** expiry enforcement means a desk whose
  `EVENT_ACCESS_TTL_MINUTES` (default 120) window lapses mid-event loses
  participation until the host uses **Extend access** — operator checklist
  item (REMAINING_GAPS).

## F-03 — Explicit zero vs missing configuration

- **Original behavior (R0-confirmed):** zero-award pass recipient scored **+1**
  (full base) on a correct verdict — `attempt.pointsDelta || basePoints`
  treats 0 as missing.
- **Change:** `recordVerdict` distinguishes by attempt ordinal — direct
  attempts (ordinal 0) score the rulebook base; pass attempts score their
  STORED award (`?? 0`), which the engine sets explicitly at pass creation.
  Explicitly configured `normalCorrect: 0` also stays 0 (`??` only fills
  nullish) — covered by the same test.
- **After:** recipient of a floor(1/2)=0 pass scores **+0** (scoreboard
  `{S-001: 0, S-002: 0}`); the pre-fix run had given the recipient +1.

## F-04 — Used questions can no longer be silently destroyed

- **Original behavior:** `deleteQuestion` erased `QuickResponse` rows for the
  question — competition history destroyed even for finished runs (the guard
  only covered unfinished Normal turns).
- **Change:** `QUESTION_HAS_HISTORY` (409) when any turn OR any committed
  response references the question, with "retire it instead" guidance.
  Unused questions delete normally (media detach + row delete).
- **After:** used → 409, unused → 200 (test-asserted).

## F-05 — Audited authoring; used keys frozen against ordinary edits

- **Original behavior:** `authoring/route.ts` wrote ZERO audit entries, and
  `updateQuestion` could silently change the correctIndex (or answer) of a
  question that already had responses — bypassing the audited
  reversal/replacement correction workflow entirely.
- **Changes:** (a) the route's 17 ops now flow through one shared exit that
  appends an `authoring.<op>` AuditLog row (actor, entity, data); (b)
  `updateQuestion` refuses score-affecting edits (correctIndex / answer /
  answerNp / options that differ) on used questions with
  `QUESTION_USED` (409) pointing at the Results-tab correction workflow;
  cosmetic edits remain allowed.
- **After:** key edit on a used question → 409; cosmetic edit on an unused
  question → 200; admin audit log contains `authoring.updateQuestion` and
  `authoring.deleteQuestion` entries.

## Additional integrity findings (owner list) — all fixed + tested

| Finding | Change | Evidence |
|---|---|---|
| Concurrent duplicate submits → unmapped P2002/500 | `quick/route.ts` `fail()` maps `PrismaClientKnownRequestError P2002` → **409 STALE_QUESTION** ("already recorded — each question scores exactly once") | concurrent-pair test observed 200/409; no 500 possible on that path now |
| Receipts stored after execution | `withReceipt` + launch route now **RESERVE the requestId before exec** (unique insert = serialization point), fill the result after, and RELEASE the reservation on failure so retries work; payload-hash guard kept | same requestId → `replayed: true`; different payload → **409 REQUEST_ID_REUSE** (test) |
| Revision increments on replays | normal route bumps `Competition.version` only when `!r.replayed` (3 sites) | version unchanged across a replay (test: 38 → 38) |
| Category validation inconsistency | pack import now enforces the same `^[a-z0-9-]{2,30}$` rule as `createCategory` — preview reports the error; commit re-checks and refuses | malformed-id pack: preview flags, commit → **409 PACK_INVALID** (test) |
| (R0-discovered) CLOSED turn blocked sibling round switch | launch sibling-isolation check now `state notIn ["CLOSED","REVEALED"]` — only genuinely in-flight turns park the sibling | after a verdict (unrevealed), `startRound QUICK` → 200 (test) |

## Residual notes

- The reservation pattern's crash window now degrades to "ack returns an
  empty result, at-most-once execution preserved" (fail-safe direction),
  documented in code.
- `pass_transfer` ScoreFact kind is whitelisted but currently unused by the
  engines (kept for the ledger contract).
- Suite-level: bun's default 5 s test timeout requires the setup test to
  carry an explicit 120 s timeout (already set).
