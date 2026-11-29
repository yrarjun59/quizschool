# 16 — Final Development Roadmap (current state → verified release)

Ordering principle: integrity first, evidence second, operations third,
polish last. Every item assumes the audit's constraints (small verified
increments; the app stays runnable; lint+tests green after each step).

## Phase R0 — empirical audit closure (hours, this audit's tail)
1. Run `/tmp/qs-audit-verify.ts` (self-cleaning QA event) once the owner
   frees the admin seat → confirm/refute F-01 and F-03 with recorded output.
2. Local browser golden-path pass (SM-3…SM-17 subset) at 1366×768 + 1080p.

## Phase R1 — integrity fixes (small, targeted; gate = 70+ tests green)
1. **F-01** correction-leak filter + integration test (correct → compute →
   assert no Normal delta, Quick delta exact, re-release revisioned).
2. **F-03** zero-award pass fix + test (normalCorrect=1 chain).
3. **F-02** lease/session enforcement on school engine paths + session
   revocation on device replace and event end + test (revoked desk → 401/403,
   replacement preserves scores).
4. **F-04/F-05a/F-05b** authoring guards (no delete with responses; no key
   edits post-answers; audit each op) + tests.
5. F-09 claim-order swap; F-11 replay no-bump; F-12 P2002→409 map.
   Gate: full suite + lint + build + one manual console pass per engine.

## Phase R2 — hardening & hygiene (owner-approved scope)
1. F-13: require `ACCESS_CODE_SECRET` (fail closed) + recreate
   `.env.example`; drop `ignoreBuildErrors` (tsc clean first — exclude
   `examples/`); adopt prisma-migrate baseline (no mixing with push).
2. F-06 receipts in-tx + actor scope. F-07 session-write throttle (measure
   first). F-08 TRUST_PROXY gate.
3. Dependency trim (F-14) + doc drift fixes (F-15) + dead-code decision
   (F-16, owner call).
4. Reset bundled DB to true skeleton on owner approval (removes NEWTEST-1).

## Phase R3 — the evidence campaign (nothing capacity-related before this)
1. Rebuild `tests/local-only/` (G-10/F-10): staged LAN load harness against
   the ACTUAL API — independent cookie jars, real cadence, 2→10→25→50→100
   (→150 headroom), 10 % churn, production build, host+projector concurrent,
   JSON per-stage summaries + integrity oracles (zero lost/duplicate
   answers, score recomputation match).
2. Recovery drills DR-1..DR-4 (restart mid-event, restore, WAL, AP cut).
3. Offline golden path (WAN unplugged) per OFFLINE_DEPENDENCIES §6.
4. 120-minute soak at the claimed stage; memory/flatness check
   (bun-start OOM flag from Batch 07).
5. Record `LOAD_TEST_REPORT-<date>.md`; only then claim N participants.

## Phase R4 — venue readiness (Phase D of the master prompt)
1. Target-host install on wired Ethernet + dedicated AP; launcher script
   (IP discovery, health check, QR, graceful shutdown+backup).
2. Physical rehearsal: real devices, projector 1080p HDMI, audio,
   freeze-lock armed (runtime toggle ON) + one blur cycle verified.
3. Backup-restore to a spare host; printed contingency; operator checklist
   rehearsed end-to-end.
4. Organizer sign-off on open rules (17_OPEN) → release checklist →
   EVENT READY status.

## Phase R5 — post-first-event (optional, owner-prioritized)
1. Media upload + pack-import live tests (PNE-07).
2. Nepali copy human review (G-11).
3. Decide judge surface / tie-break / participant-selection / reveal-text
   (G-12) per organizer intent.
4. Optional: local Ollama question-assistant module (strictly separate,
   human-approved drafts — explicitly out of scope until requested).

## Explicit non-goals during remediation
No transport migration (ADR-03), no framework/runtime swap, no Docker, no
rewrite of engines (extend + test), no capacity claims before Phase R3.
