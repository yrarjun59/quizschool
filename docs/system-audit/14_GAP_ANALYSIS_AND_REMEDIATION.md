# 14 — Gap Analysis & Remediation Register

> **REMEDIATION STATUS (owner-approved R0–R2, 2026-11-29):** F-01, F-02,
> F-03, F-04, F-05(a+b), F-06, F-09, F-10, F-12(→409), F-13 and the
> R0-discovered CLOSED-turn isolation check are **REPAIRED + regression-
> covered** — see `R1_INTEGRITY_REMEDIATION.md` and
> `R2_SECURITY_HARDENING.md` for before/after evidence and git checkpoints.
> F-07 has a delivered proposal (implementation deferred to R3); F-08 is
> partially hardened (TRUST_PROXY + no-Origin reject); F-14/F-15 partially
> addressed (seed env-overrides, .env.example; dep trim outstanding). The
> register below is preserved as the original audit record.

Full register, evidence-first. Severity: P0 = blocks an official event /
integrity; P1 = needed for a trusted local release; P2 = hardening /
hygiene; P3 = cosmetic or documentation. "Effort" is a rough agent-scale
estimate, not a commitment. Nothing here has been changed — all remediation
awaits owner approval (brief §18).

| ID | Sev | Finding | Evidence | Impact | Effort | Recommended action |
|---|---|---|---|---|---|---|
| F-01 | **P0** | Quick key-correction replacement entries leak into Normal totals → combined score double-counts corrections | `results.ts:66` (`not: "correction_reversal"` includes replacement) + `results.ts:379-387`; same bug class the SDisk lineage fixed | Wrong published standings after any key correction | S | Exclude `correction_replacement` from the Normal ledger sum (or score corrections via single source); add a correction→compute integration test |
| F-02 | **P0** | Revoked/replaced device keeps reading + ANSWERING (session lives 12 h; engines don't check lease) | `quick/route.ts:102-105` (membership only); no lease check in engines; sessions never revoked on replace/end (`redeemCode`, launch endCompetition) | A removed/cheating desk can still submit scores | S | Require an ACTIVE lease bound to the session tokenHash in normal/quick school paths; revoke dev-* sessions on replace + endCompetition |
| F-03 | **P0** | Zero-award pass attempt scores FULL base on correct | `normal-engine.ts:779` `attempt.pointsDelta || basePoints` (0 falsy) | Wrong score when award floors to 0 (base <2 / deep chains / zero model) | XS | `pointsDelta !== null ? pointsDelta : basePoints` (attempt stores 0 explicitly); integration test with normalCorrect=1 |
| F-04 | P1 | `deleteQuestion` erases QuickResponses of finished runs | `authoring.ts:534` | History destruction, results no longer reproducible | XS | Block delete when responses exist (retire instead), or detach-keep |
| F-05a | P1 | `updateQuestion` can silently change a used question's key/timing — no ledger reversal | `authoring.ts:229-288` | Silent retroactive scoring change bypassing audited correction | S | Block key/prompt edits once responses exist (force correctKey path); or ledger the change |
| F-05b | P1 | Authoring ops unaudited (16 CRUD ops, zero audit calls) | `authoring/route.ts` (0 matches) | No forensic trail on bank changes | XS | Call the existing `logAuthoring` per op |
| F-06 | P2 | Receipts store-after-exec; not actor-scoped; concurrent same-requestId double-exec (2nd → 500) | `receipts.ts:41-67`; schema `@@unique([competitionId, requestId])` | Rare double-apply/500; cross-actor replay needs known id+hash | M | Wrap exec+receipt in one transaction; add actorUserId to lookup |
| F-07 | P2 | AuthSession UPDATE on every authenticated request (~290 writes/s @100 desks) | `auth.ts:25-28` + poll cadence | Unknown contention at scale | S | Throttle lastSeen writes to ≥5 s/session; measure in load campaign |
| F-08 | P2 | CSRF fallback allows missing-Origin POSTs; x-forwarded-proto trusted for Secure cookie | `auth.ts:84-92,128-132` | LAN-acceptable; harden behind proxies | S | TRUST_PROXY gate (SDisk lineage has the pattern to port) |
| F-09 | P2 | Walk-in school created before atomic code claim → orphan schools race | `access-codes.ts:576-605` vs `:608` | Orphan eligible school can block the start gate | XS | Move the claim BEFORE school creation (order swap) |
| F-10 | P2 | `tests/local-only/` missing — load campaign + drills have no harness | absent from export; referenced by TEST_MATRIX PNE / LOCAL_LOAD_TEST_PLAN | Capacity can never be claimed | M | Rebuild harness against actual API (independent cookie jars, staged ramp) |
| F-11 | P2 | Version bumps on replayed commands | `normal/route.ts:180,196,282` | Revision churn → spurious 409s | XS | Bump only when `!replayed` |
| F-12 | P2 | Same-school concurrent duplicate submit → unmapped P2002 → HTTP 500 | quick-engine tx + route `fail()` | Cosmetic noise; counted once | XS | Map P2002 → STALE_QUESTION 409 |
| F-13 | P2 | Prev-migration P0 hygiene still open here: dev-secret fallback; ignoreBuildErrors; no migrations | `access-codes.ts:23`; `next.config.ts`; `prisma/` | Portability/robustness debt | S/M | Require ACCESS_CODE_SECRET (fail closed); drop ignoreBuildErrors (fix `examples/` or exclude); adopt prisma migrate baseline |
| F-14 | P3 | Unused dependencies (~16 pkgs incl. next-auth, z-ai sdk, tanstack, dnd-kit, mdxeditor, zustand, uuid, qrcode, date-fns…) | import grep (02) | Install weight/audit noise | XS | Trim after rebuild+test |
| F-15 | P3 | Doc drift: 29 models not 28; stale logs/DEVLOG; seed password gotcha; `.env.example` missing | various | Onboarding confusion | XS | Update docs; recreate `.env.example` |
| F-16 | P3 | Dead code: venue-setup.tsx, issueCode, accessValid/eventAccessEnd, GET /api stub, SELECTION_OPEN path, `Question.points` displayed but not scored | FEATURE_INVENTORY §17 + this read | Confusion | S | Decide strip vs build (owner) |
| G-09 | — | Capacity NEVER measured in this lineage | no load evidence anywhere | 100-device claim impossible | M | F-10 then run campaign |
| G-10 | — | Offline golden path + backup/restore + AP drills NOT RUN on this machine | protocol PNE-02..05 | Operational readiness unproven | S | Execute POST_MIGRATION_TEST_PLAN |
| G-11 | — | Nepali copy unreviewed by a native speaker | KNOWN_LIMITATIONS | Public-facing wording risk | XS | Human review before first event |
| G-12 | — | Judge surface absent; tie-break absent; participant selection dead; reveal = chip-only | 05 §5, 06 | Owner decisions needed | — | 17_OPEN_DECISIONS |
| G-13 | P3 | Browser UX re-inspection on this hardware + venue projector checks pending | 12 §4 | Final visual acceptance | S | Run SM golden path locally |

Dependency note for F-01/F-02/F-03 fixes: all three are small, localized
and covered by the existing suite once extended — no architectural change.
