# QuizSchool — QA Capability & Environment Assessment

Protocol reference: `upload/QUIZSCHOOL — CONTROLLED QA, REGRESSION TESTING AND LOCAL MIGRATION PROTOCOL.md` §3 (Phase 0).
Date of assessment: 2026-11-28. Environment: GLM Web sandbox (development environment — NOT target production infrastructure).

## 1. Measured environment facts (non-destructive checks only)

| Item | Observed | Verdict |
|---|---|---|
| CPU | 2 vCPU | Concurrency must stay minimal (1 worker) |
| Memory | 4041 MB total, ~1735 MB available (next-server resident ~1.4 GB) | No headroom for parallel servers/browsers storms |
| Disk | 9.9 GB root, 5.5 GB free | Sufficient for builds, logs, backups |
| Load average | 0.88 / 0.40 / 0.32 | Healthy |
| Application server | `next dev -p 3000` (Next.js 16.1.3, Turbopack) running since 13:59, serving 200s | Standard preview = the app itself |
| Database | SQLite WAL at `db/custom.db` (schema pushed, data reset 2026-11-28) | Healthy; single-writer, serialized by design |
| Runtime / PM | bun 1.3.14, node v24.22.3 | bun built-in test runner available |
| Testing frameworks | `bun test` (built-in, zero-install), `playwright-core` (dep), `agent-browser` CLI (verified working) | Enough for unit + API + 1-browser E2E |
| Browser automation | agent-browser (Chromium 158) — screenshots, snapshots, console/error capture verified | 1 instance only |
| Real-time transport | **HTTP polling only** (no WebSocket in this app) | "Real-time sync" tests are HTTP-level polling tests |
| Preview accessibility | `/` → 200 with real DB-backed content | OK |
| Source access | Filesystem + git working tree clean at commit `f4a0cd1` | OK |
| Isolated test DB | Technically possible (separate SQLite file) but would require a second app server — **rejected** (port + memory risk) | Tests run against the single dev server with `QA-`-prefixed fixtures and self-cleanup |
| Test process termination | `bun test` runs are foreground, killable | OK |

## 2. Capability classification (per protocol §3)

| Testing category | Classification | Notes |
|---|---|---|
| Static analysis (eslint, tsc) | SAFE TO EXECUTE | Already part of the workflow |
| Unit / pure-logic tests (bun test) | SAFE TO EXECUTE | Import production modules directly |
| Competition engine tests via HTTP API | SAFE WITH LIMITATIONS | Against the running dev server; `QA-`-prefixed events; strict self-cleanup; **sequential** (single-admin seat lock forbids concurrent admin sessions) |
| Timing / state-machine tests | SAFE WITH LIMITATIONS | Deterministic short timers only; no full-duration waits |
| Concurrency logic (duplicate submissions, double clicks) | SAFE WITH LIMITATIONS | ≤ 5 simulated HTTP participants, bounded repetitions |
| Real-time synchronization (poll propagation) | SAFE WITH LIMITATIONS | 1 host + ≤ 3 HTTP participant clients + 1 "projector" (plain fetch polls) |
| Browser E2E (agent-browser) | SAFE WITH LIMITATIONS | 1 browser, sequential, desktop + mobile viewports |
| UI / UX / linguistic QA | SAFE TO EXECUTE | Single browser, screenshots, sequential |
| Security & permissions QA | SAFE TO EXECUTE | Application-level only: unauthorized calls, role checks, answer-key hiding |
| Offline / migration readiness | PREPARE ONLY — EXECUTE LOCALLY | Static dependency inspection + documents |
| Load / endurance / 100+ participants | PREPARE ONLY — EXECUTE LOCALLY | Scripts prepared under `tests/local-only/` |
| Stress, saturation, network damage | UNSUPPORTED (by protocol) | Not attempted |

## 3. Execution budget

- **Maximum concurrent test workers:** 1 (sequential `bun test` files).
- **Maximum browser instances:** 1 (agent-browser, single session).
- **Maximum simulated participants:** 5 HTTP-level clients (no extra browsers).
- **Maximum test duration:** ≤ 10 minutes per batch; whole QA ≤ 2 hours wall clock.
- **Minimum resource headroom:** stop if available memory < 400 MB or load > 4.
- **Retry limits:** 2 focused repair attempts per defect (protocol §4).
- **Stop conditions:** D-state processes, OOM kills, port 3000 anomalies, compile failure loops, DB corruption, loss of source access.

## 4. Checkpoint & backup status (protocol §5)

- Working source version: git commit `f4a0cd1` ("clear all test data … restyle footer …").
- Consistent DB backup: `logs/checkpoint-20261128-1527-src.tar.gz` (source + prisma + `db/custom.db` snapshot, 695 KB) — **inside the sandbox only**.
- Schema/migration history: single source of truth is `prisma/schema.prisma` (SQLite `db push` flow — no migration directory).
- **Limitation (explicit):** a git commit and a tarball inside this container are NOT an external durable backup. Durable backup requires the platform's download/export of the workspace. Until that happens, treat all QA work as recoverable-only-inside-sandbox. This is recorded per protocol §5 and does not block safe testing (tests are non-destructive to source; DB fixtures are self-cleaning).

## 5. Consequences for the test plan

1. All runtime tests target the existing dev server at `http://localhost:3000`. No second server, no port games.
2. Integration tests run **sequentially** and serialize admin logins (the single-admin seat lock returns `409 ADMIN_SEAT_TAKEN` otherwise) — login → exercise → logout per suite.
3. Engine verification uses the **real production modules** (`src/lib/server/*`) imported by unit tests where side-effect-free, and HTTP calls otherwise — never a re-implementation.
4. Timers: use the engines' real short timer configs (e.g. 5 s) — never wait minutes.
5. Anything requiring > 5 participants, real network interruption, or projector hardware is **prepared, not executed** (see `tests/local-only/`).
