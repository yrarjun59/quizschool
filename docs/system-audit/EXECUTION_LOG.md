# System Audit — Execution Log

**Audit brief:** QUIZSCHOOL — COMPREHENSIVE SYSTEM UNDERSTANDING, REVERSE
ENGINEERING AND REQUIREMENTS CONFORMANCE AUDIT (owner-pasted, 2026-11-29).
**Audited tree:** `/media/k2/TDisk/QuizSchool/codebase` (GLM Web lineage,
Batch 18, exported 2026-11-29; baseline verified PASS — see
`../BASELINE_LOCAL.md`).
**Mode:** understanding/inspection/verification only. No architecture
changes, no DB reset, no transport migration, no new features (brief §18).

## Reference material located (read-only, never modified)

| Reference | Path | Status |
|---|---|---|
| Previous Phase A/B audit (older Batch-08 export) | `/media/k2/SDisk/.quizschool-phaseb-build-daea5e9/docs/` (LOCAL_AUDIT, REQUIREMENTS_TRACEABILITY, MIGRATION_PLAN, BASELINE_TEST_REPORT, PERFORMANCE_REPORT, TEST_REPORT; also `-6322ec3`, `-731b406`, `.quizschool-sse-build-check`) | READ — findings re-verified against this export, see 09/14 |
| Previous migration workspace | `/media/k2/SDisk/B&B/QuizSchool/` (codebase/, decisons/, diagrams/) | inventoried only — NOT merged, per brief §1 |
| Original SRS | `/media/k2/SDisk/B&B/QuizSchool/QuizSchool_Development_Package [OG]/01_QuizSchool_SRS.md` | READ — requirements source for traceability |
| Decision Register (OG package) | `…/03_Decision_Register.md` | READ |
| QuizSchool redesign | `…/QuizSchool redesign.md` | READ |
| QuizApp Logo Prompt | `…/QuizApp Logo Prompt.md` | present |
| Day-prompts 00–07 | `/media/k2/SDisk/B&B/QuizSchool/QuizSchool Prompts/` | present |
| TDisk workspace extras | `Questions Curiosity Universe.md`, `QuizFlow improvements*.txt`, QA protocol md, `interactive deliverables/`, `norhives/` | inventoried |

## Previous-audit findings → status in THIS export (verified)

| Prev finding (SDisk Phase A/B) | Status in this export | Evidence |
|---|---|---|
| P0-1 fixed dev-secret fallback in access-codes | **STILL PRESENT** | `src/lib/server/access-codes.ts:21-23` → `"quizschool-dev-secret-change-me"` |
| P0-2 `typescript.ignoreBuildErrors: true` | **STILL PRESENT** | `next.config.ts` |
| P0-3 no migration history (db push only) | **STILL PRESENT** | `prisma/` contains only `schema.prisma` |
| P1 lint failures (hook order, device-pulse) | appears FIXED (different lineage) | `bun run lint` exit 0 (2026-11-29 baseline) |
| P1 sameOrigin accepted missing Origin / forwarded-host | to verify in `src/lib/server/auth.ts` | pending |
| P1 quick-submit read-before-transaction | to verify in `src/lib/server/quick-engine.ts` | pending |
| SSE prototype + measurements | NOT in this export (pure HTTP polling) | `grep -ri socket src/` → none; docs say polling-only |

## Log

- 2026-11-29: audit opened; reference inventory complete; previous P0-1/2/3
  verified still present; proceeding to source reverse-engineering.
- 2026-11-29 (later): full source read complete — 17 server modules, 29-model
  schema, all 28 API routes (auth matrix built), client primitives, engine +
  unit tests in full, integration/realtime surveyed; key surfaces
  (lobby desk chain, display reveal, join auto-forward) inspected.
- Diagnostics (read-only): bundled DB = skeleton + NEWTEST-1 draft + noise,
  zero codes/responses/leases/media/releases; ~16 installed-but-unused deps;
  no external URLs (offline-clean confirmed).
- Findings written to 00–17 (F-01…F-16, G-09…G-13). Two suspected P0-class
  bugs (F-01 correction leak, F-03 zero-pass fallback) prepared for empirical
  repro (`/tmp/qs-audit-verify.ts`, self-cleaning QA event) — execution
  BLOCKED at audit time by the single-admin seat (owner session live); run on
  owner request. Browser UX pass also queued for the same reason.
- Audit delivered 2026-11-29; stopped before remediation per brief §20.
- 2026-11-29 (remediation phase — owner authorized R0/R1/R2):
  * Git checkpoints: `52c7343` (pre) → `af730a1` (R0) → `abf608d` (R1) →
    post-R2 commit.
  * R0: isolated stack (127.0.0.1:3100 + /tmp/qs-r0/audit.db + temp media +
    seeded accounts); F-01 + F-03 reproduced with exact arithmetic; F-02
    baseline captured; NEW finding (CLOSED-turn isolation). Report +
    reviewed script in R0_VERIFICATION_REPORT.md / /tmp/qs-r0/.
  * R1: F-01 (ledger whitelist), F-02 (requireActiveDesk + session
    revocations), F-03 (ordinal-based award), F-04 (history-preserving
    delete), F-05 (used-key freeze + authoring audit), P2002 map,
    receipt reservation, replay no-bump, category consistency,
    CLOSED-turn check. New `tests/integration/integrity-remediation.test.ts`
    (10 tests / 22 checks). Full suite 80/0 on the isolated standalone.
  * R2: fail-closed code secret + provisioned secrets in machine-local
    `.env` + `.env.example`; seed env-overrides + warning; ignoreBuildErrors
    removed (tsc clean; build typechecks); migrations `0_init` baseline +
    resolve proven on synthetic DB (bundled DB untouched — operator step
    documented); `db:push` de-fanged + `db:reset` removed; sameOrigin
    no-Origin rejection + TRUST_PROXY gates; hot-backup/restore verified;
    hardened build cut over onto :3000 (owner session survived).
  * Deliverables: R0/R1/R2 reports, UPDATED_REQUIREMENTS_TRACEABILITY,
    REGRESSION_TEST_REPORT, REMAINING_GAPS; 06/09/14 banners; README index.
  * Stopped after R2 per authorization. Capacity claims and production
    readiness NOT claimed; R3 (selection UI, reveal content, tie-break,
    load campaign) documented in REMAINING_GAPS.md.

