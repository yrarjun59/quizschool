# 00 — Executive Summary

**Date:** 2026-11-29 · **Audited tree:** this codebase (GLM lineage,
Batch 18) · **Mode:** understanding/inspection/verification only (brief
§18) — no code, schema, or data was modified.

## Overall status

QuizSchool is a **genuinely working, well-structured local competition
platform** with a real regression suite, proven build, offline-clean
dependency profile and an unusually honest documentation trail. The
baseline on this machine passed every gate (70/70 tests, lint, production
build, standalone serving). It is **not yet event-ready**: three
integrity defects (one shared with — and previously fixed in — the parallel
SDisk lineage), a device-revocation gap, and the complete absence of
capacity/load evidence stand between the current state and a trusted first
event.

## Headline findings (full register: 14_GAP_ANALYSIS)

- **F-01 (P0)** Quick wrong-key correction double-counts: its ledger
  replacement entries are summed into Normal totals (`results.ts:66`) while
  Quick is also recomputed from the corrected key → wrong published standings
  after any correction. Empirical repro prepared; execution pending the
  owner freeing the admin seat.
- **F-02 (P0)** A revoked or replaced school device can keep reading and
  ANSWERING until its 12 h cookie dies — engine submit paths check
  membership, not the lease; dev-* sessions are never revoked on replace or
  event end.
- **F-03 (P0)** A pass attempt whose award floored to 0 scores FULL base
  points on a correct verdict (`pointsDelta || basePoints` falsy-zero bug).
- **F-04/F-05 (P1)** Question deletes erase recorded answers; used keys are
  silently editable without the audited reversal path; authoring has no
  audit trail at all.
- **Carried-over P0 hygiene** from the previous migration (never ported to
  this newer lineage): fixed dev-secret fallback, `ignoreBuildErrors:true`,
  no migration history.
- **G-09/G-10:** the 100-device target has **zero measurement** in this
  lineage and the prepared load harness (`tests/local-only/`) was never
  exported. A per-poll DB write (`getSession` UPDATE) is a new capacity
  question the campaign must measure.
- Verified-good: atomic code redemption, DB-level double-count prevention,
  answer-key privacy across every snapshot builder, CSV-injection guard,
  media validation, seat lock, polling design with jitter/backoff, exact
  ledger arithmetic (outside corrections).

## Readiness assessment (evidence-graded)

| Dimension | Grade |
|---|---|
| Functional completeness vs SRS | ~74 % implemented; selection-mode, judge surface, tie-break, public reveal-text, grace are open owner decisions |
| Functional verification | ~45–50 % of implemented behaviour (suite covers lifecycle/engines/realtime; corrections interplay, revocation, zero-award edges untested) |
| Security/privacy | sound primitives, 3 P0/P1 access/integrity gaps, LAN-acceptable permissiveness documented |
| Performance/capacity | **UNVERIFIED** — analytical only; targets unmeasured |
| Operability | runbook + drills documented; harness missing; launcher unbuilt; offline/offline-restore NOT RUN here |
| Reusability/authoring | strong (packs, rounds, rulebooks) with the F-04/F-05 caveats |

**Verdict:** ready for **continued development and the evidence campaign**;
**not ready** for physical rehearsal sign-off or official production use
until R1 integrity fixes + R3 load/drill evidence exist (16_ROADMAP).

## Recommended next steps (in order)

1. Owner frees the admin seat → run the prepared empirical repro (F-01/F-03)
   + local browser golden path (R0).
2. Approve and execute Phase R1 integrity fixes (F-01, F-02, F-03,
   F-04/F-05) — small, testable, no architecture change.
3. Approve Phase R2 hardening (secrets fail-closed, migrations baseline,
   receipt transactionality) and the DB skeleton reset.
4. Approve Phase R3: rebuild `tests/local-only/`, run the staged campaign +
   drills + offline path + 120-min soak → first capacity claim.
5. Decide the open organizer questions (17_OPEN) before the venue phase.

*The audit stops here per the brief (§20): no remediation was performed.*
